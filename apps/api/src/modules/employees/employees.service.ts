import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

interface Range {
  startDate?: string;
  endDate?: string;
}

@Injectable()
export class EmployeesService {
  constructor(private prisma: PrismaService) {}

  private rangeWhere(range: Range) {
    const where: any = {};
    if (range.startDate || range.endDate) {
      where.createdAt = {};
      if (range.startDate) where.createdAt.gte = new Date(range.startDate);
      if (range.endDate) where.createdAt.lte = new Date(range.endDate);
    }
    return where;
  }

  private avg(arr: number[]) {
    return arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0;
  }

  private async waiterKpi(tenantId: string, outletId: string | undefined, range: Range) {
    const where: any = { tenantId, waiterId: { not: null }, ...(outletId ? { outletId } : {}) };
    if (range.startDate || range.endDate) {
      where.createdAt = {};
      if (range.startDate) where.createdAt.gte = new Date(range.startDate);
      if (range.endDate) where.createdAt.lte = new Date(range.endDate);
    }

    const sales = await this.prisma.sale.findMany({
      where,
      select: {
        waiterId: true,
        total: true,
        tip: true,
        discount: true,
        status: true,
        tableId: true,
        createdAt: true,
      },
    });

    // table seated time for dwell computation
    const seatedRows = await this.prisma.tableActivity.findMany({
      where: {
        tenantId,
        type: "seated",
        ...(range.startDate || range.endDate
          ? { createdAt: range.endDate ? { lte: new Date(range.endDate) } : {} }
          : {}),
      },
      select: { tableId: true, createdAt: true },
    });
    const seatedByTable = new Map<string, number>();
    for (const r of seatedRows) {
      const t = r.createdAt.getTime();
      if (!seatedByTable.has(r.tableId) || t < seatedByTable.get(r.tableId)!) {
        seatedByTable.set(r.tableId, t);
      }
    }

    const byWaiter = new Map<string, {
      id: string;
      orders: number;
      total: number;
      tips: number;
      discounts: number;
      refunds: number;
      tables: Set<string>;
      dwellMinutes: number[];
    }>();

    const ensure = (wid: string) => {
      if (!byWaiter.has(wid)) {
        byWaiter.set(wid, { id: wid, orders: 0, total: 0, tips: 0, discounts: 0, refunds: 0, tables: new Set(), dwellMinutes: [] });
      }
      return byWaiter.get(wid)!;
    };

    for (const s of sales) {
      const w = ensure(s.waiterId!);
      w.orders += 1;
      w.total += s.total;
      w.tips += s.tip || 0;
      w.discounts += s.discount || 0;
      if (s.status === "refunded") w.refunds += 1;
      if (s.tableId) {
        w.tables.add(s.tableId);
        const seatedAt = seatedByTable.get(s.tableId);
        if (seatedAt) {
          const mins = (s.createdAt.getTime() - seatedAt) / 60000;
          if (mins >= 0) w.dwellMinutes.push(mins);
        }
      }
    }

    const waiters = await this.prisma.waiter.findMany({
      where: { tenantId },
      select: { id: true, name: true },
    });
    const nameMap = new Map(waiters.map((x) => [x.id, x.name]));

    const employees = Array.from(byWaiter.values())
      .map((w) => {
        const avgDwell = this.avg(w.dwellMinutes);
        return {
          id: w.id,
          name: nameMap.get(w.id) || "Unknown",
          orders: w.orders,
          total: Math.round(w.total * 100) / 100,
          avgBill: w.orders ? Math.round((w.total / w.orders) * 100) / 100 : 0,
          tips: Math.round(w.tips * 100) / 100,
          avgTip: w.orders ? Math.round((w.tips / w.orders) * 100) / 100 : 0,
          discounts: Math.round(w.discounts * 100) / 100,
          refunds: w.refunds,
          tablesServed: w.tables.size,
          avgTableMinutes: Math.round(avgDwell * 10) / 10,
        };
      })
      .sort((a, b) => b.total - a.total);

    return {
      role: "waiter",
      summary: {
        employees: employees.length,
        orders: employees.reduce((s, e) => s + e.orders, 0),
        total: Math.round(employees.reduce((s, e) => s + e.total, 0) * 100) / 100,
        tips: Math.round(employees.reduce((s, e) => s + e.tips, 0) * 100) / 100,
      },
      employees,
    };
  }

