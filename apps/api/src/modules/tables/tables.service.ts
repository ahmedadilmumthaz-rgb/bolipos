import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { EventsGateway } from "../../common/events.gateway";
import * as crypto from "crypto";
import { CreateTableDto } from "./dto/create-table.dto";
import { UpdateTableDto } from "./dto/update-table.dto";

@Injectable()
export class TablesService {
  constructor(
    private prisma: PrismaService,
    private events: EventsGateway
  ) {}

  async findAll(tenantId: string, outletId?: string, floorId?: string) {
    const where: any = { tenantId };
    if (outletId) where.outletId = outletId;
    if (floorId) where.floorId = floorId;
    return this.prisma.restaurantTable.findMany({
      where,
      include: { section: true, floor: true },
      orderBy: { name: "asc" },
    });
  }

  async findOne(id: string, tenantId: string) {
    const table = await this.prisma.restaurantTable.findFirst({
      where: { id, tenantId },
      include: { section: true, floor: true },
    });
    if (!table) throw new NotFoundException("Table not found");
    return table;
  }

  async create(tenantId: string, data: CreateTableDto) {
    const table = await this.prisma.restaurantTable.create({
      data: { ...data, tenantId },
    });
    this.events.emitTableUpdate(tenantId, table);
    return table;
  }

  async update(id: string, tenantId: string, data: UpdateTableDto) {
    await this.findOne(id, tenantId);
    const table = await this.prisma.restaurantTable.update({
      where: { id },
      data,
    });
    this.events.emitTableUpdate(tenantId, table);
    return table;
  }

  async updateStatus(id: string, tenantId: string, status: string) {
    await this.findOne(id, tenantId);
    const data: any = { status };
    if (status === "occupied") data.occupiedAt = new Date();
    if (status === "available") data.occupiedAt = null;
    const table = await this.prisma.restaurantTable.update({
      where: { id },
      data,
    });
    await this.logActivity(id, tenantId, "status", `Table marked ${status}`, table.assignedWaiter);
    this.events.emitTableUpdate(tenantId, table);
    return table;
  }

  async assignWaiter(id: string, tenantId: string, waiterId: string) {
    await this.findOne(id, tenantId);
    const table = await this.prisma.restaurantTable.update({
      where: { id },
      data: { assignedWaiter: waiterId },
    });
    await this.logActivity(id, tenantId, "waiter", `Waiter ${waiterId || "removed"} assigned`, waiterId || undefined);
    this.events.emitTableUpdate(tenantId, table);
    return table;
  }

  async generateQr(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    const hash = crypto.randomBytes(16).toString("hex");
    const table = await this.prisma.restaurantTable.update({
      where: { id },
      data: { qrHash: hash },
    });
    this.events.emitTableUpdate(tenantId, table);
    return table;
  }

  async requestBill(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    const table = await this.prisma.restaurantTable.update({
      where: { id },
      data: { status: "bill_requested" },
    });
    await this.logActivity(id, tenantId, "bill", "Bill requested", table.assignedWaiter);
    this.events.emitTableUpdate(tenantId, table);
    return table;
  }

  // ─── Cleaning Workflow ────────────────────────────────
  async requestCleaning(id: string, tenantId: string, cleanerName?: string) {
    const table = await this.findOne(id, tenantId);
    const updated = await this.prisma.restaurantTable.update({
      where: { id },
      data: {
        status: "cleaning",
        occupiedAt: null,
        cleanerName: cleanerName || table.cleanerName,
      },
    });
    await this.logActivity(
      id,
      tenantId,
      "cleaning_started",
      cleanerName ? `Cleaning requested — assigned to ${cleanerName}` : "Cleaning requested",
      table.assignedWaiter
    );
    this.events.emitTableUpdate(tenantId, updated);
    return updated;
  }

