import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { EventsGateway } from "../../common/events.gateway";
import { CreateReservationDto } from "./dto/create-reservation.dto";
import { UpdateReservationDto } from "./dto/update-reservation.dto";

@Injectable()
export class ReservationsService {
  constructor(
    private prisma: PrismaService,
    private events: EventsGateway
  ) {}

  private normalizeDate(date: string): string {
    if (!date) return date;
    const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + "T00:00:00.000Z") : new Date(date);
    return d.toISOString();
  }

  private toMin(time: string): number {
    const [h, m] = (time || "00:00").split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  private reservationStartMs(r: { date: Date | string; time: string }): number {
    const d = new Date(r.date);
    d.setHours(0, this.toMin(r.time), 0, 0);
    return d.getTime();
  }

  private async getGraceMinutes(tenantId: string): Promise<number> {
    try {
      const settings = await this.prisma.outletSettings.findFirst({ where: { tenantId } });
      return settings?.noShowGraceMin ?? 30;
    } catch {
      return 30;
    }
  }

  private async assertNoConflict(tenantId: string, data: { tableId?: string; date?: string; time?: string; status?: string }, excludeId?: string) {
    if (!data.tableId || !data.date || data.status === "cancelled") return;
    const start = new Date(data.date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(data.date);
    end.setHours(23, 59, 59, 999);
    const requestedStart = (() => {
      const [h, m] = (data.time || "00:00").split(":").map(Number);
      const d = new Date(data.date);
      d.setHours(h || 0, m || 0, 0, 0);
      return d.getTime();
    })();
    const requestedEnd = requestedStart + 2 * 3600 * 1000;
    const existing = await this.prisma.reservation.findMany({
      where: {
        tenantId,
        tableId: data.tableId,
        date: { gte: start, lte: end },
        status: { notIn: ["cancelled", "completed", "no_show"] },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    for (const r of existing) {
      const [h, m] = (r.time || "00:00").split(":").map(Number);
      const d = new Date(r.date);
      d.setHours(h || 0, m || 0, 0, 0);
      const rs = d.getTime();
      const re = rs + 2 * 3600 * 1000;
      if (requestedStart < re && requestedEnd > rs) {
        throw new BadRequestException(`Table already reserved at ${r.time} for ${r.customerName}`);
      }
    }
  }

  async findAll(tenantId: string, date?: string) {
    if (!date) {
      await this.reconcileNoShows(tenantId).catch(() => {});
    }
    const where: any = { tenantId };
    if (date) {
      const start = new Date(date);
      start.setHours(0, 0, 0, 0);
      const end = new Date(date);
      end.setHours(23, 59, 59, 999);
      where.date = { gte: start, lte: end };
    }
    return this.prisma.reservation.findMany({
      where,
      orderBy: { date: "desc" },
    });
  }

  async reconcileNoShows(tenantId: string) {
    const grace = await this.getGraceMinutes(tenantId);
    const now = Date.now();
    const candidates = await this.prisma.reservation.findMany({
      where: { tenantId, status: "confirmed" },
    });
    const stale = candidates.filter((r) => now > this.reservationStartMs(r) + grace * 60000);
    let autoNoShows = 0;
    for (const r of stale) {
      await this.prisma.reservation.update({
        where: { id: r.id },
        data: { status: "no_show" },
      });
      if (r.tableId) {
        const table = await this.prisma.restaurantTable.findFirst({
          where: { id: r.tableId, tenantId },
        });
        if (table && (table.status === "occupied" || table.status === "reserved")) {
          await this.prisma.restaurantTable.update({
            where: { id: table.id },
            data: { status: "available", occupiedAt: null },
          });
          await this.prisma.tableActivity
            .create({
              data: {
                tenantId,
                tableId: table.id,
                type: "no_show",
                message: `Party no-show (auto) (${r.customerName}, ${r.guestCount})`,
              },
            })
            .catch(() => {});
          this.events.emitTableUpdate(tenantId, { ...table, status: "available", occupiedAt: null });
        }
      }
      this.events.emitReservationUpdate(tenantId, { ...r, status: "no_show" });
      autoNoShows++;
    }
    return { autoNoShows };
  }

  async getConflicts(tenantId: string, date?: string) {
    const where: any = {
      tenantId,
      status: { in: ["confirmed", "seated"] },
    };
    if (date) {
      const start = new Date(date);
      start.setHours(0, 0, 0, 0);
      const end = new Date(date);
      end.setHours(23, 59, 59, 999);
      where.date = { gte: start, lte: end };
    }
    const [reservations, tables] = await Promise.all([
      this.prisma.reservation.findMany({ where }),
      this.prisma.restaurantTable.findMany({
        where: { tenantId },
        select: { id: true, name: true, status: true, seats: true },
      }),
    ]);
    const tableMap = new Map(tables.map((t) => [t.id, t]));

    const overlaps: { first: any; second: any; table: any }[] = [];
    for (let i = 0; i < reservations.length; i++) {
      for (let j = i + 1; j < reservations.length; j++) {
        const a = reservations[i];
        const b = reservations[j];
        if (!a.tableId || a.tableId !== b.tableId) continue;
        if (a.date.toISOString().split("T")[0] !== b.date.toISOString().split("T")[0]) continue;
        const as = this.toMin(a.time);
        const bs = this.toMin(b.time);
        if (as < bs + 120 && bs < as + 120) {
          overlaps.push({ first: a, second: b, table: tableMap.get(a.tableId) });
        }
      }
    }

    const now = Date.now();
    const busyStatuses = ["occupied", "food_preparing", "waiting_payment", "bill_requested"];
    const capacityRisk = reservations
      .filter((r) => r.status === "confirmed" && r.tableId)
      .map((r) => {
        const t = tableMap.get(r.tableId!);
        const start = this.reservationStartMs(r);
        const minutesUntil = Math.round((start - now) / 60000);
        if (t && busyStatuses.includes(t.status) && minutesUntil <= 120 && minutesUntil >= -10) {
          return { reservation: r, table: t, minutesUntil };
        }
        return null;
      })
      .filter(Boolean);

    const unassigned = reservations.filter((r) => r.status === "confirmed" && !r.tableId);
    const arrivingSoon = reservations
      .filter((r) => r.status === "confirmed" && r.tableId)
      .map((r) => {
        const start = this.reservationStartMs(r);
        const minutesUntil = Math.round((start - now) / 60000);
        if (minutesUntil >= 0 && minutesUntil <= 60) {
          return { reservation: r, table: tableMap.get(r.tableId!), minutesUntil };
        }
        return null;
      })
      .filter(Boolean);

    return {
      date: date || null,
      graceMin: await this.getGraceMinutes(tenantId),
      overlaps,
      capacityRisk,
      unassigned,
      arrivingSoon,
    };
  }

  async findOne(id: string, tenantId: string) {
    const reservation = await this.prisma.reservation.findFirst({
      where: { id, tenantId },
    });
    if (!reservation) throw new NotFoundException("Reservation not found");
    return reservation;
  }

  async create(tenantId: string, data: CreateReservationDto) {
    data.date = this.normalizeDate(data.date);
    await this.assertNoConflict(tenantId, data);
    const reservation = await this.prisma.reservation.create({
      data: { ...data, tenantId },
    });
    this.events.emitReservationUpdate(tenantId, reservation);
    return reservation;
  }

  async update(id: string, tenantId: string, data: UpdateReservationDto) {
    const existing = await this.findOne(id, tenantId);
    const updateData: any = { ...data };
    if (updateData.date) updateData.date = this.normalizeDate(updateData.date);
    if (updateData.tableId === "") updateData.tableId = null;
    const conflictTableId =
      updateData.tableId === undefined ? existing.tableId ?? undefined : updateData.tableId || undefined;
    await this.assertNoConflict(
      tenantId,
      {
        tableId: conflictTableId,
        date: updateData.date ?? existing.date.toISOString(),
        time: updateData.time ?? existing.time,
        status: updateData.status ?? existing.status,
      },
      id
    );
    const reservation = await this.prisma.reservation.update({
      where: { id },
      data: updateData,
    });
    this.events.emitReservationUpdate(tenantId, reservation);
    return reservation;
  }

  async updateStatus(id: string, tenantId: string, status: string) {
    const reservation = await this.findOne(id, tenantId);
    const updated = await this.prisma.reservation.update({
      where: { id },
      data: { status },
    });
    if (reservation.tableId) {
      const table = await this.prisma.restaurantTable.findFirst({
        where: { id: reservation.tableId, tenantId },
      });
      if (table) {
        if (status === "seated" && table.status !== "occupied") {
          await this.prisma.restaurantTable.update({
            where: { id: table.id },
            data: { status: "occupied", occupiedAt: new Date() },
          });
          await this.prisma.tableActivity
            .create({
              data: {
                tenantId,
                tableId: table.id,
                type: "seated",
                message: `Party seated (${reservation.customerName}, ${reservation.guestCount})`,
              },
            })
            .catch(() => {});
          this.events.emitTableUpdate(tenantId, { ...table, status: "occupied", occupiedAt: new Date() });
        } else if ((status === "cancelled" || status === "no_show") && table.status === "occupied") {
          await this.prisma.restaurantTable.update({
            where: { id: table.id },
            data: { status: "available", occupiedAt: null },
          });
          await this.prisma.tableActivity
            .create({
              data: {
                tenantId,
                tableId: table.id,
                type: status,
                message: `Party ${status === "no_show" ? "no-show" : "cancelled"} (${reservation.customerName})`,
              },
            })
            .catch(() => {});
          this.events.emitTableUpdate(tenantId, { ...table, status: "available", occupiedAt: null });
        }
      }
    }
    this.events.emitReservationUpdate(tenantId, updated);
    return updated;
  }

  async remove(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    return this.prisma.reservation.delete({ where: { id } });
  }
}
