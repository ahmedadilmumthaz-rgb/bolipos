import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function pct(cur: number, prev: number): number | null {
  if (!prev) return null;
  return round2(((cur - prev) / prev) * 100);
}

function tzOffsetMin(timezone?: string | null): number {
  const map: Record<string, number> = {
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
    "America/New_York": -5 * 60,
    "America/Los_Angeles": -8 * 60,
  };
  return map[timezone || ""] ?? 5 * 60;
}

function toLocal(d: Date, offsetMin: number): string {
  const utcMin = d.getUTCHours() * 60 + d.getUTCMinutes();
  const localMin = (utcMin + offsetMin + 1440) % 1440;
  const h = Math.floor(localMin / 60) % 24;
  const m = localMin % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function localHour(d: Date, offsetMin: number): number {
  const utcMin = d.getUTCHours() * 60 + d.getUTCMinutes();
  return Math.floor(((utcMin + offsetMin + 1440) % 1440) / 60) % 24;
}

const OCCUPIED_STATUSES = ["occupied", "food_preparing", "bill_requested", "waiting_payment"];

@Injectable()
export class AnalyticsService {
  constructor(private prisma: PrismaService) {}

  private tableScope(outletId?: string) {
    return outletId ? { OR: [{ outletId }, { outletId: null }] } : {};
  }

  private dayRange(date: string | undefined) {
    const d = date ? new Date(date + "T00:00:00.000Z") : new Date();
    const start = new Date(d);
    start.setHours(0, 0, 0, 0);
    const end = new Date(d);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  private periodRange(startDate?: string, endDate?: string) {
    const endD = endDate ? new Date(endDate + "T23:59:59.999Z") : new Date();
    const startD = startDate
      ? new Date(startDate + "T00:00:00.000Z")
      : new Date(endD.getTime() - 30 * 86400000);
    return { startD, endD };
  }

  private async getSettings(outletId?: string) {
    if (!outletId) return null;
    return this.prisma.outletSettings.findUnique({ where: { outletId } });
  }

  private emptyHours() {
    return Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      label: `${String(h).padStart(2, "0")}:00`,
      value: 0,
    }));
  }

  // ─────────────────────────────────────────────
  // Dashboard — real-time operations overview
  // ─────────────────────────────────────────────
  async dashboard(tenantId: string, outletId?: string, date?: string) {
    const { start, end } = this.dayRange(date);
    const scope = this.tableScope(outletId);
    const settings = await this.getSettings(outletId);
    const offset = tzOffsetMin(settings?.timezone);

    const [tables, activities, reservations, waitlist, kitchen, sales, recentRes, users] = await Promise.all([
      this.prisma.restaurantTable.findMany({ where: { tenantId, ...scope }, select: { id: true, name: true, seats: true, status: true, floorId: true } }),
      this.prisma.tableActivity.findMany({ where: { tenantId, createdAt: { gte: start, lte: end } }, select: { tableId: true, type: true, createdAt: true } }),
      this.prisma.reservation.findMany({ where: { tenantId, date: { gte: start, lte: end } }, select: { status: true, guestCount: true } }),
      this.prisma.waitlistEntry.findMany({ where: { tenantId, ...(outletId ? { outletId } : {}) }, select: { status: true, createdAt: true, seatedAt: true, partySize: true } }),
      this.prisma.kitchenOrder.findMany({ where: { tenantId, createdAt: { gte: start, lte: end } }, select: { status: true, createdAt: true } }),
      this.prisma.sale.findMany({
        where: { tenantId, createdAt: { gte: start, lte: end } },
        select: { id: true, total: true, discount: true, paymentMethod: true, tableId: true, userId: true, status: true, note: true, createdAt: true },
      }),
      this.prisma.reservation.findMany({
        where: { tenantId, date: { gte: start, lte: end }, status: "confirmed" },
        orderBy: { time: "asc" },
        take: 5,
        select: { id: true, customerName: true, guestCount: true, time: true },
      }),
      this.prisma.user.findMany({ where: { tenantId }, select: { id: true, name: true } }),
    ]);

    let open = 0, occupied = 0, cleaning = 0;
    let occupiedSeats = 0, totalSeats = 0;
    const floorMap = new Map<string, { name: string; open: number; occupied: number; cleaning: number; totalSeats: number; occupiedSeats: number; capacity: number }>();
    const floors = await this.prisma.restaurantFloor.findMany({ where: { tenantId }, select: { id: true, name: true } });
    for (const f of floors) floorMap.set(f.id, { name: f.name, open: 0, occupied: 0, cleaning: 0, totalSeats: 0, occupiedSeats: 0, capacity: 0 });

    for (const t of tables) {
      totalSeats += t.seats || 0;
      const fb = floorMap.get(t.floorId || "");
      if (t.status === "available") { open += 1; if (fb) fb.open += 1; }
      else if (t.status === "cleaning") { cleaning += 1; if (fb) fb.cleaning += 1; }
      else if (OCCUPIED_STATUSES.includes(t.status)) {
        occupied += 1; occupiedSeats += t.seats || 0;
        if (fb) { fb.occupied += 1; fb.occupiedSeats += t.seats || 0; }
      }
      if (fb) { fb.totalSeats += t.seats || 0; }
    }

    const resStats = { total: 0, confirmed: 0, seated: 0, completed: 0, cancelled: 0, guests: 0 };
    for (const r of reservations) {
      resStats.total += 1;
      if (r.status === "confirmed") resStats.confirmed += 1;
      else if (r.status === "seated") resStats.seated += 1;
      else if (r.status === "completed") resStats.completed += 1;
      else if (r.status === "cancelled") resStats.cancelled += 1;
      if (r.status === "confirmed" || r.status === "seated") resStats.guests += r.guestCount;
    }

    const waiting = waitlist.filter((w) => w.status === "waiting");
    const seatedW = waitlist.filter((w) => w.status === "seated" && w.seatedAt);
    let avgWaitMin = 0;
    let waitTotal = 0;
    for (const w of waiting) { waitTotal += (new Date().getTime() - w.createdAt.getTime()) / 60000; }
    for (const w of seatedW) { waitTotal += (w.seatedAt!.getTime() - w.createdAt.getTime()) / 60000; }
    if (waiting.length + seatedW.length > 0) avgWaitMin = waitTotal / (waiting.length + seatedW.length);

    const kitchenStats = { queue: 0, preparing: 0, ready: 0, served: 0, cancelled: 0 };
    for (const k of kitchen) {
      if (k.status === "new") kitchenStats.queue += 1;
      else if (k.status === "preparing") { kitchenStats.queue += 1; kitchenStats.preparing += 1; }
      else if (k.status === "ready") kitchenStats.ready += 1;
      else if (k.status === "served") kitchenStats.served += 1;
      else if (k.status === "cancelled") kitchenStats.cancelled += 1;
    }

    const valid = sales.filter((s) => s.status === "completed");
    let revenue = 0, credit = 0, discounts = 0, refunds = 0;
    const byHour = new Map<number, number>();
    const byMethod = new Map<string, { revenue: number; count: number }>();
    const cashiers = new Set<string>();
    let dineInCount = 0;
    for (const s of valid) {
      if (s.paymentMethod === "credit") credit += s.total;
      else revenue += s.total;
      discounts += s.discount || 0;
      cashiers.add(s.userId);
      if (s.tableId) dineInCount += 1;
      const h = localHour(s.createdAt, offset);
      byHour.set(h, (byHour.get(h) || 0) + s.total);
      const pm = byMethod.get(s.paymentMethod) || { revenue: 0, count: 0 };
      pm.revenue += s.total; pm.count += 1;
      byMethod.set(s.paymentMethod, pm);
    }
    for (const s of sales) {
      if (s.status === "refunded" || s.status === "partially_refunded") refunds += s.total;
    }

    // average turnover today from seated -> paid
    let turnoverSum = 0, turnoverCount = 0;
    const pairCounts = new Map<string, { seated: Date; paid: Date | null }[]>();
    for (const a of activities) {
      if (a.type !== "seated" && a.type !== "paid") continue;
      const list = pairCounts.get(a.tableId) || [];
      if (a.type === "seated") list.push({ seated: a.createdAt, paid: null });
      else {
        const last = [...list].reverse().find((p) => p.paid === null);
        if (last) last.paid = a.createdAt;
      }
      pairCounts.set(a.tableId, list);
    }
    for (const list of pairCounts.values()) {
      for (const p of list) {
        if (p.paid) {
          turnoverSum += (p.paid.getTime() - p.seated.getTime()) / 60000;
          turnoverCount += 1;
        }
      }
    }
    const avgTurnoverMin = turnoverCount ? round2(turnoverSum / turnoverCount) : 0;

    const seatsUtilization = totalSeats ? round2((occupiedSeats / totalSeats) * 100) : 0;
    const tableUtilization = tables.length ? round2((occupied / tables.length) * 100) : 0;
    const hourly = this.emptyHours().map((e) => ({ ...e, value: round2(byHour.get(e.hour) || 0) }));
    const hourlyOrders = new Map<number, number>();
    for (const s of valid) hourlyOrders.set(localHour(s.createdAt, offset), (hourlyOrders.get(localHour(s.createdAt, offset)) || 0) + 1);

    const items = await this.prisma.saleItem.findMany({
      where: { sale: { tenantId, createdAt: { gte: start, lte: end } } },
      select: { productName: true, quantity: true, totalPrice: true },
    });
    const dishMap = new Map<string, { qty: number; revenue: number }>();
    for (const it of items) {
      const cur = dishMap.get(it.productName) || { qty: 0, revenue: 0 };
      cur.qty += it.quantity || 0;
      cur.revenue += it.totalPrice || 0;
      dishMap.set(it.productName, cur);
    }
    const topDishes = [...dishMap.entries()]
      .map(([name, v]) => ({ name, qty: v.qty, revenue: round2(v.revenue) }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    const recentSales = [...valid].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 8).map((s) => ({
      id: s.id,
      total: s.total,
      paymentMethod: s.paymentMethod,
      tableId: s.tableId,
      note: s.note,
      userId: s.userId,
      createdAt: s.createdAt,
    }));
    const userNames = new Map(users.map((u) => [u.id, u.name]));

    const occupancyByFloor = [...floorMap.entries()].map(([id, f]) => ({
      id,
      name: f.name || "Unassigned",
      open: f.open,
      occupied: f.occupied,
      cleaning: f.cleaning,
      capacity: f.totalSeats,
      utilization: f.totalSeats ? round2((f.occupiedSeats / f.totalSeats) * 100) : 0,
    }));

    return {
      date: start.toISOString().slice(0, 10),
      summary: {
        revenue: round2(revenue),
        credit: round2(credit),
        refunds: round2(refunds),
        discounts: round2(discounts),
        orders: valid.length,
        covers: resStats.guests + dineInCount,
        avgOrder: valid.length ? round2((revenue + credit) / valid.length) : 0,
        revenuePerTable: tables.length ? round2((revenue + credit) / tables.length) : 0,
        revenuePerEmployee: cashiers.size ? round2((revenue + credit) / cashiers.size) : 0,
      },
      ops: {
        openTables: open,
        occupiedTables: occupied,
        cleaningTables: cleaning,
        reservedTables: resStats.confirmed,
        waitlist: waiting.length,
        kitchenQueue: kitchenStats.queue,
        kitchenPreparing: kitchenStats.preparing,
        kitchenReady: kitchenStats.ready,
        avgWaitMin: round2(avgWaitMin),
        avgTurnoverMin,
        seatsUtilization,
        tableUtilization,
        totalSeats,
        occupiedSeats,
      },
      reservations: resStats,
      hourlyRevenue: hourly,
      hourlyOrders: this.emptyHours().map((e) => ({ ...e, value: hourlyOrders.get(e.hour) || 0 })),
      salesByMethod: [...byMethod.entries()].map(([method, v]) => ({ method, revenue: round2(v.revenue), count: v.count })),
      topDishes,
      occupancyByFloor,
      upcomingReservations: recentRes,
      recentSales: recentSales.map((s) => ({ ...s, cashier: userNames.get(s.userId) || s.userId })),
    };
  }

  // ─────────────────────────────────────────────
  // Employee performance
  // ─────────────────────────────────────────────
  async employees(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const { startD, endD } = this.periodRange(startDate, endDate);
    const base: any = { tenantId };
    const saleWhere: any = { ...base, createdAt: { gte: startD, lte: endD } };
    if (outletId) saleWhere.outletId = outletId;

    const [waiters, users, completed, refunded, activities, sessions, kitchenOrders] = await Promise.all([
      this.prisma.waiter.findMany({ where: { tenantId }, orderBy: { name: "asc" } }),
      this.prisma.user.findMany({ where: { tenantId }, select: { id: true, name: true } }),
      this.prisma.sale.findMany({
        where: { ...saleWhere, status: "completed" },
        select: { id: true, waiterId: true, userId: true, total: true, discount: true, tip: true, tableId: true, paymentMethod: true, createdAt: true },
      }),
      this.prisma.sale.findMany({
        where: { ...saleWhere, status: { in: ["refunded", "partially_refunded", "voided"] } },
        select: { id: true, waiterId: true, userId: true, total: true, status: true },
      }),
      this.prisma.tableActivity.findMany({
        where: { tenantId, createdAt: { gte: startD, lte: endD }, type: { in: ["seated", "order", "paid", "cleaning_started", "cleaning_done"] } },
        select: { tableId: true, type: true, createdAt: true, completedAt: true, waiterName: true, message: true },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.registerSession.findMany({
        where: { tenantId, openedAt: { gte: startD, lte: endD } },
        select: { id: true, userId: true, isOpen: true, openingCash: true, closingCash: true, expectedCash: true, variance: true, openedAt: true, closedAt: true },
      }),
      this.prisma.kitchenOrder.findMany({
        where: { tenantId, createdAt: { gte: startD, lte: endD } },
        select: { id: true, status: true, assignedTo: true, stationId: true, items: true, startedAt: true, completedAt: true, createdAt: true, estimatedPrepMinutes: true },
      }),
    ]);

    const userNames = new Map(users.map((u) => [u.id, u.name]));

    // ── Waiter aggregation ──
    const waiterSales = new Map<string, { orders: number; revenue: number; discounts: number; tips: number; tables: Set<string> }>();
    for (const s of completed) {
      if (!s.waiterId) continue;
      const w = waiterSales.get(s.waiterId) || { orders: 0, revenue: 0, discounts: 0, tips: 0, tables: new Set<string>() };
      w.orders += 1; w.revenue += s.total; w.discounts += s.discount || 0; w.tips += s.tip || 0;
      if (s.tableId) w.tables.add(s.tableId);
      waiterSales.set(s.waiterId, w);
    }
    const waiterRefunds = new Map<string, { refunds: number; voids: number }>();
    for (const s of refunded) {
      const who = s.waiterId || "";
      const r = waiterRefunds.get(who) || { refunds: 0, voids: 0 };
      if (s.status === "voided") r.voids += 1;
      else r.refunds += 1;
      waiterRefunds.set(who, r);
    }
    // service time per waiter: table seated -> sale placed
    const seatedByTable = new Map<string, Date[]>();
    for (const a of activities) {
      if (a.type !== "seated") continue;
      const list = seatedByTable.get(a.tableId) || [];
      list.push(a.createdAt);
      seatedByTable.set(a.tableId, list);
    }
    const waiterService = new Map<string, { total: number; count: number }>();
    for (const s of completed) {
      if (!s.waiterId || !s.tableId) continue;
      const seatin = seatedByTable.get(s.tableId) || [];
      let best: Date | null = null;
      for (const d of seatin) if (d <= s.createdAt && (!best || d > best)) best = d;
      if (best) {
        const mins = (s.createdAt.getTime() - best.getTime()) / 60000;
        if (mins >= 0 && mins < 600) {
          const c = waiterService.get(s.waiterId) || { total: 0, count: 0 };
          c.total += mins; c.count += 1;
          waiterService.set(s.waiterId, c);
        }
      }
    }
    // checkout time per cashier: order placed -> paid (pairing per table)
    const checkoutMap = new Map<string, { total: number; count: number }>();
    const orderPaidByTable = new Map<string, { at: Date; userId: string; kind: string }[]>();
    for (const a of activities) {
      if (a.type !== "order" && a.type !== "paid") continue;
      const list = orderPaidByTable.get(a.tableId) || [];
      list.push({ at: a.createdAt, userId: a.waiterName || "", kind: a.type });
      orderPaidByTable.set(a.tableId, list);
    }
    for (const list of orderPaidByTable.values()) {
      list.sort((x, y) => x.at.getTime() - y.at.getTime());
      let pending: { at: Date; userId: string } | null = null;
      for (const ev of list) {
        if (ev.kind === "order") pending = { at: ev.at, userId: ev.userId };
        else if (ev.kind === "paid" && pending) {
          const mins = (ev.at.getTime() - pending.at.getTime()) / 60000;
          if (mins >= 0 && mins < 600) {
            const c = checkoutMap.get(pending.userId) || { total: 0, count: 0 };
            c.total += mins; c.count += 1;
            checkoutMap.set(pending.userId, c);
          }
          pending = null;
        }
      }
    }
    // service/turnover time from activities
    const turnover = this.computeTurnover(activities);
    const waiterStats = waiters.map((w) => {
      const s = waiterSales.get(w.id) || { orders: 0, revenue: 0, discounts: 0, tips: 0, tables: new Set<string>() };
      const rf = waiterRefunds.get(w.id) || { refunds: 0, voids: 0 };
      const t = this.waiterTurnover(turnover, s.tables);
      const sv = waiterService.get(w.id) || { total: 0, count: 0 };
      return {
        id: w.id,
        name: w.name,
        active: w.active,
        orders: s.orders,
        tablesServed: s.tables.size,
        revenue: round2(s.revenue),
        avgBill: s.orders ? round2(s.revenue / s.orders) : 0,
        avgTurnoverMin: t.avg,
        avgServiceMin: round2(sv.count ? sv.total / sv.count : 0),
        refunds: rf.refunds,
        voids: rf.voids,
        discounts: round2(s.discounts),
        tips: round2(s.tips),
      };
    }).sort((a, b) => b.revenue - a.revenue);

    // ── Cashier aggregation ──
    const cashierSales = new Map<string, { sales: number; cash: number; card: number; credit: number; revenue: number; refunds: number; voids: number }>();
    for (const s of completed) {
      const c = cashierSales.get(s.userId) || { sales: 0, cash: 0, card: 0, credit: 0, revenue: 0, refunds: 0, voids: 0 };
      c.sales += 1; c.revenue += s.total;
      if (s.paymentMethod === "cash") c.cash += 1;
      else if (s.paymentMethod === "card") c.card += 1;
      else if (s.paymentMethod === "credit") c.credit += 1;
      cashierSales.set(s.userId, c);
    }
    for (const s of refunded) {
      const c = cashierSales.get(s.userId) || { sales: 0, cash: 0, card: 0, credit: 0, revenue: 0, refunds: 0, voids: 0 };
      if (s.status === "voided") c.voids += 1;
      else c.refunds += 1;
      cashierSales.set(s.userId, c);
    }
    const sessionMap = new Map<string, { shifts: number; open: number; variance: number; avgShiftMin: number }>();
    const shifts = new Map<string, number>();
    for (const s of sessions) {
      if (!s.userId) continue;
      const c = sessionMap.get(s.userId) || { shifts: 0, open: 0, variance: 0, avgShiftMin: 0 };
      c.shifts += 1;
      if (s.isOpen) c.open += 1;
      if (s.variance != null) c.variance += s.variance;
      if (s.closedAt) {
        const dur = (s.closedAt.getTime() - s.openedAt.getTime()) / 60000;
        shifts.set(s.userId, (shifts.get(s.userId) || 0) + dur);
      }
      sessionMap.set(s.userId, c);
    }
    const cashiers = users.map((u) => {
      const s = cashierSales.get(u.id) || { sales: 0, cash: 0, card: 0, credit: 0, revenue: 0, refunds: 0, voids: 0 };
      const sess = sessionMap.get(u.id) || { shifts: 0, open: 0, variance: 0, avgShiftMin: 0 };
      const totalShiftMin = shifts.get(u.id) || 0;
      const co = checkoutMap.get(u.id) || { total: 0, count: 0 };
      return {
        id: u.id,
        name: u.name,
        sales: s.sales,
        revenue: round2(s.revenue),
        cashSales: s.cash,
        cardSales: s.card,
        creditSales: s.credit,
        refunds: s.refunds,
        voids: s.voids,
        shifts: sess.shifts,
        openShifts: sess.open,
        variance: round2(sess.variance),
        avgShiftMin: round2(sess.shifts ? totalShiftMin / sess.shifts : 0),
        avgCheckoutMin: round2(co.count ? co.total / co.count : 0),
      };
    }).filter((c) => c.sales > 0 || c.shifts > 0).sort((a, b) => b.revenue - a.revenue);

    // ── Kitchen aggregation ──
    const kitchen = this.aggregateKitchenStaff(kitchenOrders, userNames);

    // ── Cleaner aggregation ──
    const cleaners = this.aggregateCleaners(activities);

    return { waiters: waiterStats, cashiers, kitchen, cleaners };
  }

  async employeeDetail(tenantId: string, waiterId: string, outletId?: string, startDate?: string, endDate?: string) {
    const { startD, endD } = this.periodRange(startDate, endDate);
    const saleWhere: any = { tenantId, waiterId, createdAt: { gte: startD, lte: endD } };
    if (outletId) saleWhere.outletId = outletId;

    const waiter = await this.prisma.waiter.findUnique({ where: { id: waiterId } });
    if (!waiter) return null;

    const [sales, items, refunds, activities] = await Promise.all([
      this.prisma.sale.findMany({
        where: { ...saleWhere, status: "completed" },
        select: { id: true, total: true, tableId: true, createdAt: true, paymentMethod: true },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      this.prisma.saleItem.findMany({
        where: { sale: { tenantId, waiterId, createdAt: { gte: startD, lte: endD } } },
        select: { productName: true, quantity: true, totalPrice: true },
      }),
      this.prisma.sale.findMany({
        where: { ...saleWhere, status: { in: ["refunded", "partially_refunded", "voided"] } },
        select: { id: true, total: true, status: true, createdAt: true },
      }),
      this.prisma.tableActivity.findMany({
        where: { tenantId, createdAt: { gte: startD, lte: endD }, type: { in: ["seated", "paid"] } },
        select: { tableId: true, type: true, createdAt: true },
      }),
    ]);

    const dishMap = new Map<string, number>();
    for (const it of items) dishMap.set(it.productName, (dishMap.get(it.productName) || 0) + (it.quantity || 0));

    const byDay = new Map<string, { revenue: number; orders: number }>();
    for (const s of sales) {
      const d = s.createdAt.toISOString().slice(0, 10);
      const cur = byDay.get(d) || { revenue: 0, orders: 0 };
      cur.revenue += s.total; cur.orders += 1;
      byDay.set(d, cur);
    }

    const turnover = this.computeTurnover(activities);
    const tableSet = new Set(sales.map((s) => s.tableId).filter((x): x is string => !!x));
    const t = this.waiterTurnover(turnover, tableSet);

    const revenue = sales.reduce((s, x) => s + x.total, 0);

    return {
      id: waiter.id,
      name: waiter.name,
      summary: {
        orders: sales.length,
        revenue: round2(revenue),
        avgBill: sales.length ? round2(revenue / sales.length) : 0,
        tablesServed: tableSet.size,
        avgTurnoverMin: t.avg,
        refunds: refunds.filter((r) => r.status !== "voided").length,
        voids: refunds.filter((r) => r.status === "voided").length,
        topDishes: [...dishMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, qty]) => ({ name, qty })),
        revenueByDay: [...byDay.entries()].map(([date, v]) => ({ date, revenue: round2(v.revenue), orders: v.orders })).sort((a, b) => (a.date < b.date ? -1 : 1)),
      },
      recentSales: sales.slice(0, 20).map((s) => ({ id: s.id, total: s.total, paymentMethod: s.paymentMethod, createdAt: s.createdAt, tableId: s.tableId })),
      refunds: refunds.map((r) => ({ id: r.id, total: r.total, status: r.status, createdAt: r.createdAt })),
    };
  }

  private computeTurnover(activities: { tableId: string; type: string; createdAt: Date }[]) {
    const pairCounts = new Map<string, { seated: Date; paid: Date | null }[]>();
    for (const a of activities) {
      const list = pairCounts.get(a.tableId) || [];
      if (a.type === "seated") list.push({ seated: a.createdAt, paid: null });
      else if (a.type === "paid") {
        const last = [...list].reverse().find((p) => p.paid === null);
        if (last) last.paid = a.createdAt;
      }
      pairCounts.set(a.tableId, list);
    }
    return pairCounts;
  }

  private waiterTurnover(turnover: Map<string, { seated: Date; paid: Date | null }[]>, tables: Set<string>) {
    let sum = 0, count = 0;
    for (const tid of tables) {
      const list = turnover.get(tid) || [];
      for (const p of list) {
        if (p.paid) {
          sum += (p.paid.getTime() - p.seated.getTime()) / 60000;
          count += 1;
        }
      }
    }
    return { avg: count ? round2(sum / count) : 0, count };
  }

  private aggregateKitchenStaff(orders: any[], userNames: Map<string, string>) {
    const map = new Map<string, { orders: number; served: number; prepTotal: number; delayed: number; qtyTotal: number; hourCounts: Map<number, number>; dishTimes: Map<string, { total: number; count: number }> }>();
    const unassignedLabel = "Unassigned";
    for (const o of orders) {
      const who = o.assignedTo ? (userNames.get(o.assignedTo) || o.assignedTo) : unassignedLabel;
      let m = map.get(who);
      if (!m) {
        m = { orders: 0, served: 0, prepTotal: 0, delayed: 0, qtyTotal: 0, hourCounts: new Map(), dishTimes: new Map() };
        map.set(who, m);
      }
      m.orders += 1;
      const items = this.parseKitchenItems(o.items);
      m.qtyTotal += items.reduce((s, i) => s + (i.qty || 1), 0);
      const h = o.createdAt.getUTCHours();
      m.hourCounts.set(h, (m.hourCounts.get(h) || 0) + 1);
      if (o.status === "served") {
        m.served += 1;
        const prep = o.completedAt && o.startedAt
          ? (o.completedAt.getTime() - o.startedAt.getTime()) / 60000
          : (o.completedAt ? (o.completedAt.getTime() - o.createdAt.getTime()) / 60000 : 0);
        m.prepTotal += prep;
        const expected = o.estimatedPrepMinutes ?? 30;
        if (prep > expected) m.delayed += 1;
        for (const it of items) {
          const dt = m.dishTimes.get(it.name || "?") || { total: 0, count: 0 };
          dt.total += prep; dt.count += 1;
          m.dishTimes.set(it.name || "?", dt);
        }
      }
    }
    const result: any[] = [];
    for (const [who, m] of map.entries()) {
      let busiestHour = 0, max = 0;
      for (const [h, c] of m.hourCounts.entries()) if (c > max) { max = c; busiestHour = h; }
      let slowest = "", fastest = "", slowestT = -1, fastestT = Number.MAX_SAFE_INTEGER;
      for (const [name, dt] of m.dishTimes.entries()) {
        const avg = dt.total / dt.count;
        if (avg > slowestT) { slowestT = avg; slowest = name; }
        if (avg < fastestT) { fastestT = avg; fastest = name; }
      }
      result.push({
        name: who,
        orders: m.orders,
        served: m.served,
        avgPrepMin: round2(m.served ? m.prepTotal / m.served : 0),
        delayed: m.delayed,
        delayRate: round2(m.served ? (m.delayed / m.served) * 100 : 0),
        avgTicketSize: m.orders ? round2(m.qtyTotal / m.orders) : 0,
        busiestHour: `${String(busiestHour).padStart(2, "0")}:00`,
        slowestDish: slowest,
        fastestDish: fastest,
      });
    }
    return result.sort((a, b) => b.orders - a.orders);
  }

  private parseKitchenItems(json: string): { name?: string; qty?: number }[] {
    try {
      const arr = JSON.parse(json);
      if (Array.isArray(arr)) return arr;
    } catch { /* ignore */ }
    return [];
  }

  private aggregateCleaners(activities: { tableId: string; type: string; createdAt: Date; completedAt: Date | null; waiterName: string | null; message: string | null }[]) {
    // pair cleaning_started -> cleaning_done per table (in time order)
    const tasks = new Map<string, { start: Date; end: Date | null; cleaner: string; tableId: string }[]>();
    for (const a of activities) {
      if (a.type === "cleaning_started") {
        const list = tasks.get(a.tableId) || [];
        const cleaner = a.waiterName || this.extractCleaner(a.message) || "Unassigned";
        list.push({ start: a.createdAt, end: null, cleaner, tableId: a.tableId });
        tasks.set(a.tableId, list);
      } else if (a.type === "cleaning_done") {
        const list = tasks.get(a.tableId);
        if (list && list.length) {
          const open = [...list].reverse().find((t) => t.end === null);
          if (open) open.end = a.completedAt || a.createdAt;
          else {
            const cleaner = a.waiterName || "Unassigned";
            list.push({ start: a.createdAt, end: a.completedAt || a.createdAt, cleaner, tableId: a.tableId });
          }
        } else {
          const cleaner = a.waiterName || "Unassigned";
          const list2 = tasks.get(a.tableId) || [];
          list2.push({ start: a.createdAt, end: a.completedAt || a.createdAt, cleaner, tableId: a.tableId });
          tasks.set(a.tableId, list2);
        }
      }
    }
    const cleanerMap = new Map<string, { done: number; totalMin: number; tables: Set<string>; overdue: number; open: number }>();
    for (const list of tasks.values()) {
      for (const t of list) {
        const c = cleanerMap.get(t.cleaner) || { done: 0, totalMin: 0, tables: new Set<string>(), overdue: 0, open: 0 };
        c.tables.add(t.tableId);
        if (t.end) {
          c.done += 1;
          c.totalMin += (t.end.getTime() - t.start.getTime()) / 60000;
        } else {
          c.open += 1;
          if ((new Date().getTime() - t.start.getTime()) / 60000 > 20) c.overdue += 1;
        }
        cleanerMap.set(t.cleaner, c);
      }
    }
    return [...cleanerMap.entries()].map(([name, c]) => ({
      name,
      tasksCompleted: c.done,
      openTasks: c.open,
      overdue: c.overdue,
      avgCleaningMin: round2(c.done ? c.totalMin / c.done : 0),
      tablesCleaned: c.tables.size,
    })).sort((a, b) => b.tasksCompleted - a.tasksCompleted);
  }

  private extractCleaner(message: string | null | undefined): string | null {
    if (!message) return null;
    const m = message.match(/assigned to (.+)$/i);
    return m ? m[1].trim() : null;
  }

  // ─────────────────────────────────────────────
  // Kitchen analytics
  // ─────────────────────────────────────────────
  async kitchen(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const { startD, endD } = this.periodRange(startDate, endDate);
    const where: any = { tenantId, createdAt: { gte: startD, lte: endD } };
    if (outletId) where.outletId = outletId;

    const [orders, stations] = await Promise.all([
      this.prisma.kitchenOrder.findMany({ where, select: { id: true, status: true, stationId: true, items: true, startedAt: true, completedAt: true, createdAt: true, estimatedPrepMinutes: true } }),
      this.prisma.kitchenStation.findMany({ where: { tenantId }, select: { id: true, name: true } }),
    ]);
    const stationNames = new Map(stations.map((s) => [s.id, s.name]));

    const statusCounts: Record<string, number> = {};
    let served = 0;
    let prepTotal = 0;
    let delayedTotal = 0;
    const prepByDay = new Map<string, { total: number; count: number; delayed: number }>();
    const byHour = new Map<number, number>();
    const dishMap = new Map<string, { qty: number; prepTotal: number; count: number; delayed: number }>();
    const stationStats = new Map<string, { total: number; served: number; prepTotal: number; delayed: number }>();
    const stationLoad = new Map<string, number>();

    for (const o of orders) {
      statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
      const items = this.parseKitchenItems(o.items);
      const h = o.createdAt.getUTCHours();
      byHour.set(h, (byHour.get(h) || 0) + 1);

      const st = stationStats.get(o.stationId || "") || { total: 0, served: 0, prepTotal: 0, delayed: 0 };
      st.total += 1;
      stationStats.set(o.stationId || "", st);

      if (o.status === "new" || o.status === "preparing") {
        stationLoad.set(o.stationId || "", (stationLoad.get(o.stationId || "") || 0) + 1);
      }

      if (o.status === "served") {
        served += 1;
        const prep = o.completedAt && o.startedAt
          ? (o.completedAt.getTime() - o.startedAt.getTime()) / 60000
          : (o.completedAt ? (o.completedAt.getTime() - o.createdAt.getTime()) / 60000 : 0);
        prepTotal += prep;
        const expected = o.estimatedPrepMinutes ?? 30;
        const isDelayed = prep > expected;
        if (isDelayed) delayedTotal += 1;

        const d = o.createdAt.toISOString().slice(0, 10);
        const pd = prepByDay.get(d) || { total: 0, count: 0, delayed: 0 };
        pd.total += prep; pd.count += 1;
        if (isDelayed) pd.delayed += 1;
        prepByDay.set(d, pd);

        const st2 = stationStats.get(o.stationId || "") || { total: 0, served: 0, prepTotal: 0, delayed: 0 };
        st2.served += 1; st2.prepTotal += prep;
        if (isDelayed) st2.delayed += 1;
        stationStats.set(o.stationId || "", st2);

        for (const it of items) {
          const dm = dishMap.get(it.name || "?") || { qty: 0, prepTotal: 0, count: 0, delayed: 0 };
          dm.qty += it.qty || 1; dm.prepTotal += prep; dm.count += 1;
          if (isDelayed) dm.delayed += 1;
          dishMap.set(it.name || "?", dm);
        }
      }
    }

    const daysInPeriod = Math.max(1, Math.round((endD.getTime() - startD.getTime()) / 86400000));
    const hourAvg = Array.from({ length: 24 }, (_, h) => byHour.get(h) || 0);
    const hourMean = hourAvg.reduce((s, v) => s + v, 0) / 24;
    const rushHours = this.emptyHours()
      .map((e) => {
        const avg = round2((byHour.get(e.hour) || 0) / daysInPeriod);
        const isPeak = avg > 0 && avg >= hourMean / daysInPeriod;
        return { ...e, avg, predicted: isPeak };
      })
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 8)
      .sort((a, b) => a.hour - b.hour);

    const bottlenecks = [...stationStats.entries()]
      .map(([id, s]) => ({
        id,
        name: stationNames.get(id) || "Unassigned",
        total: s.total,
        served: s.served,
        delayed: s.delayed,
        delayRate: round2(s.served ? (s.delayed / s.served) * 100 : 0),
        load: stationLoad.get(id) || 0,
      }))
      .filter((s) => s.served >= 5 && s.delayRate >= 40)
      .sort((a, b) => b.delayRate - a.delayRate);

    const avgPrepSeries = [...prepByDay.entries()].map(([date, v]) => ({
      date,
      avgPrepMin: round2(v.count ? v.total / v.count : 0),
      orders: v.count,
      delayed: v.delayed,
    })).sort((a, b) => (a.date < b.date ? -1 : 1));

    const dishes = [...dishMap.entries()].map(([name, v]) => ({
      name,
      qty: v.qty,
      avgPrepMin: round2(v.count ? v.prepTotal / v.count : 0),
      delayed: v.delayed,
      delayRate: round2(v.count ? (v.delayed / v.count) * 100 : 0),
    }));
    const topDishes = [...dishes].sort((a, b) => b.qty - a.qty).slice(0, 10);
    const slowestDishes = [...dishes].filter((d) => d.avgPrepMin > 0).sort((a, b) => b.avgPrepMin - a.avgPrepMin).slice(0, 10);
    const prepRiskDishes = [...dishes].filter((d) => d.delayRate >= 40 && d.qty >= 5).sort((a, b) => b.delayed - a.delayed).slice(0, 10);

    const active = orders.filter((o) => o.status === "new" || o.status === "preparing").length;
    const spanMinutes = Math.max(1, (endD.getTime() - startD.getTime()) / 60000);
    const completionRate = orders.length ? round2((served / orders.length) * 100) : 0;

    return {
      summary: {
        total: orders.length,
        served,
        active,
        queue: statusCounts["new"] || 0,
        preparing: statusCounts["preparing"] || 0,
        ready: statusCounts["ready"] || 0,
        cancelled: statusCounts["cancelled"] || 0,
        avgPrepMin: round2(served ? prepTotal / served : 0),
        delayed: delayedTotal,
        delayRate: round2(served ? (delayedTotal / served) * 100 : 0),
        completionRate,
        utilization: round2((prepTotal / spanMinutes) * 100),
      },
      statusCounts,
      ordersPerHour: this.emptyHours().map((e) => ({ ...e, value: byHour.get(e.hour) || 0 })),
      rushHours,
      avgPrepSeries,
      topDishes,
      slowestDishes,
      prepRiskDishes,
      bottlenecks,
      stations: [...stationStats.entries()].map(([id, s]) => ({
        id,
        name: stationNames.get(id) || "Unassigned",
        total: s.total,
        served: s.served,
        avgPrepMin: round2(s.served ? s.prepTotal / s.served : 0),
        delayed: s.delayed,
        delayRate: round2(s.served ? (s.delayed / s.served) * 100 : 0),
        utilization: round2((s.prepTotal / spanMinutes) * 100),
        load: stationLoad.get(id) || 0,
        bottleneck: s.served >= 5 && round2((s.delayed / s.served) * 100) >= 40,
      })),
    };
  }

  // ─────────────────────────────────────────────
  // Sales analytics
  // ─────────────────────────────────────────────
  async sales(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const { startD, endD } = this.periodRange(startDate, endDate);
    const where: any = { tenantId, createdAt: { gte: startD, lte: endD } };
    if (outletId) where.outletId = outletId;

    const settings = await this.getSettings(outletId);
    const offset = tzOffsetMin(settings?.timezone);

    const [sales, items, refundSales] = await Promise.all([
      this.prisma.sale.findMany({
        where: { ...where, status: "completed" },
        select: { id: true, total: true, tax: true, discount: true, paymentMethod: true, tableId: true, createdAt: true },
      }),
      this.prisma.saleItem.findMany({
        where: { sale: where },
        select: { productId: true, productName: true, quantity: true, totalPrice: true, refundedQuantity: true, sale: { select: { status: true } } },
      }),
      this.prisma.sale.findMany({
        where: { ...where, status: { in: ["refunded", "partially_refunded", "voided"] } },
        select: { total: true, status: true },
      }),
    ]);

    let revenue = 0, credit = 0, tax = 0, discount = 0;
    const byDay = new Map<string, { revenue: number; credit: number; orders: number }>();
    const byHour = new Map<number, { revenue: number; orders: number }>();
    const byMethod = new Map<string, { revenue: number; orders: number }>();

    for (const s of sales) {
      if (s.paymentMethod === "credit") credit += s.total;
      else revenue += s.total;
      tax += s.tax || 0;
      discount += s.discount || 0;
      const d = s.createdAt.toISOString().slice(0, 10);
      const cd = byDay.get(d) || { revenue: 0, credit: 0, orders: 0 };
      cd.revenue += s.paymentMethod === "credit" ? 0 : s.total;
      cd.credit += s.paymentMethod === "credit" ? s.total : 0;
      cd.orders += 1;
      byDay.set(d, cd);
      const h = localHour(s.createdAt, offset);
      const ch = byHour.get(h) || { revenue: 0, orders: 0 };
      ch.revenue += s.total; ch.orders += 1;
      byHour.set(h, ch);
      const cm = byMethod.get(s.paymentMethod) || { revenue: 0, orders: 0 };
      cm.revenue += s.total; cm.orders += 1;
      byMethod.set(s.paymentMethod, cm);
    }

    const categories = new Map<string, { revenue: number; orders: number }>();
    const products = await this.prisma.product.findMany({ where: { tenantId }, select: { id: true, categoryId: true } });
    const cats = await this.prisma.category.findMany({ where: { tenantId }, select: { id: true, name: true } });
    const catNames = new Map(cats.map((c) => [c.id, c.name]));
    const prodCat = new Map(products.map((p) => [p.id, p.categoryId]));
    for (const it of items) {
      if (it.sale.status !== "completed") continue;
      const name = it.productId ? catNames.get(prodCat.get(it.productId) || "") || "Uncategorized" : "Uncategorized";
      const c = categories.get(name) || { revenue: 0, orders: 0 };
      c.revenue += it.totalPrice || 0;
      categories.set(name, c);
    }
    const refundTotal = refundSales.reduce((s, r) => s + r.total, 0);
    const voided = refundSales.filter((r) => r.status === "voided").length;

    const refundedItemsQty = items.reduce((s, it) => s + (it.refundedQuantity || 0), 0);

    return {
      summary: {
        revenue: round2(revenue),
        credit: round2(credit),
        tax: round2(tax),
        discount: round2(discount),
        orders: sales.length,
        avgOrder: round2(sales.length ? (revenue + credit) / sales.length : 0),
        refunds: round2(refundTotal),
        refundTransactions: refundSales.length,
        voided,
        refundedItems: refundedItemsQty,
      },
      revenueByDay: [...byDay.entries()].map(([date, v]) => ({ date, revenue: round2(v.revenue), credit: round2(v.credit), orders: v.orders })).sort((a, b) => (a.date < b.date ? -1 : 1)),
      revenueByHour: Array.from({ length: 24 }, (_, h) => ({
        hour: h,
        label: `${String(h).padStart(2, "0")}:00`,
        revenue: round2(byHour.get(h)?.revenue || 0),
        orders: byHour.get(h)?.orders || 0,
      })),
      salesByCategory: [...categories.entries()].map(([name, v]) => ({ name, revenue: round2(v.revenue) })).sort((a, b) => b.revenue - a.revenue),
      salesByMethod: [...byMethod.entries()].map(([method, v]) => ({ method, revenue: round2(v.revenue), orders: v.orders })),
    };
  }

  // ─────────────────────────────────────────────
  // Customer analytics
  // ─────────────────────────────────────────────
  async customers(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const { startD, endD } = this.periodRange(startDate, endDate);
    const where: any = { tenantId };
    const saleWhere: any = { tenantId, status: "completed", createdAt: { gte: startD, lte: endD }, customerId: { not: null } };
    if (outletId) saleWhere.outletId = outletId;

    const [customers, sales, loyalty, newCustomers] = await Promise.all([
      this.prisma.customer.findMany({ where: { tenantId }, select: { id: true, name: true, phone: true, outstandingBalance: true, loyaltyPoints: true, createdAt: true } }),
      this.prisma.sale.findMany({
        where: saleWhere,
        select: { id: true, customerId: true, total: true, createdAt: true },
      }),
      this.prisma.loyaltyTransaction.findMany({
        where: { tenantId, createdAt: { gte: startD, lte: endD } },
        select: { type: true, points: true, customerId: true },
      }),
      this.prisma.customer.count({ where: { tenantId, createdAt: { gte: startD, lte: endD } } }),
    ]);

    const salesByCust = new Map<string, { revenue: number; orders: number; last: Date }>();
    for (const s of sales) {
      if (!s.customerId) continue;
      const c = salesByCust.get(s.customerId) || { revenue: 0, orders: 0, last: s.createdAt };
      c.revenue += s.total; c.orders += 1;
      if (s.createdAt > c.last) c.last = s.createdAt;
      salesByCust.set(s.customerId, c);
    }

    let pointsEarned = 0, pointsRedeemed = 0, redeems = 0;
    for (const t of loyalty) {
      if (t.type === "earn") pointsEarned += t.points;
      else { pointsRedeemed += t.points; redeems += 1; }
    }

    let creditOutstanding = 0;
    const active = new Map<string, number>();
    for (const c of customers) {
      creditOutstanding += c.outstandingBalance || 0;
      const s = salesByCust.get(c.id);
      if (s) active.set(c.id, s.orders);
    }

    const returning = Math.max(0, active.size - newCustomers);

    const topCustomers = [...salesByCust.entries()]
      .map(([id, v]) => {
        const c = customers.find((x) => x.id === id);
        return {
          id,
          name: c?.name || id,
          phone: c?.phone || null,
          revenue: round2(v.revenue),
          orders: v.orders,
          avg: round2(v.revenue / v.orders),
        };
      })
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    const mostFrequent = [...salesByCust.entries()]
      .map(([id, v]) => ({ id, name: customers.find((x) => x.id === id)?.name || id, orders: v.orders, revenue: round2(v.revenue) }))
      .sort((a, b) => b.orders - a.orders)
      .slice(0, 10);

    const ltv = active.size ? round2([...salesByCust.values()].reduce((s, v) => s + v.revenue, 0) / active.size) : 0;

    return {
      summary: {
        totalCustomers: customers.length,
        activeCustomers: active.size,
        newCustomers,
        returning,
        repeatRate: active.size ? round2((returning / active.size) * 100) : 0,
        averageLifetimeValue: ltv,
        creditOutstanding: round2(creditOutstanding),
        pointsEarned,
        pointsRedeemed,
        redeems,
      },
      topCustomers,
      mostFrequent,
      customersAtRisk: [...salesByCust.entries()]
        .map(([id, v]) => ({ id, name: customers.find((x) => x.id === id)?.name || id, lastPurchase: v.last }))
        .filter((c) => new Date().getTime() - c.lastPurchase.getTime() > 30 * 86400000)
        .slice(0, 10),
    };
  }

  // ─────────────────────────────────────────────
  // Inventory analytics
  // ─────────────────────────────────────────────
  async inventory(tenantId: string, outletId?: string) {
    const since30 = new Date(Date.now() - 30 * 86400000);
    const prodWhere: any = { tenantId, trackStock: true };
    if (outletId) prodWhere.outletId = outletId;

    const [products, movements, saleItems, purchaseRequests, adjustments] = await Promise.all([
      this.prisma.product.findMany({
        where: prodWhere,
        select: { id: true, name: true, sku: true, stock: true, costPrice: true, lowStockThreshold: true, reorderLevel: true, sellingPrice: true, createdAt: true },
      }),
      this.prisma.stockMovement.findMany({
        where: { tenantId, createdAt: { gte: since30 }, ...(outletId ? { outletId } : {}) },
        select: { productId: true, type: true, quantity: true },
      }),
      this.prisma.saleItem.findMany({
        where: { sale: { tenantId, createdAt: { gte: since30 }, ...(outletId ? { outletId } : {}) } },
        select: { productId: true, quantity: true, refundedQuantity: true, totalPrice: true },
      }),
      this.prisma.purchaseRequest.findMany({
        where: { tenantId },
        select: { status: true, createdAt: true },
      }),
      this.prisma.stockMovement.findMany({
        where: { tenantId, type: { in: ["adjustment", "wastage"] }, ...(outletId ? { outletId } : {}) },
        select: { type: true, quantity: true, createdAt: true, notes: true },
      }),
    ]);

    const soldQty = new Map<string, number>();
    const soldRevenue = new Map<string, number>();
    for (const it of saleItems) {
      if (!it.productId) continue;
      const qty = (it.quantity || 0) - (it.refundedQuantity || 0);
      soldQty.set(it.productId, (soldQty.get(it.productId) || 0) + qty);
      soldRevenue.set(it.productId, (soldRevenue.get(it.productId) || 0) + (it.totalPrice || 0));
    }

    const soldDays = new Set(saleItems.map((i) => i.productId));

    const productStats = products.map((p) => {
      const sold = soldQty.get(p.id) || 0;
      const value = (p.stock || 0) * (p.costPrice || 0);
      const isLow = p.stock <= (p.lowStockThreshold ?? 10);
      const dead = (p.stock || 0) > 0 && !soldDays.has(p.id);
      const days = 30;
      const rate = days ? sold / days : 0;
      const coverageDays = rate > 0 ? (p.stock || 0) / rate : null;
      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        stock: p.stock,
        value: round2(value),
        sold30: sold,
        revenue30: round2(soldRevenue.get(p.id) || 0),
        lowStock: isLow,
        deadStock: dead,
        fast: sold >= 10,
        slow: sold < 3,
        coverageDays: coverageDays != null ? round2(coverageDays) : null,
      };
    });

    let inventoryValue = 0, lowStockCount = 0, deadStockCount = 0;
    for (const p of productStats) {
      inventoryValue += p.value;
      if (p.lowStock) lowStockCount += 1;
      if (p.deadStock) deadStockCount += 1;
    }

    const byType = new Map<string, { quantity: number; count: number }>();
    for (const m of movements) {
      const t = byType.get(m.type) || { quantity: 0, count: 0 };
      t.quantity += m.quantity; t.count += 1;
      byType.set(m.type, t);
    }

    const prStats = { total: purchaseRequests.length, draft: 0, sent: 0, converted: 0, cancelled: 0 };
    for (const pr of purchaseRequests) {
      if (pr.status === "draft") prStats.draft += 1;
      else if (pr.status === "sent_to_supplier") prStats.sent += 1;
      else if (pr.status === "converted_to_po") prStats.converted += 1;
      else if (pr.status === "cancelled") prStats.cancelled += 1;
    }

    const adjustmentCount = adjustments.filter((a) => a.type === "adjustment").length;
    const wastageCount = adjustments.filter((a) => a.type === "wastage").length;
    const wastageQty = adjustments.reduce((s, a) => s + (a.type === "wastage" ? a.quantity : 0), 0);

    const fastMoving = [...productStats].filter((p) => p.fast).sort((a, b) => b.sold30 - a.sold30).slice(0, 10);
    const slowMoving = [...productStats].filter((p) => p.slow).sort((a, b) => a.sold30 - b.sold30).slice(0, 10);
    const deadStock = [...productStats].filter((p) => p.deadStock).sort((a, b) => b.value - a.value).slice(0, 15);
    const lowStock = [...productStats].filter((p) => p.lowStock).sort((a, b) => a.stock - b.stock).slice(0, 15);

    return {
      summary: {
        inventoryValue: round2(inventoryValue),
        products: products.length,
        lowStock: lowStockCount,
        deadStock: deadStockCount,
        fastMoving: fastMoving.length,
        slowMoving: slowMoving.length,
        adjustmentCount,
        wastageCount,
        wastageQty,
      },
      movementsByType: [...byType.entries()].map(([type, v]) => ({ type, quantity: v.quantity, count: v.count })),
      purchaseRequests: prStats,
      fastMoving,
      slowMoving,
      deadStock,
      lowStock,
    };
  }

  // ─────────────────────────────────────────────
  // Restaurant KPIs (kept for backward compat)
  // ─────────────────────────────────────────────
  async restaurant(
    tenantId: string,
    outletId: string | undefined,
    startDate?: string,
    endDate?: string
  ) {
    const endD = endDate ? new Date(endDate + "T23:59:59.999Z") : new Date();
    const startD = startDate
      ? new Date(startDate + "T00:00:00.000Z")
      : new Date(endD.getTime() - 30 * 86400000);

    const where: any = { tenantId, createdAt: { gte: startD, lte: endD } };
    if (outletId) where.outletId = outletId;

    const settings = outletId
      ? await this.prisma.outletSettings.findUnique({ where: { outletId } })
      : null;
    const offsetMin = tzOffsetMin(settings?.timezone);

    const sales = await this.prisma.sale.findMany({
      where,
      select: {
        id: true,
        total: true,
        tax: true,
        discount: true,
        paymentMethod: true,
        tableId: true,
        note: true,
        createdAt: true,
      },
    });

    let revenue = 0;
    let credit = 0;
    let tax = 0;
    let discount = 0;
    const byDay = new Map<string, { revenue: number; orders: number }>();
    const byHour = new Map<number, { revenue: number; orders: number }>();
    const bySource = {
      qr: { orders: 0, revenue: 0 },
      dine_in: { orders: 0, revenue: 0 },
      counter: { orders: 0, revenue: 0 },
    };
    const tablesUsed = new Set<string>();

    for (const s of sales) {
      const isCredit = s.paymentMethod === "credit";
      if (isCredit) credit += s.total;
      else revenue += s.total;
      tax += s.tax || 0;
      discount += s.discount || 0;

      const d = s.createdAt.toISOString().slice(0, 10);
      const prevD = byDay.get(d) || { revenue: 0, orders: 0 };
      byDay.set(d, { revenue: prevD.revenue + s.total, orders: prevD.orders + 1 });

      const h = localHour(s.createdAt, offsetMin);
      const prevH = byHour.get(h) || { revenue: 0, orders: 0 };
      byHour.set(h, { revenue: prevH.revenue + s.total, orders: prevH.orders + 1 });

      const isQr = (s.note || "").includes("Ordered via QR");
      if (isQr) {
        bySource.qr.orders += 1;
        bySource.qr.revenue += s.total;
      } else if (s.tableId) {
        bySource.dine_in.orders += 1;
        bySource.dine_in.revenue += s.total;
      } else {
        bySource.counter.orders += 1;
        bySource.counter.revenue += s.total;
      }
      if (s.tableId) tablesUsed.add(s.tableId);
    }

    const dOrder = await this.prisma.deliveryOrder.aggregate({
      where: { tenantId, createdAt: { gte: startD, lte: endD } },
      _count: { id: true },
      _sum: { total: true },
    });

    const items = await this.prisma.saleItem.findMany({
      where: { sale: where },
      select: { productName: true, quantity: true, totalPrice: true },
    });
    const dishMap = new Map<string, { qty: number; revenue: number }>();
    for (const it of items) {
      const cur = dishMap.get(it.productName) || { qty: 0, revenue: 0 };
      cur.qty += it.quantity || 0;
      cur.revenue += it.totalPrice || 0;
      dishMap.set(it.productName, cur);
    }
    const topDishes = [...dishMap.entries()]
      .map(([name, v]) => ({ name, qty: v.qty, revenue: round2(v.revenue) }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    const res = await this.prisma.reservation.findMany({
      where: {
        tenantId,
        createdAt: { gte: startD, lte: endD },
        ...(outletId ? { outletId } : {}),
      },
      select: { status: true, note: true, guestCount: true },
    });
    const reservations = { total: res.length, confirmed: 0, seated: 0, completed: 0, cancelled: 0, no_show: 0, online: 0, guests: 0 };
    for (const r of res) {
      if (r.status === "confirmed") reservations.confirmed += 1;
      else if (r.status === "seated") reservations.seated += 1;
      else if (r.status === "completed") reservations.completed += 1;
      else if (r.status === "cancelled") reservations.cancelled += 1;
      else if (r.status === "no_show") reservations.no_show += 1;
      if (r.status === "confirmed" || r.status === "seated" || r.status === "completed") reservations.guests += r.guestCount;
      if ((r.note || "").startsWith("Online booking")) reservations.online += 1;
    }

    const waitlist = await this.prisma.waitlistEntry.findMany({
      where: { tenantId, createdAt: { gte: startD, lte: endD }, ...(outletId ? { outletId } : {}) },
      select: { status: true, partySize: true },
    });
    const waitlistResolved = waitlist.filter((w) => w.status !== "waiting");
    const waitlistSeated = waitlist.filter((w) => w.status === "seated");
    const partyTotal = reservations.guests + waitlistSeated.reduce((s, w) => s + (w.partySize || 0), 0);
    const partyCount = reservations.confirmed + reservations.seated + reservations.completed + waitlistSeated.length;
    const avgPartySize = partyCount ? round2(partyTotal / partyCount) : 0;
    const reservationConversion = reservations.total ? round2(((reservations.seated + reservations.completed) / reservations.total) * 100) : 0;
    const waitlistConversion = waitlistResolved.length ? round2((waitlistSeated.length / waitlistResolved.length) * 100) : 0;

    const kitchen = await this.prisma.kitchenOrder.findMany({
      where: { tenantId, createdAt: { gte: startD, lte: endD } },
      select: { id: true, status: true },
    });

    const orders = sales.length + (dOrder._count?.id || 0);

    return {
      summary: {
        revenue: round2(revenue),
        credit: round2(credit),
        tax: round2(tax),
        discount: round2(discount),
        orders,
        avgOrder: orders ? round2((revenue + credit) / orders) : 0,
        tablesUsed: tablesUsed.size,
        dineIn: bySource.dine_in.orders,
        qr: bySource.qr.orders,
        counter: bySource.counter.orders,
        delivery: dOrder._count?.id || 0,
        reservations: reservations.total,
        online: reservations.online,
      },
      revenueByDay: [...byDay.entries()]
        .map(([date, v]) => ({ date, revenue: round2(v.revenue), orders: v.orders }))
        .sort((a, b) => (a.date < b.date ? -1 : 1)),
      revenueByHour: Array.from({ length: 24 }, (_, h) => ({
        hour: h,
        label: `${String(h).padStart(2, "0")}:00`,
        revenue: round2(byHour.get(h)?.revenue || 0),
        orders: byHour.get(h)?.orders || 0,
      })),
      ordersBySource: [
        { source: "dine_in", label: "Dine-in", orders: bySource.dine_in.orders, revenue: round2(bySource.dine_in.revenue) },
        { source: "qr", label: "QR Order", orders: bySource.qr.orders, revenue: round2(bySource.qr.revenue) },
        { source: "counter", label: "Counter", orders: bySource.counter.orders, revenue: round2(bySource.counter.revenue) },
        { source: "delivery", label: "Delivery", orders: dOrder._count?.id || 0, revenue: round2(dOrder._sum?.total || 0) },
      ],
      topDishes,
      reservations,
      kitchen: { total: kitchen.length, completed: kitchen.filter((k) => k.status === "served").length },
      avgPartySize,
      reservationConversion,
      waitlistConversion,
      waitlist: { total: waitlist.length, waiting: waitlist.filter((w) => w.status === "waiting").length, seated: waitlistSeated.length },
    };
  }

  // ─────────────────────────────────────────────
  // Floor timeline (day view)
  // ─────────────────────────────────────────────
  async timeline(tenantId: string, outletId: string | undefined, date?: string) {
    const d = date ? new Date(date + "T00:00:00.000Z") : new Date();
    const start = new Date(d);
    start.setHours(0, 0, 0, 0);
    const end = new Date(d);
    end.setHours(23, 59, 59, 999);

    const tables = await this.prisma.restaurantTable.findMany({
      where: outletId
        ? { tenantId, OR: [{ outletId }, { outletId: null }] }
        : { tenantId },
      include: { floor: true, section: true },
      orderBy: [{ floorId: "asc" }, { name: "asc" }],
    });

    const [activities, reservations, sales] = await Promise.all([
      this.prisma.tableActivity.findMany({
        where: { tenantId, createdAt: { gte: start, lte: end } },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.reservation.findMany({
        where: { tenantId, date: { gte: start, lte: end } },
        orderBy: { time: "asc" },
      }),
      this.prisma.sale.findMany({
        where: { tenantId, tableId: { not: null }, createdAt: { gte: start, lte: end } },
        select: { tableId: true, createdAt: true, total: true, note: true },
      }),
    ]);

    const settings = outletId
      ? await this.prisma.outletSettings.findUnique({ where: { outletId } })
      : null;
    const offsetMin = tzOffsetMin(settings?.timezone);

    const actByTable = new Map<string, { type: string; at: Date; local: string; message?: string | null }[]>();
    for (const a of activities) {
      if (!actByTable.has(a.tableId)) actByTable.set(a.tableId, []);
      actByTable.get(a.tableId)!.push({ type: a.type, at: a.createdAt, local: toLocal(a.createdAt, offsetMin), message: a.message });
    }
    const resByTable = new Map<string, { id: string; time: string; status: string; customerName: string; guestCount: number }[]>();
    for (const r of reservations) {
      if (!r.tableId) continue;
      if (!resByTable.has(r.tableId)) resByTable.set(r.tableId, []);
      resByTable.get(r.tableId)!.push({
        id: r.id,
        time: r.time,
        status: r.status,
        customerName: r.customerName,
        guestCount: r.guestCount,
      });
    }
    const salesByTable = new Map<string, { at: Date; local: string; total: number; note?: string | null }[]>();
    for (const s of sales) {
      if (!s.tableId) continue;
      if (!salesByTable.has(s.tableId)) salesByTable.set(s.tableId, []);
      salesByTable.get(s.tableId)!.push({ at: s.createdAt, local: toLocal(s.createdAt, offsetMin), total: s.total, note: s.note });
    }

    return {
      date: start.toISOString().slice(0, 10),
      openingHour: settings?.openingHour || "11:00",
      closingHour: settings?.closingHour || "23:00",
      tables: tables.map((t) => ({
        id: t.id,
        name: t.name,
        seats: t.seats,
        status: t.status,
        floorId: t.floorId,
        sectionName: t.section?.name || null,
        floorName: t.floor?.name || null,
        activities: actByTable.get(t.id) || [],
        reservations: resByTable.get(t.id) || [],
        sales: salesByTable.get(t.id) || [],
      })),
    };
  }

  // ─────────────────────────────────────────────
  // Executive dashboard — P&L overview
  // ─────────────────────────────────────────────
  // ─── Enhanced summary analytics with date-range / selected-date filters ───

  private dateKeyUTC(d: Date) {
    return d.toISOString().slice(0, 10);
  }

  private formatDayLabel(key: string) {
    try {
      return new Date(key + "T00:00:00.000Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    } catch { return key; }
  }

  private async computeSummaryPeriod(tenantId: string, outletId: string | undefined, startD: Date, endD: Date, includeBreakdowns: boolean) {
    const where: any = { tenantId, createdAt: { gte: startD, lte: endD }, status: { not: "held" } };
    if (outletId) where.outletId = outletId;
    const sales = await this.prisma.sale.findMany({
      where,
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true, name: true, costPrice: true,
                category: { select: { name: true } },
                brand: { select: { name: true } },
                preferredSupplier: { select: { name: true } },
              },
            },
          },
        },
        customer: { select: { id: true, name: true } },
      },
    });

    const completed = sales.filter((s) => s.status === "completed");
    let revenueExTax = 0, cost = 0, discounts = 0, taxCollected = 0, salesIncTax = 0;
    const trendMap = new Map<string, { date: string; label: string; revenueExTax: number; cost: number; profit: number; salesIncTax: number; orders: number }>();
    const productMap = new Map<string, any>();
    const brandMap = new Map<string, any>();
    const categoryMap = new Map<string, any>();
    const supplierMap = new Map<string, any>();
    const customerMap = new Map<string, any>();
    const paymentMap = new Map<string, { method: string; revenue: number; orders: number }>();

    const addGroup = (map: Map<string, any>, key: string, revenue: number, lineCost: number, qty: number, extra?: any) => {
      const cur = map.get(key) || { name: key, revenue: 0, cost: 0, profit: 0, qty: 0, ...extra };
      cur.revenue = round2(cur.revenue + revenue);
      cur.cost = round2(cur.cost + lineCost);
      cur.profit = round2(cur.revenue - cur.cost);
      cur.qty = Math.round((cur.qty + qty) * 1000) / 1000;
      if (extra) {
        for (const k of Object.keys(extra)) {
          if (typeof extra[k] === "number") cur[k] = Math.round((cur[k] + extra[k]) * 100) / 100;
          else if (cur[k] === undefined) cur[k] = extra[k];
        }
      }
      map.set(key, cur);
    };

    for (const sale of completed) {
      const saleRev = round2(Math.max(0, (Number(sale.total) || 0) - (Number(sale.tax) || 0)));
      const saleTax = round2(Number(sale.tax) || 0);
      const saleDiscount = round2(Number(sale.discount) || 0);
      const saleTotal = round2(Number(sale.total) || 0);
      revenueExTax = round2(revenueExTax + saleRev);
      taxCollected = round2(taxCollected + saleTax);
      discounts = round2(discounts + saleDiscount);
      salesIncTax = round2(salesIncTax + saleTotal);

      const key = this.dateKeyUTC(sale.createdAt);
      const t = trendMap.get(key) || { date: key, label: this.formatDayLabel(key), revenueExTax: 0, cost: 0, profit: 0, salesIncTax: 0, orders: 0 };
      t.revenueExTax = round2(t.revenueExTax + saleRev);
      t.salesIncTax = round2(t.salesIncTax + saleTotal);
      t.orders += 1;

      let saleCost = 0;
      for (const item of sale.items) {
        const qty = Math.max(0, (Number(item.quantity) || 0) - (Number(item.refundedQuantity) || 0));
        if (qty <= 0) continue;
        const baseQty = qty * (Number((item as any).unitScale) > 0 ? Number((item as any).unitScale) : 1);
        const unitCost = Number((item as any).product?.costPrice) || 0;
        const lineCost = round2(baseQty * unitCost);
        const lineRev = saleTotal > 0 ? round2((Number(item.totalPrice) || 0) * (saleRev / saleTotal)) : round2(Number(item.totalPrice) || 0);
        saleCost = round2(saleCost + lineCost);
        if (includeBreakdowns) {
          const prodName = item.productName || (item as any).product?.name || "Item";
          addGroup(productMap, prodName, lineRev, lineCost, qty, { productId: item.productId || null });
          addGroup(brandMap, (item as any).product?.brand?.name || "Unbranded", lineRev, lineCost, qty);
          addGroup(categoryMap, (item as any).product?.category?.name || "Uncategorized", lineRev, lineCost, qty);
          addGroup(supplierMap, (item as any).product?.preferredSupplier?.name || "Unassigned supplier", lineRev, lineCost, qty);
        }
      }
      cost = round2(cost + saleCost);
      t.cost = round2(t.cost + saleCost);
      t.profit = round2(t.revenueExTax - t.cost);
      trendMap.set(key, t);

      if (includeBreakdowns) {
        const custName = sale.customer?.name || "Walk-in customer";
        const cur = customerMap.get(custName) || { name: custName, revenue: 0, cost: 0, profit: 0, orders: 0, qty: 0 };
        cur.revenue = round2(cur.revenue + saleRev);
        cur.cost = round2(cur.cost + saleCost);
        cur.profit = round2(cur.revenue - cur.cost);
        cur.orders += 1;
        customerMap.set(custName, cur);
        const pmKey = String(sale.paymentMethod || "cash");
        const pm = paymentMap.get(pmKey) || { method: pmKey, revenue: 0, orders: 0 };
        pm.revenue = round2(pm.revenue + saleRev);
        pm.orders += 1;
        paymentMap.set(pmKey, pm);
      }
    }

    const refundBills = sales.filter((s) => ["refunded", "partially_refunded"].includes(s.status)).length;
    const voidBills = sales.filter((s) => s.status === "voided").length;
    const profit = round2(revenueExTax - cost);
    const summary = {
      revenueExTax: round2(revenueExTax),
      cost: round2(cost),
      profit,
      discounts: round2(discounts),
      taxCollected: round2(taxCollected),
      salesIncTax: round2(salesIncTax),
      salesCount: completed.length,
      refundBills,
      voidBills,
      avgSale: completed.length ? round2(salesIncTax / completed.length) : 0,
      marginPct: revenueExTax > 0 ? round2((profit / revenueExTax) * 100) : 0,
    };

    const trend: any[] = [];
    const cursor = new Date(startD);
    while (cursor.getTime() <= endD.getTime() && trend.length < 400) {
      const key = this.dateKeyUTC(cursor);
      trend.push(trendMap.get(key) || { date: key, label: this.formatDayLabel(key), revenueExTax: 0, cost: 0, profit: 0, salesIncTax: 0, orders: 0 });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    const sorted = (map: Map<string, any>, key: "revenue" | "profit" | "qty" = "revenue") =>
      [...map.values()].map((x) => ({ ...x, marginPct: x.revenue > 0 ? round2((x.profit / x.revenue) * 100) : null })).sort((a, b) => (b[key] || 0) - (a[key] || 0)).slice(0, 50);

    return {
      summary,
      trend,
      breakdowns: includeBreakdowns ? {
        products: sorted(productMap),
        brands: sorted(brandMap),
        categories: sorted(categoryMap),
        suppliers: sorted(supplierMap),
        customers: [...customerMap.values()].map((c) => ({ ...c, marginPct: c.revenue > 0 ? round2((c.profit / c.revenue) * 100) : null, avgOrder: c.orders ? round2(c.revenue / c.orders) : 0 })).sort((a, b) => b.revenue - a.revenue).slice(0, 50),
        paymentMethods: [...paymentMap.values()].sort((a, b) => b.revenue - a.revenue),
      } : undefined,
    };
  }

  async summary(tenantId: string, outletId?: string, startDate?: string, endDate?: string, selectedDate?: string) {
    let { startD, endD } = this.periodRange(startDate, endDate);
    if (startD > endD) { const tmp = startD; startD = endD; endD = tmp; }
    const span = Math.max(0, endD.getTime() - startD.getTime());
    const prevEnd = new Date(startD.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - span);

    const selectedKey = selectedDate || this.dateKeyUTC(endD);
    const selStart = new Date(selectedKey + "T00:00:00.000Z");
    const selEnd = new Date(selectedKey + "T23:59:59.999Z");

    const [cur, prev, selectedSales, products, outletOverrides] = await Promise.all([
      this.computeSummaryPeriod(tenantId, outletId, startD, endD, true),
      this.computeSummaryPeriod(tenantId, outletId, prevStart, prevEnd, false),
      this.prisma.sale.findMany({
        where: {
          tenantId, status: "completed",
          ...(outletId ? { outletId } : {}),
          createdAt: { gte: selStart, lte: selEnd },
        },
        include: { items: { include: { product: { select: { costPrice: true } } } } },
      }),
      this.prisma.product.findMany({
        where: { tenantId, trackStock: true },
        select: { id: true, name: true, sku: true, stock: true, costPrice: true, sellingPrice: true, lowStockThreshold: true },
      }),
      outletId ? this.prisma.productOutlet.findMany({ where: { tenantId, outletId } }) : Promise.resolve([]),
    ]);

    const overrideMap = new Map(outletOverrides.map((o) => [o.productId, o]));
    let selRevenue = 0, selCost = 0, selTax = 0, selTotal = 0;
    const hourlyMap = new Map<number, { revenueExTax: number; cost: number; profit: number; orders: number }>();
    for (const sale of selectedSales) {
      const saleRev = round2(Math.max(0, (Number(sale.total) || 0) - (Number(sale.tax) || 0)));
      const saleTotal = round2(Number(sale.total) || 0);
      let saleCost = 0;
      for (const item of sale.items) {
        const qty = Math.max(0, (Number(item.quantity) || 0) - (Number(item.refundedQuantity) || 0));
        const baseQty = qty * (Number((item as any).unitScale) > 0 ? Number((item as any).unitScale) : 1);
        saleCost = round2(saleCost + baseQty * (Number((item as any).product?.costPrice) || 0));
      }
      selRevenue = round2(selRevenue + saleRev);
      selCost = round2(selCost + saleCost);
      selTax = round2(selTax + (Number(sale.tax) || 0));
      selTotal = round2(selTotal + saleTotal);
      const h = sale.createdAt.getUTCHours();
      const curH = hourlyMap.get(h) || { revenueExTax: 0, cost: 0, profit: 0, orders: 0 };
      curH.revenueExTax = round2(curH.revenueExTax + saleRev);
      curH.cost = round2(curH.cost + saleCost);
      curH.profit = round2(curH.revenueExTax - curH.cost);
      curH.orders += 1;
      hourlyMap.set(h, curH);
    }
    const hourly = Array.from({ length: 24 }, (_, h) => {
      const row = hourlyMap.get(h) || { revenueExTax: 0, cost: 0, profit: 0, orders: 0 };
      return { hour: h, label: `${String(h).padStart(2, "0")}:00`, ...row };
    });

    const metric = (key: keyof typeof cur.summary) => {
      const value = Number(cur.summary[key]) || 0;
      const previous = Number(prev.summary[key]) || 0;
      return { value, previous, pct: pct(value, previous) };
    };

    const inventoryProducts = products.map((p) => {
      const o = overrideMap.get(p.id);
      const stock = Number(o?.stock ?? p.stock) || 0;
      const cost = Number(o?.costPrice ?? p.costPrice) || 0;
      return { id: p.id, name: p.name, sku: p.sku, stock, costPrice: cost, sellingPrice: Number(o?.sellingPrice ?? p.sellingPrice) || 0, value: round2(stock * cost), lowStockThreshold: p.lowStockThreshold };
    });
    const inventory = {
      totalProducts: inventoryProducts.length,
      totalUnits: Math.round(inventoryProducts.reduce((s, p) => s + p.stock, 0) * 1000) / 1000,
      totalValue: round2(inventoryProducts.reduce((s, p) => s + p.value, 0)),
      retailValue: round2(inventoryProducts.reduce((s, p) => s + p.stock * p.sellingPrice, 0)),
      outOfStock: inventoryProducts.filter((p) => p.stock <= 0).length,
      lowStock: inventoryProducts.filter((p) => p.stock > 0 && p.lowStockThreshold != null && p.stock <= p.lowStockThreshold).length,
      topValue: [...inventoryProducts].sort((a, b) => b.value - a.value).slice(0, 20),
    };

    return {
      range: {
        startDate: this.dateKeyUTC(startD),
        endDate: this.dateKeyUTC(endD),
        days: cur.trend.length,
        previousStartDate: this.dateKeyUTC(prevStart),
        previousEndDate: this.dateKeyUTC(prevEnd),
      },
      selectedDate: selectedKey,
      metrics: {
        revenueExTax: metric("revenueExTax"),
        cost: metric("cost"),
        profit: metric("profit"),
        discounts: metric("discounts"),
        taxCollected: metric("taxCollected"),
        salesIncTax: metric("salesIncTax"),
        salesCount: metric("salesCount"),
        refundBills: metric("refundBills"),
        voidBills: metric("voidBills"),
        avgSale: metric("avgSale"),
        marginPct: metric("marginPct"),
      },
      selectedDateSummary: {
        date: selectedKey,
        label: this.formatDayLabel(selectedKey),
        revenueExTax: round2(selRevenue),
        cost: round2(selCost),
        profit: round2(selRevenue - selCost),
        taxCollected: round2(selTax),
        salesIncTax: round2(selTotal),
        salesCount: selectedSales.length,
      },
      trend: cur.trend,
      hourly,
      breakdowns: cur.breakdowns,
      inventory,
    };
  }

  async executive(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const { startD, endD } = this.periodRange(startDate, endDate);
    const span = endD.getTime() - startD.getTime();
    const prevEnd = new Date(startD.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - span);

    const saleWhere = (s: Date, e: Date): any => {
      const w: any = { tenantId, status: "completed", createdAt: { gte: s, lte: e } };
      if (outletId) w.outletId = outletId;
      return w;
    };

    const computeMoney = async (s: Date, e: Date) => {
      const [sales, items, expenses, refundSales] = await Promise.all([
        this.prisma.sale.findMany({ where: saleWhere(s, e), select: { total: true, tax: true, discount: true } }),
        this.prisma.saleItem.findMany({
          where: { sale: saleWhere(s, e) },
          select: { productId: true, quantity: true, refundedQuantity: true, unitPrice: true },
        }),
        this.prisma.expense.findMany({
          where: { tenantId, ...(outletId ? { outletId } : {}), date: { gte: s, lte: e } },
          select: { amount: true, gstAmount: true, category: true },
        }),
        this.prisma.sale.findMany({
          where: { tenantId, status: { in: ["refunded", "partially_refunded", "voided"] }, createdAt: { gte: s, lte: e }, ...(outletId ? { outletId } : {}) },
          select: { total: true },
        }),
      ]);
      const revenue = sales.reduce((sum, x) => sum + x.total, 0);
      const refunds = refundSales.reduce((sum, x) => sum + x.total, 0);
      const tax = sales.reduce((sum, x) => sum + (x.tax || 0), 0);
      const discount = sales.reduce((sum, x) => sum + (x.discount || 0), 0);
      const expensesTotal = expenses.reduce((sum, x) => sum + (x.amount || 0) + (x.gstAmount || 0), 0);
      const byCategory: Record<string, number> = {};
      for (const ex of expenses) byCategory[ex.category] = round2((byCategory[ex.category] || 0) + (ex.amount || 0) + (ex.gstAmount || 0));
      return { revenue, refunds, tax, discount, expensesTotal, byCategory };
    };

    const [cur, prev, custs, products] = await Promise.all([
      computeMoney(startD, endD),
      computeMoney(prevStart, prevEnd),
      this.prisma.customer.findMany({ where: { tenantId }, select: { outstandingBalance: true } }),
      this.prisma.product.findMany({ where: { tenantId }, select: { id: true, name: true, stock: true, costPrice: true } }),
    ]);

    // gross profit: completed sale items against product cost
    const itemWhere: any = { sale: saleWhere(startD, endD) };
    const items = await this.prisma.saleItem.findMany({
      where: itemWhere,
      select: { productId: true, productName: true, quantity: true, refundedQuantity: true, unitPrice: true, totalPrice: true },
    });
    const prevItems = await this.prisma.saleItem.findMany({
      where: { sale: saleWhere(prevStart, prevEnd) },
      select: { productId: true, quantity: true, refundedQuantity: true, unitPrice: true },
    });

    const costMap = new Map(products.map((p) => [p.id, p.costPrice || 0]));
    const grossOf = (arr: any[]) =>
      arr.reduce((sum, it) => sum + (it.quantity - (it.refundedQuantity || 0)) * (it.unitPrice - (it.productId ? costMap.get(it.productId) || 0 : 0)), 0);

    const grossProfit = grossOf(items);
    const grossProfitPrev = grossOf(prevItems);
    const netProfit = cur.revenue - grossProfit - cur.expensesTotal;
    const netProfitPrev = prev.revenue - grossProfitPrev - prev.expensesTotal;

    const outstandingCredit = round2(custs.reduce((s, c) => s + (c.outstandingBalance || 0), 0));
    const inventoryValue = round2(products.reduce((s, p) => s + (p.stock || 0) * (p.costPrice || 0), 0));

    const soldQty = new Map<string, number>();
    const soldRevenue = new Map<string, number>();
    for (const it of items) {
      const qty = (it.quantity || 0) - (it.refundedQuantity || 0);
      if (!qty) continue;
      soldQty.set(it.productName, (soldQty.get(it.productName) || 0) + qty);
      soldRevenue.set(it.productName, (soldRevenue.get(it.productName) || 0) + (it.totalPrice || 0));
    }
    const productNameMap = new Map(products.map((p) => [p.name, p]));
    const topProducts = [...soldRevenue.entries()]
      .map(([name, revenue]) => ({ name, qty: soldQty.get(name) || 0, revenue: round2(revenue) }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);
    const slowProducts = [...soldQty.entries()]
      .map(([name, qty]) => ({ name, qty, stock: productNameMap.get(name)?.stock || 0 }))
      .filter((p) => p.stock > 0)
      .sort((a, b) => a.qty - b.qty)
      .slice(0, 10);

    const [emp, kitch, cust] = await Promise.all([
      this.employees(tenantId, outletId, startDate, endDate),
      this.kitchen(tenantId, outletId, startDate, endDate),
      this.customers(tenantId, outletId, startDate, endDate),
    ]);

    return {
      range: { startDate: startD.toISOString().slice(0, 10), endDate: endD.toISOString().slice(0, 10) },
      revenue: { current: round2(cur.revenue), previous: round2(prev.revenue), deltaPct: pct(cur.revenue, prev.revenue) },
      grossProfit: { current: round2(grossProfit), previous: round2(grossProfitPrev), deltaPct: pct(grossProfit, grossProfitPrev) },
      expenses: {
        current: round2(cur.expensesTotal),
        previous: round2(prev.expensesTotal),
        deltaPct: pct(cur.expensesTotal, prev.expensesTotal),
        byCategory: cur.byCategory,
      },
      netProfit: { current: round2(netProfit), previous: round2(netProfitPrev), deltaPct: pct(netProfit, netProfitPrev) },
      refunds: { current: round2(cur.refunds), previous: round2(prev.refunds) },
      tax: round2(cur.tax),
      discount: round2(cur.discount),
      outstandingCredit,
      inventoryValue,
      topProducts,
      slowProducts,
      bestWaiters: emp.waiters.slice(0, 5).map((w) => ({ id: w.id, name: w.name, revenue: w.revenue, orders: w.orders })),
      kitchen: {
        served: kitch.summary.served,
        total: kitch.summary.total,
        avgPrepMin: kitch.summary.avgPrepMin,
        delayRate: kitch.summary.delayRate,
        completionRate: kitch.summary.completionRate,
      },
      customers: {
        total: cust.summary.totalCustomers,
        new: cust.summary.newCustomers,
        returning: cust.summary.returning,
        repeatRate: cust.summary.repeatRate,
      },
    };
  }
}
