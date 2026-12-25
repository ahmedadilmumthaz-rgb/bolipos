import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { getSettingsForContext } from "../../common/outlet.util";
import { EventsGateway } from "../../common/events.gateway";
import { CreateKitchenOrderDto } from "./dto/create-kitchen-order.dto";
import { CreateKitchenStationDto } from "./dto/create-kitchen-station.dto";
import { UpdateKitchenStationDto } from "./dto/update-kitchen-station.dto";

@Injectable()
export class KitchenService {
  constructor(
    private prisma: PrismaService,
    private events: EventsGateway
  ) {}

  // ── Orders ─────────────────────────────────────────────

  async findAll(tenantId: string, status?: string, stationId?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;
    if (stationId) where.stationId = stationId;
    return this.prisma.kitchenOrder.findMany({
      where,
      include: { station: true },
      orderBy: [
        { priority: "asc" },
        { createdAt: "desc" },
      ],
    });
  }

  async findOne(id: string, tenantId: string) {
    const order = await this.prisma.kitchenOrder.findFirst({
      where: { id, tenantId },
      include: { station: true },
    });
    if (!order) throw new NotFoundException("Kitchen order not found");
    return order;
  }

  async create(tenantId: string, data: CreateKitchenOrderDto) {
    const order = await this.prisma.kitchenOrder.create({
      data: {
        tenantId,
        saleId: data.saleId,
        outletId: data.outletId,
        stationId: data.stationId,
        tableName: data.tableName,
        items: JSON.stringify(data.items),
        note: data.note,
        priority: data.priority ?? "normal",
        estimatedPrepMinutes: data.estimatedPrepMinutes,
      },
      include: { station: true },
    });
    this.events.emitToTenant(tenantId, "kitchen:new", order);
    await this.applyTableLifecycle(tenantId, { saleId: data.saleId, tableName: data.tableName }, "order", `Order sent to kitchen`);
    return order;
  }

  async updateStatus(id: string, tenantId: string, status: string) {
    await this.findOne(id, tenantId);
    const updateData: any = { status };
    if (status === "preparing") updateData.startedAt = new Date();
    if (status === "ready" || status === "served") updateData.completedAt = new Date();
    const order = await this.prisma.kitchenOrder.update({
      where: { id },
      data: updateData,
      include: { station: true },
    });
    this.events.emitToTenant(tenantId, "kitchen:updated", order);
    if (status === "preparing") {
      await this.applyTableLifecycle(tenantId, { saleId: order.saleId, tableName: order.tableName }, "preparing", "Food preparing", "food_preparing");
    } else if (status === "served") {
      await this.applyTableLifecycle(tenantId, { saleId: order.saleId, tableName: order.tableName }, "served", "Food served", "occupied");
    }
    return order;
  }

  async assign(id: string, tenantId: string, userId: string) {
    await this.findOne(id, tenantId);
    const order = await this.prisma.kitchenOrder.update({
      where: { id },
      data: { assignedTo: userId },
      include: { station: true },
    });
    return order;
  }

  async updateItemStatus(id: string, tenantId: string, index: number, status: string) {
    const order = await this.findOne(id, tenantId);
    let parsed: any[] = [];
    try { parsed = JSON.parse(order.items || "[]"); } catch { parsed = []; }
    const current = parsed[index];
    if (!current) throw new NotFoundException("Kitchen item not found");
    parsed[index] = { ...current, status };
    const updated = await this.prisma.kitchenOrder.update({
      where: { id },
      data: { items: JSON.stringify(parsed) },
      include: { station: true },
    });
    this.events.emitToTenant(tenantId, "kitchen:updated", updated);
    if (status === "preparing") {
      await this.applyTableLifecycle(tenantId, { saleId: order.saleId, tableName: order.tableName }, "preparing", "Food preparing", "food_preparing");
    } else if (status === "served") {
      await this.applyTableLifecycle(tenantId, { saleId: order.saleId, tableName: order.tableName }, "served", "Food served", "occupied");
    }
    return updated;
  }

  // Additive table lifecycle wiring (never changes money math)
  private async applyTableLifecycle(
    tenantId: string,
    ref: { saleId?: string | null; tableName?: string | null },
    activityType: string,
    message: string,
    tableStatus?: string
  ) {
    try {
      let tableId: string | null = null;
      if (ref.saleId) {
        const sale = await this.prisma.sale.findUnique({ where: { id: ref.saleId }, select: { tableId: true } });
        tableId = sale?.tableId || null;
      }
      if (!tableId && ref.tableName) {
        const t = await this.prisma.restaurantTable.findFirst({
          where: { tenantId, name: ref.tableName },
          select: { id: true },
          orderBy: { createdAt: "desc" },
        });
        tableId = t?.id || null;
      }
      if (!tableId) return;
      await this.prisma.tableActivity.create({
        data: { tenantId, tableId, type: activityType, message },
      }).catch(() => {});
      if (tableStatus) {
        const updated = await this.prisma.restaurantTable.update({
          where: { id: tableId },
          data: { status: tableStatus },
        });
        this.events.emitTableUpdate(tenantId, updated);
      }
    } catch { /* additive: never break the kitchen flow */ }
  }

