import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { EventsGateway } from "../../common/events.gateway";
import { AuditLogsService } from "../audit-logs/audit-logs.service";
import { CreateWaitlistEntryDto } from "./dto/create-waitlist-entry.dto";
import { UpdateWaitlistEntryDto } from "./dto/update-waitlist-entry.dto";

function toMin(time: string): number {
  const [h, m] = (time || "00:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

const TZ_OFFSETS: Record<string, number> = {
  "Indian/Maldives": 5 * 60,
  "Asia/Karachi": 5 * 60,
  "Asia/Dhaka": 6 * 60,
  "Asia/Kolkata": 5 * 60 + 30,
  "Asia/Colombo": 5 * 60 + 30,
  "Asia/Kathmandu": 5 * 60 + 45,
  "Asia/Singapore": 8 * 60,
  "Asia/Dubai": 4 * 60,
  "Asia/Riyadh": 3 * 60,
  "Europe/London": 0,
  UTC: 0,
};

function tzOffsetMin(timezone?: string | null): number {
  return TZ_OFFSETS[timezone || ""] ?? 5 * 60;
}

function nowLocalMin(offsetMin: number): number {
  const now = new Date();
  return (now.getUTCHours() * 60 + now.getUTCMinutes() + offsetMin + 1440) % 1440;
}

@Injectable()
export class WaitlistService {
  constructor(
    private prisma: PrismaService,
    private events: EventsGateway,
    private audit: AuditLogsService
  ) {}

  async findAll(tenantId: string, status?: string, outletId?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;
    else where.status = { in: ["waiting", "seated"] };
    if (outletId) where.outletId = outletId;
    return this.prisma.waitlistEntry.findMany({
      where,
      orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    });
  }

  async findOne(id: string, tenantId: string) {
    const entry = await this.prisma.waitlistEntry.findFirst({ where: { id, tenantId } });
    if (!entry) throw new NotFoundException("Waitlist entry not found");
    return entry;
  }

  private async predictWait(tenantId: string, outletId?: string): Promise<number> {
    try {
      const occupiedWhere = {
        tenantId,
        ...(outletId ? { outletId } : {}),
        status: { in: ["occupied", "food_preparing", "waiting_payment", "bill_requested"] },
      };
      const [occupiedTables, totalTables, turnoverSales] = await Promise.all([
        this.prisma.restaurantTable.count({ where: occupiedWhere }),
        this.prisma.restaurantTable.count({
          where: { tenantId, ...(outletId ? { outletId } : {}), status: { not: "disabled" } },
        }),
        this.prisma.sale.findMany({
          where: {
            tenantId,
            status: "completed",
            tableId: { not: null },
            createdAt: { gte: new Date(Date.now() - 24 * 3600000) },
            ...(outletId ? { outletId } : {}),
          },
          select: { createdAt: true },
        }),
      ]);
      let avgTurnoverMin = 45;
      if (turnoverSales.length >= 2) {
        const first = turnoverSales[0].createdAt.getTime();
        const last = turnoverSales[turnoverSales.length - 1].createdAt.getTime();
        const span = (last - first) / 60000;
        if (span > 0) avgTurnoverMin = Math.round(span / Math.max(turnoverSales.length - 1, 1));
      }
      const available = Math.max(1, totalTables - occupiedTables);
      const waitingAhead = await this.prisma.waitlistEntry.count({
        where: { tenantId, status: "waiting" },
      });
      const base = Math.round((occupiedTables / available) * (avgTurnoverMin / 2) + waitingAhead * 5);
      return Math.max(5, Math.min(120, base));
    } catch {
      return 15;
    }
  }

  async create(tenantId: string, outletId: string | undefined, data: CreateWaitlistEntryDto) {
    const estimatedWaitMin = await this.predictWait(tenantId, outletId);
    const entry = await this.prisma.waitlistEntry.create({
      data: {
        tenantId,
        outletId,
        partyName: data.partyName,
        partySize: data.partySize ?? 2,
        phone: data.phone,
        note: data.note,
        estimatedWaitMin,
      },
    });
    this.emitUpdate(tenantId);
    return entry;
  }

  async update(id: string, tenantId: string, data: UpdateWaitlistEntryDto) {
    await this.findOne(id, tenantId);
    const entry = await this.prisma.waitlistEntry.update({ where: { id }, data });
    this.emitUpdate(tenantId);
    return entry;
  }

  async updateStatus(id: string, tenantId: string, status: string, tableId?: string) {
    const entry = await this.findOne(id, tenantId);
    const data: any = { status };
    if (status === "seated") {
      data.seatedAt = new Date();
      if (tableId) data.tableId = tableId;
    }
    if (status === "waiting") {
      data.seatedAt = null;
    }
    const updated = await this.prisma.waitlistEntry.update({ where: { id }, data });

    // When seated to a specific table: mark it occupied + log activity
    if (status === "seated" && tableId) {
      await this.seatToTable(tenantId, entry, tableId);
    }
    this.emitUpdate(tenantId);
    return updated;
  }

  private async seatToTable(tenantId: string, entry: any, tableId: string) {
    const table = await this.prisma.restaurantTable.findFirst({
      where: { id: tableId, tenantId },
    });
    if (!table) throw new NotFoundException("Table not found");
    if (table.status !== "available") {
      throw new BadRequestException(`Table ${table.name} is not available (${table.status.replace(/_/g, " ")})`);
    }
    const occupied = await this.prisma.restaurantTable.update({
      where: { id: tableId },
      data: { status: "occupied", occupiedAt: new Date() },
    });
    await this.prisma.tableActivity
      .create({
        data: {
          tenantId,
          tableId,
          type: "seated",
          message: `Party seated from waitlist (${entry.partyName}, ${entry.partySize})`,
        },
      })
      .catch(() => {});
    this.events.emitTableUpdate(tenantId, occupied);
    return table;
  }

  private async getSettings(tenantId: string, outletId?: string) {
    if (outletId) {
      const s = await this.prisma.outletSettings.findUnique({ where: { outletId } });
      if (s) return s;
    }
    return this.prisma.outletSettings.findFirst({ where: { tenantId } });
  }

  private async blockedTableIds(tenantId: string, settings: { reservationBufferMin?: number | null; timezone?: string | null } | null) {
    const bufferMin = settings?.reservationBufferMin ?? 30;
    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(now);
    endOfDay.setHours(23, 59, 59, 999);
    const nowMin = nowLocalMin(tzOffsetMin(settings?.timezone));
    const reservations = await this.prisma.reservation.findMany({
      where: { tenantId, status: "confirmed", tableId: { not: null }, date: { gte: startOfDay, lte: endOfDay } },
      select: { tableId: true, time: true },
    });
    const blocked = new Set<string>();
    for (const r of reservations) {
      const startMin = toMin(r.time);
      // block if the reservation's 2h window overlaps [now, now + buffer]
      if (startMin <= nowMin + bufferMin && startMin + 120 >= nowMin) blocked.add(r.tableId!);
    }
    return blocked;
  }

  // ── Auto-promotion: suggested seatings ──────────────────────────────
  async getPromotions(tenantId: string, outletId?: string) {
    const waiting = await this.prisma.waitlistEntry.findMany({
      where: { tenantId, status: "waiting", ...(outletId ? { outletId } : {}) },
      orderBy: { createdAt: "asc" },
    });
const tables = await this.prisma.restaurantTable.findMany({
          where: { tenantId, status: "available" },
          select: {
            id: true,
            name: true,
            seats: true,
            sectionId: true,
            floorId: true,
            section: { select: { name: true } },
            floor: { select: { name: true } },
          },
        });
        const settings = await this.getSettings(tenantId, outletId);
        const blocked = await this.blockedTableIds(tenantId, settings);
    const pool = tables.filter((t) => !blocked.has(t.id));

    const used = new Set<string>();
    const suggestions: any[] = [];
    let pendingCount = 0;
    for (const entry of waiting) {
      const candidates = pool
        .filter((t) => !used.has(t.id) && t.seats >= entry.partySize)
        .sort((a, b) => (a.seats - entry.partySize) - (b.seats - entry.partySize) || (a.seats - b.seats));
      if (candidates.length === 0) {
        pendingCount += 1;
        continue;
      }
      const pick = candidates[0];
      used.add(pick.id);
      suggestions.push({
        entry: {
          id: entry.id,
          partyName: entry.partyName,
          partySize: entry.partySize,
          phone: entry.phone,
          note: entry.note,
          estimatedWaitMin: entry.estimatedWaitMin,
          createdAt: entry.createdAt,
        },
        table: {
          id: pick.id,
          name: pick.name,
          seats: pick.seats,
          sectionName: pick.section?.name || null,
          floorName: pick.floor?.name || null,
        },
        reason: pick.seats === entry.partySize ? "Exact seat match" : `Fits (${entry.partySize} of ${pick.seats} seats)`,
      });
    }

    return {
      suggestions,
      pendingCount,
      waitingCount: waiting.length,
      availableTables: tables.length,
      bufferMin: settings?.reservationBufferMin ?? 30,
    };
  }

  private async assertNoImminentReservation(tenantId: string, table: any) {
    const settings = await this.getSettings(tenantId);
    const bufferMin = settings?.reservationBufferMin ?? 30;
    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(now);
    endOfDay.setHours(23, 59, 59, 999);
    const nowMin = nowLocalMin(tzOffsetMin(settings?.timezone));
    const reservations = await this.prisma.reservation.findMany({
      where: { tenantId, status: "confirmed", tableId: table.id, date: { gte: startOfDay, lte: endOfDay } },
      select: { time: true, customerName: true },
    });
    for (const r of reservations) {
      const startMin = toMin(r.time);
      if (startMin <= nowMin + bufferMin && startMin + 120 >= nowMin) {
        throw new BadRequestException(`Table ${table.name} has an imminent reservation (${r.time}, ${r.customerName})`);
      }
    }
  }

  // ── Auto-promotion: staff action (accept / skip / decline) ──────────
  async promote(id: string, tenantId: string, action: string, tableId?: string, userId?: string) {
    const entry = await this.findOne(id, tenantId);
    if (entry.status !== "waiting") {
      throw new BadRequestException("Waitlist entry is not waiting");
    }
    const meta: any = { partyName: entry.partyName, partySize: entry.partySize };

    if (action === "accept") {
      if (!tableId) throw new BadRequestException("A table is required to accept a promotion");
      const table = await this.prisma.restaurantTable.findFirst({ where: { id: tableId, tenantId } });
      if (!table) throw new NotFoundException("Table not found");
      if (table.status !== "available") {
        throw new BadRequestException(`Table ${table.name} is not available (${table.status.replace(/_/g, " ")})`);
      }
      if ((table.seats || 0) < entry.partySize) {
        throw new BadRequestException(`Table ${table.name} seats ${table.seats} but the party is ${entry.partySize}`);
      }
      await this.assertNoImminentReservation(tenantId, table);
      await this.seatToTable(tenantId, entry, tableId);
      await this.prisma.waitlistEntry.update({
        where: { id },
        data: { status: "seated", seatedAt: new Date(), tableId },
      });
      this.emitUpdate(tenantId);
      await this.audit.log(tenantId, { userId, action: "waitlist.promotion.accept", entity: "waitlist", entityId: entry.id, metadata: { ...meta, tableId, tableName: table.name } });
      return { ...entry, status: "seated", tableId };
    }

    if (action === "skip") {
      await this.audit.log(tenantId, { userId, action: "waitlist.promotion.skip", entity: "waitlist", entityId: entry.id, metadata: meta });
      return entry;
    }

    if (action === "decline") {
      const updated = await this.prisma.waitlistEntry.update({
        where: { id },
        data: { status: "cancelled" },
      });
      this.emitUpdate(tenantId);
      await this.audit.log(tenantId, { userId, action: "waitlist.promotion.decline", entity: "waitlist", entityId: entry.id, metadata: { ...meta, reason: "declined" } });
      return updated;
    }

    throw new BadRequestException(`Unknown action "${action}"`);
  }

  async remove(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    await this.prisma.waitlistEntry.delete({ where: { id } });
    this.emitUpdate(tenantId);
    return { message: "Waitlist entry removed" };
  }

  private emitUpdate(tenantId: string) {
    this.events.emitToTenant(tenantId, "waitlist:updated", { tenantId, at: new Date().toISOString() });
  }
}