  private async kitchenKpi(tenantId: string, outletId: string | undefined, range: Range) {
    const where: any = { tenantId, ...(outletId ? { outletId } : {}) };
    if (range.startDate || range.endDate) {
      where.createdAt = {};
      if (range.startDate) where.createdAt.gte = new Date(range.startDate);
      if (range.endDate) where.createdAt.lte = new Date(range.endDate);
    }

    const orders = await this.prisma.kitchenOrder.findMany({
      where,
      select: {
        assignedTo: true,
        items: true,
        status: true,
        estimatedPrepMinutes: true,
        startedAt: true,
        completedAt: true,
        createdAt: true,
      },
    });

    // Dish-level slowest / fastest across the whole kitchen
    const dishTimes = new Map<string, number[]>();
    const dishCount = new Map<string, number>();
    let allPreps: number[] = [];
    let allDelays: number[] = [];

    const byCook = new Map<string, {
      id: string;
      orders: number;
      completed: number;
      prepMinutes: number[];
      delays: number[];
      items: number;
    }>();

    const ensure = (uid: string) => {
      if (!byCook.has(uid)) {
        byCook.set(uid, { id: uid, orders: 0, completed: 0, prepMinutes: [], delays: [], items: 0 });
      }
      return byCook.get(uid)!;
    };

    for (const o of orders) {
      let parsed: any[] = [];
      try { parsed = JSON.parse(o.items || "[]"); } catch { parsed = []; }
      const itemQty = Array.isArray(parsed) ? parsed.reduce((s: number, i: any) => s + (i.qty || 1), 0) : 0;

      if (o.assignedTo) {
        const c = ensure(o.assignedTo);
        c.orders += 1;
        c.items += itemQty;
        if (o.status === "served") c.completed += 1;
      }

      if (o.completedAt && o.status === "served") {
        const totalMs = o.completedAt.getTime() - o.createdAt.getTime();
        const prepMs = o.startedAt ? o.completedAt.getTime() - o.startedAt.getTime() : totalMs;
        if (prepMs >= 0) {
          const mins = prepMs / 60000;
          allPreps.push(mins);
          if (o.assignedTo) ensure(o.assignedTo).prepMinutes.push(mins);
        }
        const est = o.estimatedPrepMinutes;
        if (est) {
          const delay = totalMs / 60000 - est;
          allDelays.push(delay);
          if (o.assignedTo) ensure(o.assignedTo).delays.push(delay);
        }
        if (Array.isArray(parsed)) {
          const perUnit = totalMs / 60000 / Math.max(1, itemQty);
          for (const item of parsed) {
            const name = item?.name || "Unknown";
            const qty = item?.qty || 1;
            if (!dishTimes.has(name)) dishTimes.set(name, []);
            if (!dishCount.has(name)) dishCount.set(name, 0);
            dishTimes.get(name)!.push(perUnit);
            dishCount.set(name, dishCount.get(name)! + qty);
          }
        }
      }
    }

    const users = await this.prisma.user.findMany({
      where: { tenantId },
      select: { id: true, name: true },
    });
    const nameMap = new Map(users.map((x) => [x.id, x.name]));

    const employees = Array.from(byCook.values())
      .map((c) => {
        const positiveDelays = c.delays.filter((d) => d > 0);
        return {
          id: c.id,
          name: nameMap.get(c.id) || "Unknown",
          orders: c.orders,
          completed: c.completed,
          items: c.items,
          avgPrepMinutes: c.prepMinutes.length ? Math.round((this.avg(c.prepMinutes)) * 10) / 10 : null,
          delayedTickets: positiveDelays.length,
          avgDelayMinutes: positiveDelays.length ? Math.round(this.avg(positiveDelays) * 10) / 10 : 0,
          utilizationPct: c.orders ? Math.round((c.completed / c.orders) * 100) : 0,
        };
      })
      .sort((a, b) => b.orders - a.orders);

    const dishRows = Array.from(dishTimes.entries())
      .map(([name, times]) => ({
        name,
        orders: dishCount.get(name) || 0,
        avgMinutes: Math.round(this.avg(times) * 10) / 10,
      }))
      .sort((a, b) => b.avgMinutes - a.avgMinutes);

    return {
      role: "kitchen",
      summary: {
        orders: orders.length,
        completed: orders.filter((o) => o.status === "served").length,
        avgPrepMinutes: allPreps.length ? Math.round(this.avg(allPreps) * 10) / 10 : null,
        avgDelayMinutes: allDelays.filter((d) => d > 0).length ? Math.round(this.avg(allDelays.filter((d) => d > 0)) * 10) / 10 : 0,
        delayedTickets: allDelays.filter((d) => d > 0).length,
      },
      slowestDishes: dishRows.slice(0, 5),
      fastestDishes: [...dishRows].reverse().slice(0, 5),
      employees,
    };
  }