  async assignCleaner(id: string, tenantId: string, cleanerName: string) {
    await this.findOne(id, tenantId);
    const table = await this.prisma.restaurantTable.update({
      where: { id },
      data: { cleanerName },
    });
    await this.logActivity(id, tenantId, "cleaning_assigned", `Cleaner assigned: ${cleanerName}`, table.assignedWaiter);
    this.events.emitTableUpdate(tenantId, table);
    return table;
  }

  async completeCleaning(id: string, tenantId: string) {
    const table = await this.findOne(id, tenantId);
    const updated = await this.prisma.restaurantTable.update({
      where: { id },
      data: { status: "available", cleanerName: null },
    });
    await this.prisma.tableActivity.create({
      data: {
        tableId: id,
        tenantId,
        type: "cleaning_done",
        message: "Cleaning completed",
        waiterName: table.cleanerName,
        completedAt: new Date(),
      },
    }).catch(() => {});
    this.events.emitTableUpdate(tenantId, updated);
    return updated;
  }

  async remove(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    return this.prisma.restaurantTable.delete({ where: { id } });
  }

  // ─── Merge Tables ──────────────────────────────────────
  async merge(tenantId: string, sourceId: string, targetId: string) {
    const [source, target] = await Promise.all([
      this.findOne(sourceId, tenantId),
      this.findOne(targetId, tenantId),
    ]);
    if (source.status !== "occupied" || target.status !== "occupied") {
      throw new BadRequestException("Both tables must be occupied to merge");
    }
    const table = await this.prisma.restaurantTable.update({
      where: { id: sourceId },
      data: { mergedIntoId: targetId, status: "available", occupiedAt: null },
    });
    await this.logActivity(sourceId, tenantId, "merge", `Merged into ${target.name}`, target.assignedWaiter);
    this.events.emitTableUpdate(tenantId, table);
    this.events.emitTableUpdate(tenantId, target);
    return { message: "Tables merged", source: table };
  }

  // ─── Split Table ───────────────────────────────────────
  async split(tenantId: string, tableId: string, newTableName: string) {
    const table = await this.findOne(tableId, tenantId);
    if (table.status !== "occupied") {
      throw new BadRequestException("Table must be occupied to split");
    }
    const newTable = await this.prisma.restaurantTable.create({
      data: {
        tenantId,
        outletId: table.outletId,
        floorId: table.floorId,
        sectionId: table.sectionId,
        name: newTableName,
        seats: table.seats,
        status: "occupied",
        assignedWaiter: table.assignedWaiter,
        occupiedAt: new Date(),
      },
    });
    await this.logActivity(tableId, tenantId, "split", `Split into new table ${newTableName}`, table.assignedWaiter);
    this.events.emitTableUpdate(tenantId, newTable);
    return { message: "Table split", newTable };
  }

  // ─── Transfer Table ────────────────────────────────────
  async transfer(tenantId: string, sourceId: string, targetId: string) {
    const [source, target] = await Promise.all([
      this.findOne(sourceId, tenantId),
      this.findOne(targetId, tenantId),
    ]);
    if (source.status !== "occupied") {
      throw new BadRequestException("Source table must be occupied");
    }
    if (target.status !== "available") {
      throw new BadRequestException("Target table must be available");
    }
    const [updatedSource, updatedTarget] = await Promise.all([
      this.prisma.restaurantTable.update({
        where: { id: sourceId },
        data: { status: "available", occupiedAt: null },
      }),
      this.prisma.restaurantTable.update({
        where: { id: targetId },
        data: { status: "occupied", occupiedAt: source.occupiedAt || new Date(), assignedWaiter: source.assignedWaiter },
      }),
    ]);
    await Promise.all([
      this.logActivity(sourceId, tenantId, "transfer", `Transferred to ${updatedTarget.name}`, source.assignedWaiter),
      this.logActivity(targetId, tenantId, "transfer", `Received from ${source.name}`, updatedTarget.assignedWaiter),
    ]);
    this.events.emitTableUpdate(tenantId, updatedSource);
    this.events.emitTableUpdate(tenantId, updatedTarget);
    return { message: "Table transferred", source: updatedSource, target: updatedTarget };
  }