  async updatePriority(id: string, tenantId: string, priority: string) {
    await this.findOne(id, tenantId);
    const order = await this.prisma.kitchenOrder.update({
      where: { id },
      data: { priority },
      include: { station: true },
    });
    this.events.emitToTenant(tenantId, "kitchen:updated", order);
    return order;
  }

  async remove(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    return this.prisma.kitchenOrder.delete({ where: { id } });
  }

  // ── Throughput Report ──────────────────────────────────

  async getThroughputReport(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const where: any = { tenantId, ...(outletId ? { outletId } : {}) };
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    const orders = await this.prisma.kitchenOrder.findMany({
      where,
      include: { station: true },
      orderBy: { createdAt: "asc" },
    });

    const durations: number[] = [];
    const prepDurations: number[] = [];
    const accuracyDeltas: number[] = [];
    const byStation: Record<string, { stationId: string | null; stationName: string; orders: number; items: number; avgMinutes: number | null; cancelled: number }> = {};
    const byDay: Record<string, { date: string; orders: number; items: number; avgMinutes: number | null }> = {};
    let cancelled = 0;
    let inProgress = 0;

    for (const o of orders) {
      let itemCount = 0;
      try {
        const parsed = JSON.parse(o.items || "[]");
        itemCount = Array.isArray(parsed) ? parsed.reduce((s: number, i: any) => s + (i.qty || 1), 0) : 0;
      } catch { itemCount = 0; }

      if (o.status === "cancelled") {
        cancelled += 1;
      } else if (o.status !== "served") {
        inProgress += 1;
      }

      const day = new Date(o.createdAt).toISOString().slice(0, 10);
      const dayBucket = byDay[day] || { date: day, orders: 0, items: 0, avgMinutes: null };
      dayBucket.orders += 1;
      dayBucket.items += itemCount;

      const sKey = o.stationId || "unassigned";
      const stationBucket = byStation[sKey] || { stationId: o.stationId, stationName: o.station?.name || "Unassigned", orders: 0, items: 0, avgMinutes: null, cancelled: 0 };
      stationBucket.orders += 1;
      stationBucket.items += itemCount;
      if (o.status === "cancelled") stationBucket.cancelled += 1;

      // Full ticket time: created → completed (served)
      if (o.completedAt && o.status === "served") {
        const ms = o.completedAt.getTime() - o.createdAt.getTime();
        if (ms >= 0) {
          durations.push(ms / 60000);
          const bucketMin = byDay[day];
          bucketMin.avgMinutes = bucketMin.avgMinutes === null ? ms / 60000 : (bucketMin.avgMinutes * (dayBucket.orders - 1) + ms / 60000) / dayBucket.orders;
          byStation[sKey].avgMinutes = stationBucket.avgMinutes === null ? ms / 60000 : (stationBucket.avgMinutes * (stationBucket.orders - 1) + ms / 60000) / stationBucket.orders;
        }
      }

      // Prep time: started → completed
      if (o.startedAt && o.completedAt) {
        const ms = o.completedAt.getTime() - o.startedAt.getTime();
        if (ms >= 0) prepDurations.push(ms / 60000);
      }

      // Accuracy vs estimate
      if (o.estimatedPrepMinutes && o.completedAt) {
        const actual = (o.completedAt.getTime() - o.createdAt.getTime()) / 60000;
        accuracyDeltas.push(actual - o.estimatedPrepMinutes);
      }

      byDay[day] = dayBucket;
      byStation[sKey] = stationBucket;
    }

    const avg = (arr: number[]) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null);
    const median = (arr: number[]) => {
      if (!arr.length) return null;
      const sorted = [...arr].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    };