  private async cashierKpi(tenantId: string, outletId: string | undefined, range: Range) {
    const where: any = { tenantId, ...(outletId ? { outletId } : {}) };
    if (range.startDate || range.endDate) {
      where.createdAt = {};
      if (range.startDate) where.createdAt.gte = new Date(range.startDate);
      if (range.endDate) where.createdAt.lte = new Date(range.endDate);
    }

    const sales = await this.prisma.sale.findMany({
      where,
      select: { userId: true, total: true, discount: true, status: true, paymentMethod: true },
    });

    const byCashier = new Map<string, {
      id: string;
      transactions: number;
      total: number;
      cashTotal: number;
      creditTotal: number;
      refunds: number;
      refundAmount: number;
      voids: number;
      discounts: number;
    }>();

    const ensure = (uid: string) => {
      if (!byCashier.has(uid)) {
        byCashier.set(uid, { id: uid, transactions: 0, total: 0, cashTotal: 0, creditTotal: 0, refunds: 0, refundAmount: 0, voids: 0, discounts: 0 });
      }
      return byCashier.get(uid)!;
    };

    for (const s of sales) {
      const c = ensure(s.userId);
      if (s.status === "refunded") {
        c.refunds += 1;
        c.refundAmount += s.total;
      } else if (s.status === "voided") {
        c.voids += 1;
      }
      if (s.status === "completed") {
        c.transactions += 1;
        c.total += s.total;
        c.discounts += s.discount || 0;
        if (s.paymentMethod === "cash") c.cashTotal += s.total;
        if (s.paymentMethod === "credit") c.creditTotal += s.total;
      }
    }

    // register sessions: cash difference + shift accuracy
    const sessionWhere: any = { tenantId, isOpen: false, closedAt: { not: null }, ...(outletId ? { outletId } : {}) };
    if (range.startDate) sessionWhere.openedAt = { gte: new Date(range.startDate) };
    if (range.endDate) {
      sessionWhere.openedAt = { ...(sessionWhere.openedAt || {}), lte: new Date(range.endDate) };
    }
    const sessions = await this.prisma.registerSession.findMany({
      where: sessionWhere,
      select: { userId: true, variance: true, openedAt: true, closedAt: true },
    });

    const sessionByUser = new Map<string, { variance: number[]; shifts: number; exactShifts: number; shiftMinutes: number[] }>();
    for (const sess of sessions) {
      if (!sess.userId) continue;
      if (!sessionByUser.has(sess.userId)) {
        sessionByUser.set(sess.userId, { variance: [], shifts: 0, exactShifts: 0, shiftMinutes: [] });
      }
      const rec = sessionByUser.get(sess.userId)!;
      rec.shifts += 1;
      const v = sess.variance || 0;
      rec.variance.push(v);
      if (Math.abs(v) < 0.01) rec.exactShifts += 1;
      if (sess.closedAt) {
        const mins = (sess.closedAt.getTime() - sess.openedAt.getTime()) / 60000;
        if (mins >= 0) rec.shiftMinutes.push(mins);
      }
    }

    const users = await this.prisma.user.findMany({
      where: { tenantId },
      select: { id: true, name: true },
    });
    const nameMap = new Map(users.map((x) => [x.id, x.name]));

    const employees = Array.from(byCashier.values())
      .map((c) => {
        const sess = sessionByUser.get(c.id);
        return {
          id: c.id,
          name: nameMap.get(c.id) || "Unknown",
          transactions: c.transactions,
          total: Math.round(c.total * 100) / 100,
          avgOrder: c.transactions ? Math.round((c.total / c.transactions) * 100) / 100 : 0,
          cashTotal: Math.round(c.cashTotal * 100) / 100,
          creditTotal: Math.round(c.creditTotal * 100) / 100,
          refunds: c.refunds,
          refundAmount: Math.round(c.refundAmount * 100) / 100,
          voids: c.voids,
          discounts: Math.round(c.discounts * 100) / 100,
          cashDifference: sess ? Math.round(this.avg(sess.variance) * 100) / 100 : 0,
          shiftCloseAccuracyPct: sess && sess.shifts ? Math.round((sess.exactShifts / sess.shifts) * 100) : null,
          shifts: sess ? sess.shifts : 0,
          avgShiftMinutes: sess && sess.shiftMinutes.length ? Math.round(this.avg(sess.shiftMinutes)) : null,
        };
      })
      .sort((a, b) => b.total - a.total);

    return {
      role: "cashier",
      summary: {
        transactions: employees.reduce((s, e) => s + e.transactions, 0),
        total: Math.round(employees.reduce((s, e) => s + e.total, 0) * 100) / 100,
        refunds: employees.reduce((s, e) => s + e.refunds, 0),
        voids: employees.reduce((s, e) => s + e.voids, 0),
      },
      employees,
    };
  }