  // ─── Duration ─────────────────────────────────────────
  async getDurations(tenantId: string) {
    const tables = await this.prisma.restaurantTable.findMany({
      where: { tenantId, status: "occupied", occupiedAt: { not: null } },
      select: { id: true, name: true, occupiedAt: true, assignedWaiter: true, sectionId: true },
    });
    return tables.map((t) => ({
      ...t,
      durationMs: t.occupiedAt ? Date.now() - t.occupiedAt.getTime() : 0,
    }));
  }

  // ─── Occupancy Dashboard ──────────────────────────────
  async getOccupancy(tenantId: string, outletId?: string) {
    const where: any = { tenantId };
    if (outletId) where.outletId = outletId;

    const [tables, durations, sales] = await Promise.all([
      this.prisma.restaurantTable.findMany({ where, include: { section: true, floor: true } }),
      this.getDurations(tenantId),
      this.prisma.sale.findMany({
        where: {
          tenantId,
          status: "completed",
          tableId: { not: null },
          createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
          ...(outletId ? { outletId } : {}),
        },
        select: { tableId: true, total: true, createdAt: true, items: { select: { quantity: true } } },
      }),
    ]);

    const statusCounts: Record<string, number> = {};
    for (const t of tables) statusCounts[t.status] = (statusCounts[t.status] || 0) + 1;

    const totalSeats = tables.reduce((sum, t) => sum + (t.seats || 0), 0);
    const occupiedSeats = tables
      .filter((t) => t.status === "occupied" || t.status === "food_preparing" || t.status === "waiting_payment" || t.status === "bill_requested")
      .reduce((sum, t) => sum + (t.seats || 0), 0);
    const occupiedCount = tables.filter((t) => t.status === "occupied" || t.status === "food_preparing" || t.status === "waiting_payment" || t.status === "bill_requested").length;

    // Revenue today per table + order counts (heatmap source)
    const byTable: Record<string, { tableId: string; tableName: string; revenue: number; orders: number; covers: number }> = {};
    const tableNameMap = new Map<string, string>();
    for (const t of tables) tableNameMap.set(t.id, t.name);
    for (const s of sales) {
      if (!s.tableId) continue;
      const bucket = byTable[s.tableId] || {
        tableId: s.tableId,
        tableName: tableNameMap.get(s.tableId) || s.tableId,
        revenue: 0, orders: 0, covers: 0,
      };
      bucket.revenue += s.total;
      bucket.orders += 1;
      bucket.covers += s.items.reduce((sum, i) => sum + i.quantity, 0);
      byTable[s.tableId] = bucket;
    }

    // Avg turnover (min) from today's completed table sales
    let avgTurnoverMin = 0;
    if (sales.length > 0) {
      // approximate duration: createdAt of first vs last table sale per table
      const firstByTable: Record<string, Date> = {};
      const lastByTable: Record<string, Date> = {};
      for (const s of sales) {
        if (!s.tableId) continue;
        if (!firstByTable[s.tableId] || s.createdAt < firstByTable[s.tableId]) firstByTable[s.tableId] = s.createdAt;
        if (!lastByTable[s.tableId] || s.createdAt > lastByTable[s.tableId]) lastByTable[s.tableId] = s.createdAt;
      }
      const spans = Object.keys(firstByTable).map((k) => (lastByTable[k].getTime() - firstByTable[k].getTime()) / 60000);
      const valid = spans.filter((d) => d >= 0 && d < 1440);
      if (valid.length > 0) avgTurnoverMin = Math.round(valid.reduce((a, b) => a + b, 0) / valid.length);
    }

    // Peak hours (hourly order volume)
    const peakHours: { hour: number; orders: number }[] = [];
    const hourMap: Record<number, number> = {};
    for (const s of sales) {
      const hour = new Date(s.createdAt).getHours();
      hourMap[hour] = (hourMap[hour] || 0) + 1;
    }
    for (let h = 0; h < 24; h++) peakHours.push({ hour: h, orders: hourMap[h] || 0 });

    return {
      totalTables: tables.length,
      statusCounts,
      occupiedCount,
      totalSeats,
      occupiedSeats,
      utilizationPct: totalSeats > 0 ? Math.round((occupiedSeats / totalSeats) * 100) : 0,
      activeDurations: durations,
      avgTurnoverMin,
      byTable: Object.values(byTable),
      peakHours,
    };
  }