    return {
      period: { startDate: startDate || null, endDate: endDate || null },
      summary: {
        totalOrders: orders.length,
        completedOrders: orders.filter((o) => o.status === "served").length,
        cancelledOrders: cancelled,
        inProgress,
        totalItems: orders.reduce((s, o) => {
          try { const p = JSON.parse(o.items || "[]"); return s + (Array.isArray(p) ? p.reduce((x: number, i: any) => x + (i.qty || 1), 0) : 0); } catch { return s; }
        }, 0),
        avgTicketMinutes: avg(durations),
        medianTicketMinutes: median(durations),
        avgPrepMinutes: avg(prepDurations),
        avgEstimateDeltaMinutes: avg(accuracyDeltas),
        accuracyRate: avg(accuracyDeltas) === null ? null : Math.max(0, Math.min(100, 100 - Math.abs(avg(accuracyDeltas)!) / 5 * 20)),
      },
      byStation: Object.values(byStation).sort((a, b) => b.orders - a.orders),
      byDay: Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date)),
      slowestTickets: [...orders]
        .filter((o) => o.completedAt && o.status === "served")
        .map((o) => ({ id: o.id, tableName: o.tableName, stationName: o.station?.name || "Unassigned", minutes: (o.completedAt!.getTime() - o.createdAt.getTime()) / 60000 }))
        .sort((a, b) => b.minutes - a.minutes)
        .slice(0, 10),
    };
  }

  // ── Stations ───────────────────────────────────────────
  async findAllStations(tenantId: string) {
    return this.prisma.kitchenStation.findMany({
      where: { tenantId },
      orderBy: { sortOrder: "asc" },
    });
  }

  async createStation(tenantId: string, data: CreateKitchenStationDto) {
    const station = await this.prisma.kitchenStation.create({
      data: { ...data, tenantId },
    });
    this.events.emitToTenant(tenantId, "station:created", station);
    return station;
  }

  async updateStation(tenantId: string, id: string, data: UpdateKitchenStationDto) {
    const existing = await this.prisma.kitchenStation.findFirst({
      where: { id, tenantId },
    });
    if (!existing) throw new NotFoundException("Station not found");
    const station = await this.prisma.kitchenStation.update({
      where: { id },
      data,
    });
    this.events.emitToTenant(tenantId, "station:updated", station);
    return station;
  }

  async deleteStation(tenantId: string, id: string) {
    const existing = await this.prisma.kitchenStation.findFirst({
      where: { id, tenantId },
    });
    if (!existing) throw new NotFoundException("Station not found");
    // unlink orders and products
    await this.prisma.kitchenOrder.updateMany({
      where: { stationId: id },
      data: { stationId: null },
    });
    await this.prisma.product.updateMany({
      where: { stationId: id },
      data: { stationId: null },
    });
    await this.prisma.kitchenStation.delete({ where: { id } });
    this.events.emitToTenant(tenantId, "station:deleted", { id });
  }

  // ── Routing ────────────────────────────────────────────

  async autoRoute(tenantId: string, outletId: string | undefined, items: { productId?: string; productName: string; quantity: number; modifiers?: string; course?: string }[]) {
    // Check if auto-routing is enabled
    const settings = await getSettingsForContext(this.prisma, tenantId, outletId);
    if (settings?.autoRouteToStation === false) return [];

    const stations = await this.prisma.kitchenStation.findMany({ where: { tenantId }, orderBy: { sortOrder: "asc" } });
    const productsWithStation = items.length > 0
      ? await this.prisma.product.findMany({
          where: { tenantId, id: { in: items.filter(i => i.productId).map(i => i.productId!).filter(Boolean) } },
          select: { id: true, stationId: true, name: true },
        })
      : [];

    const productStationMap = new Map(productsWithStation.map(p => [p.id, p.stationId]));

    const stationBuckets = new Map<string, typeof items>();
    const unassigned: typeof items = [];

    for (const item of items) {
      const sid = item.productId ? productStationMap.get(item.productId) : undefined;
      if (sid) {
        if (!stationBuckets.has(sid)) stationBuckets.set(sid, []);
        stationBuckets.get(sid)!.push(item);
      } else {
        unassigned.push(item);
      }
    }

    const createdOrders: any[] = [];

    for (const [stationId, stationItems] of stationBuckets) {
      const order = await this.prisma.kitchenOrder.create({
        data: {
          tenantId,
          outletId,
          stationId,
          items: JSON.stringify(stationItems.map(i => ({ name: i.productName, qty: i.quantity, modifiers: i.modifiers || "", status: "new", course: i.course || null }))),
        },
        include: { station: true },
      });
      this.events.emitToTenant(tenantId, "kitchen:new", order);
      createdOrders.push(order);
    }

    if (unassigned.length > 0) {
      const order = await this.prisma.kitchenOrder.create({
        data: {
          tenantId,
          outletId,
          items: JSON.stringify(unassigned.map(i => ({ name: i.productName, qty: i.quantity, modifiers: i.modifiers || "", status: "new", course: i.course || null }))),
        },
        include: { station: true },
      });
      this.events.emitToTenant(tenantId, "kitchen:new", order);
      createdOrders.push(order);
    }

    return createdOrders;
  }
}