  private async cleanerKpi(tenantId: string, range: Range) {
    const where: any = { tenantId, type: { in: ["cleaning_started", "cleaning_done", "cleaning_assigned"] } };
    if (range.startDate || range.endDate) {
      where.createdAt = {};
      if (range.startDate) where.createdAt.gte = new Date(range.startDate);
      if (range.endDate) where.createdAt.lte = new Date(range.endDate);
    }

    const activities = await this.prisma.tableActivity.findMany({
      where,
      select: { tableId: true, type: true, message: true, waiterName: true, createdAt: true, completedAt: true },
      orderBy: { createdAt: "asc" },
    });

    // build per-table sequence to compute cleaning duration + response time
    const startedByTable = new Map<string, { createdAt: Date; cleaner: string }>();
    const byCleaner = new Map<string, {
      name: string;
      tasks: number;
      tables: Set<string>;
      durations: number[];
      responseTimes: number[];
      missed: number;
    }>();

    const ensure = (name: string) => {
      if (!byCleaner.has(name)) {
        byCleaner.set(name, { name, tasks: 0, tables: new Set(), durations: [], responseTimes: [], missed: 0 });
      }
      return byCleaner.get(name)!;
    };

    for (const a of activities) {
      const msg = a.message || "";
      if (a.type === "cleaning_started") {
        startedByTable.set(a.tableId, { createdAt: a.createdAt, cleaner: this.extractCleaner(msg) || a.waiterName || "Unassigned" });
      } else if (a.type === "cleaning_assigned") {
        const existing = startedByTable.get(a.tableId);
        const cleaner = this.extractCleaner(msg) || a.waiterName || "Unassigned";
        if (existing) existing.cleaner = cleaner;
      } else if (a.type === "cleaning_done") {
        const started = startedByTable.get(a.tableId);
        const cleaner = a.waiterName || (started ? started.cleaner : "Unassigned");
        const c = ensure(cleaner);
        c.tasks += 1;
        c.tables.add(a.tableId);
        if (started && a.completedAt) {
          const dur = (a.completedAt.getTime() - started.createdAt.getTime()) / 60000;
          if (dur >= 0) c.durations.push(dur);
        }
        if (started) {
          // response time = time from previous activity (closest prior) to cleaning request
          const prev = await this.prisma.tableActivity.findFirst({
            where: { tenantId, tableId: a.tableId, createdAt: { lt: started.createdAt } },
            orderBy: { createdAt: "desc" },
            select: { createdAt: true },
          });
          if (prev) {
            const resp = (started.createdAt.getTime() - prev.createdAt.getTime()) / 60000;
            if (resp >= 0) c.responseTimes.push(resp);
          }
        }
        startedByTable.delete(a.tableId);
      }
    }

    // pending / missed requests (started without done yet)
    for (const [tableId, started] of startedByTable) {
      const c = ensure(started.cleaner);
      c.missed += 1;
      const stillCleaning = await this.prisma.restaurantTable.findFirst({
        where: { id: tableId, tenantId, status: "cleaning" },
        select: { id: true },
      });
      if (!stillCleaning) c.tables.add(tableId);
    }

    const employees = Array.from(byCleaner.values())
      .map((c) => ({
        id: c.name,
        name: c.name,
        tasks: c.tasks,
        tablesCleaned: c.tables.size,
        avgCleaningMinutes: c.durations.length ? Math.round(this.avg(c.durations) * 10) / 10 : null,
        avgResponseMinutes: c.responseTimes.length ? Math.round(this.avg(c.responseTimes) * 10) / 10 : null,
        missedRequests: c.missed,
      }))
      .sort((a, b) => b.tasks - a.tasks);

    return {
      role: "cleaner",
      summary: {
        tasks: employees.reduce((s, e) => s + e.tasks, 0),
        tablesCleaned: employees.reduce((s, e) => s + e.tablesCleaned, 0),
        missedRequests: employees.reduce((s, e) => s + e.missedRequests, 0),
      },
      employees,
    };
  }

  private extractCleaner(message: string): string {
    const m = message.match(/assigned to (.+)/i);
    return m ? m[1].trim() : "";
  }

  async getKpi(tenantId: string, outletId: string | undefined, role?: string, range: Range = {}) {
    if (role === "waiter") return this.waiterKpi(tenantId, outletId, range);
    if (role === "kitchen") return this.kitchenKpi(tenantId, outletId, range);
    if (role === "cashier") return this.cashierKpi(tenantId, outletId, range);
    if (role === "cleaner") return this.cleanerKpi(tenantId, range);

    const [waiter, kitchen, cashier, cleaner] = await Promise.all([
      this.waiterKpi(tenantId, outletId, range),
      this.kitchenKpi(tenantId, outletId, range),
      this.cashierKpi(tenantId, outletId, range),
      this.cleanerKpi(tenantId, range),
    ]);
    return { waiter, kitchen, cashier, cleaner };
  }
}