  // ─── Table Activity ─────────────────────────────────
  private async logActivity(tableId: string, tenantId: string, type: string, message: string, waiterName?: string | null) {
    await this.prisma.tableActivity
      .create({
        data: { tableId, tenantId, type, message, waiterName },
      })
      .catch(() => {});
  }

  async getActivities(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    return this.prisma.tableActivity.findMany({
      where: { tableId: id, tenantId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
  }

  async getTimeline(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    const [activities, sales] = await Promise.all([
      this.prisma.tableActivity.findMany({
        where: { tableId: id, tenantId },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      this.prisma.sale.findMany({
        where: { tableId: id, tenantId },
        select: {
          id: true,
          createdAt: true,
          total: true,
          status: true,
          paymentMethod: true,
          tip: true,
          waiter: { select: { name: true } },
          customer: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
    ]);
    const events = [
      ...activities.map((a) => ({
        kind: "activity" as const,
        type: a.type,
        message: a.message,
        waiterName: a.waiterName,
        createdAt: a.createdAt,
      })),
      ...sales.map((s) => ({
        kind: "sale" as const,
        type: "sale",
        message: `Sale ${s.id.slice(0, 8).toUpperCase()} — ${s.status} (${s.paymentMethod})${s.tip ? ` — tip ${s.tip}` : ""}`,
        waiterName: s.waiter?.name || null,
        createdAt: s.createdAt,
        saleId: s.id,
        total: s.total,
        status: s.status,
        paymentMethod: s.paymentMethod,
        customerName: s.customer?.name || null,
      })),
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return events;
  }

  // ─── Sections ─────────────────────────────────────────
  async findAllSections(tenantId: string, outletId?: string, floorId?: string) {
    const where: any = { tenantId };
    if (outletId) where.outletId = outletId;
    if (floorId) where.floorId = floorId;
    return this.prisma.tableSection.findMany({
      where,
      include: { tables: { include: { section: true } } },
      orderBy: { sortOrder: "asc" },
    });
  }

  async createSection(tenantId: string, outletId: string | undefined, data: { name: string; color?: string; floorId?: string }) {
    return this.prisma.tableSection.create({
      data: { tenantId, outletId, floorId: data.floorId, name: data.name, color: data.color || "#6366f1" },
    });
  }

  async updateSection(id: string, tenantId: string, data: { name?: string; color?: string; floorId?: string }) {
    const section = await this.prisma.tableSection.findFirst({ where: { id, tenantId } });
    if (!section) throw new NotFoundException("Section not found");
    return this.prisma.tableSection.update({ where: { id }, data });
  }

  async removeSection(id: string, tenantId: string) {
    const section = await this.prisma.tableSection.findFirst({ where: { id, tenantId } });
    if (!section) throw new NotFoundException("Section not found");
    await this.prisma.restaurantTable.updateMany({
      where: { sectionId: id },
      data: { sectionId: null },
    });
    return this.prisma.tableSection.delete({ where: { id } });
  }

  // ─── Floors ───────────────────────────────────────────
  async findAllFloors(tenantId: string, outletId?: string) {
    const where: any = { tenantId };
    if (outletId) where.outletId = outletId;
    return this.prisma.restaurantFloor.findMany({
      where,
      orderBy: { sortOrder: "asc" },
    });
  }

  async createFloor(tenantId: string, outletId: string | undefined, data: { name: string; width?: number; height?: number }) {
    const count = await this.prisma.restaurantFloor.count({ where: { tenantId } });
    const floor = await this.prisma.restaurantFloor.create({
      data: {
        tenantId,
        outletId,
        name: data.name,
        sortOrder: count,
        width: data.width || 1200,
        height: data.height || 800,
      },
    });
    this.emitFloorUpdate(tenantId);
    return floor;
  }

  async updateFloor(id: string, tenantId: string, data: { name?: string; width?: number; height?: number; sortOrder?: number }) {
    const floor = await this.prisma.restaurantFloor.findFirst({ where: { id, tenantId } });
    if (!floor) throw new NotFoundException("Floor not found");
    const updated = await this.prisma.restaurantFloor.update({ where: { id }, data });
    this.emitFloorUpdate(tenantId);
    return updated;
  }

  async removeFloor(id: string, tenantId: string) {
    const floor = await this.prisma.restaurantFloor.findFirst({ where: { id, tenantId } });
    if (!floor) throw new NotFoundException("Floor not found");
    const tableCount = await this.prisma.restaurantTable.count({ where: { floorId: id } });
    if (tableCount > 0) {
      throw new BadRequestException("Cannot delete a floor that still has tables. Move or delete its tables first.");
    }
    await this.prisma.tableSection.updateMany({ where: { floorId: id }, data: { floorId: null } });
    await this.prisma.restaurantFloor.delete({ where: { id } });
    this.emitFloorUpdate(tenantId);
    return { message: "Floor deleted" };
  }

  async getFloorFull(tenantId: string, floorId: string) {
    const floor = await this.prisma.restaurantFloor.findFirst({
      where: { id: floorId, tenantId },
      include: {
        tables: { include: { section: true } },
        sections: { include: { tables: true } },
        objects: true,
      },
    });
    if (!floor) throw new NotFoundException("Floor not found");
    return floor;
  }

  // ─── Floor Objects ─────────────────────────────────────
  async createObject(tenantId: string, floorId: string, data: {
    type: string; label?: string; color?: string; x?: number; y?: number; width?: number; height?: number; rotation?: number;
  }) {
    const floor = await this.prisma.restaurantFloor.findFirst({ where: { id: floorId, tenantId } });
    if (!floor) throw new NotFoundException("Floor not found");
    const object = await this.prisma.floorObject.create({
      data: {
        tenantId,
        floorId,
        type: data.type,
        label: data.label,
        color: data.color,
        x: data.x || 0,
        y: data.y || 0,
        width: data.width || 120,
        height: data.height || 40,
        rotation: data.rotation || 0,
      },
    });
    this.emitFloorUpdate(tenantId);
    return object;
  }

  async updateObject(id: string, tenantId: string, data: {
    type?: string; label?: string; color?: string; x?: number; y?: number; width?: number; height?: number; rotation?: number;
  }) {
    const object = await this.prisma.floorObject.findFirst({ where: { id, tenantId } });
    if (!object) throw new NotFoundException("Object not found");
    const updated = await this.prisma.floorObject.update({ where: { id }, data });
    this.emitFloorUpdate(tenantId);
    return updated;
  }

  async removeObject(id: string, tenantId: string) {
    const object = await this.prisma.floorObject.findFirst({ where: { id, tenantId } });
    if (!object) throw new NotFoundException("Object not found");
    await this.prisma.floorObject.delete({ where: { id } });
    this.emitFloorUpdate(tenantId);
    return { message: "Object deleted" };
  }

  private async emitFloorUpdate(tenantId: string) {
    this.events.emitToTenant(tenantId, "floor:updated", { tenantId, at: new Date().toISOString() });
  }
}
