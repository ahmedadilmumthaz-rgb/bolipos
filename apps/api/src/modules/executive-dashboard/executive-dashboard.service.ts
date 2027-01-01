import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { AccountsReceivableService } from "../accounts-receivable/accounts-receivable.service";
import { ReplenishmentService } from "../replenishment/replenishment.service";
import { DeliveryService } from "../delivery/delivery.service";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function pctChange(cur: number, prev: number): number | null {
  if (prev === 0) return null;
  return Math.round(((cur - prev) / prev) * 100);
}

function startOfDay(date: Date, offsetDays = 0): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return d;
}

function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function weekdayName(d: Date): string {
  return d.toLocaleDateString("en-US", { weekday: "long" });
}

@Injectable()
export class ExecutiveDashboardService {
  constructor(
    private prisma: PrismaService,
    private arService: AccountsReceivableService,
    private replenishmentService: ReplenishmentService,
    private deliveryService: DeliveryService,
  ) {}

  async getExecutive(tenantId: string, userId?: string, outletId?: string) {
    const now = new Date();
    const todayStart = startOfDay(now);
    const tomorrowStart = startOfDay(now, 1);
    const yesterdayStart = startOfDay(now, -1);
    const lastWeekStart = startOfDay(now, -7);
    const lastWeekEnd = startOfDay(now, -6);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const fetchFrom = new Date(Math.min(lastMonthStart.getTime(), startOfDay(now, -29).getTime()));

    const [completed, saleItems, payments, openPOs, ar, plan, delivery, tenantSettings, outletSettings, tenant, user, outlets, productCount, customerCount, userCount] = await Promise.all([
      this.prisma.sale.findMany({
        where: { tenantId, status: "completed", createdAt: { gte: fetchFrom } },
        select: { id: true, total: true, tax: true, createdAt: true, outletId: true, paymentMethod: true, amountTendered: true },
      }),
      this.prisma.saleItem.findMany({
        where: { sale: { tenantId, status: "completed", createdAt: { gte: monthStart } } },
        select: { quantity: true, totalPrice: true, product: { select: { costPrice: true, category: { select: { name: true } }, name: true } } },
      }),
      this.prisma.customerPayment.findMany({
        where: { tenantId, createdAt: { gte: monthStart } },
        select: { amount: true },
      }),
      this.prisma.purchaseOrder.findMany({
        where: { tenantId, status: { in: ["approved", "sent", "partial", "acknowledged", "accepted"] } },
        select: { total: true },
      }),
      this.arService.overview(tenantId),
      this.replenishmentService.getPlan(tenantId, null),
      this.deliveryService.dashboard(tenantId),
      this.prisma.tenantSettings.findUnique({ where: { tenantId } }),
      outletId ? this.prisma.outletSettings.findFirst({ where: { outletId, tenantId } }) : Promise.resolve(null),
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, businessType: true, slug: true } }),
      userId ? this.prisma.user.findUnique({ where: { id: userId }, select: { name: true } }) : Promise.resolve(null),
      this.prisma.outlet.findMany({ where: { tenantId }, select: { id: true, name: true } }),
      this.prisma.product.count({ where: { tenantId } }),
      this.prisma.customer.count({ where: { tenantId } }),
      this.prisma.user.count({ where: { tenantId } }),
    ]);

    const revenueToday = completed.filter((s) => s.createdAt >= todayStart && s.createdAt < tomorrowStart).reduce((a, s) => a + s.total, 0);
    const revenueYesterday = completed.filter((s) => s.createdAt >= yesterdayStart && s.createdAt < todayStart).reduce((a, s) => a + s.total, 0);
    const revenueThisMonth = completed.filter((s) => s.createdAt >= monthStart).reduce((a, s) => a + s.total, 0);
    const revenueLastMonth = completed.filter((s) => s.createdAt >= lastMonthStart && s.createdAt < monthStart).reduce((a, s) => a + s.total, 0);

    const costThisMonth = saleItems.reduce((a, si) => a + si.quantity * (si.product?.costPrice || 0), 0);
    const grossProfit = revenueThisMonth - costThisMonth;
    const margin = revenueThisMonth > 0 ? Math.round((grossProfit / revenueThisMonth) * 100) : 0;

    const cash = completed.filter((s) => s.createdAt >= monthStart && s.paymentMethod === "cash").reduce((a, s) => a + (s.amountTendered || s.total), 0);
    const bank = payments.reduce((a, p) => a + p.amount, 0);

    // Charts
    const revenueTrend: { date: string; revenue: number }[] = [];
    for (let d = 13; d >= 0; d--) {
      const start = startOfDay(now, -d);
      const end = startOfDay(now, -d + 1);
      const rev = completed.filter((s) => s.createdAt >= start && s.createdAt < end).reduce((a, s) => a + s.total, 0);
      revenueTrend.push({ date: localDateKey(start), revenue: round2(rev) });
    }

    // ── Daily net sales (last 30 days) and today's live comparison ──────────
    const daily: { date: string; revenue: number; net: number; count: number; isToday: boolean }[] = [];
    let netSalesTotal = 0;
    for (let d = 29; d >= 0; d--) {
      const start = startOfDay(now, -d);
      const end = startOfDay(now, -d + 1);
      const rows = completed.filter((s) => s.createdAt >= start && s.createdAt < end);
      const revenue = rows.reduce((a, s) => a + s.total, 0);
      const tax = rows.reduce((a, s) => a + (s.tax || 0), 0);
      const net = Math.max(0, revenue - tax);
      netSalesTotal += net;
      daily.push({
        date: localDateKey(start),
        revenue: round2(revenue),
        net: round2(net),
        count: rows.length,
        isToday: d === 0,
      });
    }

    const todayRows = completed.filter((s) => s.createdAt >= todayStart && s.createdAt < tomorrowStart);
    const yesterdayRows = completed.filter((s) => s.createdAt >= yesterdayStart && s.createdAt < todayStart);
    const lastWeekRows = completed.filter((s) => s.createdAt >= lastWeekStart && s.createdAt < lastWeekEnd);

    const todayTotal = todayRows.reduce((a, s) => a + s.total, 0);
    const todayNet = todayRows.reduce((a, s) => a + Math.max(0, s.total - (s.tax || 0)), 0);
    const todayCredit = todayRows.filter((s) => s.paymentMethod === "credit").reduce((a, s) => a + s.total, 0);
    const yesterdayTotal = yesterdayRows.reduce((a, s) => a + s.total, 0);
    const lastWeekTotal = lastWeekRows.reduce((a, s) => a + s.total, 0);

    const cumulativeHours = (rows: typeof completed) => {
      const buckets = Array.from({ length: 24 }, () => 0);
      for (const s of rows) {
        const h = s.createdAt.getHours();
        if (h >= 0 && h < 24) buckets[h] += s.total;
      }
      let running = 0;
      return buckets.map((v) => {
        running += v;
        return round2(running);
      });
    };
    const todayCum = cumulativeHours(todayRows);
    const yesterdayCum = cumulativeHours(yesterdayRows);
    const lastWeekCum = cumulativeHours(lastWeekRows);
    const currentHour = now.getHours();
    const hourly = Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      today: h <= currentHour ? todayCum[h] : null,
      yesterday: yesterdayCum[h],
      lastWeek: lastWeekCum[h],
    }));

    const outletMap = new Map<string, number>();
    for (const s of completed) {
      if (s.createdAt < monthStart) continue;
      const k = s.outletId || "base";
      outletMap.set(k, (outletMap.get(k) || 0) + s.total);
    }
    const outletName = new Map(outlets.map((o) => [o.id, o.name]));
    const salesByOutlet = [...outletMap.entries()].map(([id, total]) => ({ outlet: outletName.get(id) || "Base", total: round2(total) })).sort((a, b) => b.total - a.total);

    const catMap = new Map<string, number>();
    for (const si of saleItems) {
      const c = si.product?.category?.name || "Uncategorized";
      catMap.set(c, (catMap.get(c) || 0) + si.totalPrice);
    }
    const revenueByCategory = [...catMap.entries()].map(([category, total]) => ({ category, total: round2(total) })).sort((a, b) => b.total - a.total).slice(0, 8);

    // Leaders
    const topProducts = await this.topProducts(tenantId, monthStart);
    const topCustomers = await this.topCustomers(tenantId, monthStart);
    const topSuppliers = await this.topSuppliers(tenantId);

    const openPOValue = openPOs.reduce((a, p) => a + p.total, 0);
    const delayedCount = delivery.insights.find((i) => i.id === "delivery-delayed")?.items?.length || 0;
    const successValues = delivery.drivers.filter((d) => d.successPct != null).map((d) => d.successPct as number);
    const deliverySuccess = successValues.length > 0 ? Math.round(successValues.reduce((a, b) => a + b, 0) / successValues.length) : null;

    const kpis = {
      revenueToday: round2(revenueToday),
      revenueTodayDelta: pctChange(revenueToday, revenueYesterday),
      revenueThisMonth: round2(revenueThisMonth),
      revenueMonthDelta: pctChange(revenueThisMonth, revenueLastMonth),
      grossProfit: round2(grossProfit),
      margin,
      cashPosition: { cash: round2(cash), bank: round2(bank) },
    };

    const risks = {
      accountsReceivable: {
        outstanding: ar.summary.totalAR,
        overdue90: ar.summary.d90,
        overLimit: ar.summary.overLimitCustomers,
      },
      inventory: {
        critical: plan.summary.critical,
        atRisk: plan.summary.atRisk7d,
        transferOpportunities: plan.summary.transferOpportunities,
      },
      purchasing: {
        openPOs: openPOs.length,
        openPOValue: round2(openPOValue),
      },
      delivery: {
        successRate: deliverySuccess,
        delayed: delayedCount,
        failed: delivery.summary.failed,
      },
    };

    const summary = this.buildSummary(kpis, risks);

    const settings = (outletId ? { ...(tenantSettings || {}), ...(outletSettings || {}) } : tenantSettings) as typeof tenantSettings;
    const hasBusiness = !!(settings?.businessName?.trim() || settings?.businessAddress?.trim() || settings?.businessPhone?.trim());
    const hasTax = Number(settings?.gstRate || 0) > 0 || !!(settings?.gstRegNo || "").trim();
    const hasPayments = !!(settings?.enabledPaymentMethods && settings.enabledPaymentMethods !== "[]") || !!settings?.defaultPaymentMethod;
    const setupSteps = [
      { key: "business", label: "Add your business details", description: "Name, logo, currency and timezone for your receipts", done: hasBusiness, href: "/settings" },
      { key: "products", label: "Add your first product", description: "Build your catalogue with prices and stock", done: productCount > 0, href: "/products" },
      { key: "tax", label: "Set up taxes", description: "Configure GST / tax rates for your sales", done: hasTax, href: "/settings" },
      { key: "payments", label: "Choose payment methods", description: "Enable cash, card, bank transfer and more", done: hasPayments, href: "/settings" },
      { key: "customers", label: "Add your first customer", description: "Track credit, loyalty and purchase history", done: customerCount > 0, href: "/customers" },
      { key: "team", label: "Invite your team", description: "Add cashiers, managers and outlet staff", done: userCount > 1, href: "/users" },
      {
        key: "online",
        label: "Take your store online",
        description: "Open your free online ordering page and share it with customers",
        done: productCount > 0 && !!tenant?.slug,
        href: tenant?.slug ? `/order/${tenant.slug}` : "/settings",
      },
    ];
    const activeOutlet = outletId ? outlets.find((o) => o.id === outletId) : undefined;

    return {
      generatedAt: now.toISOString(),
      context: {
        userName: user?.name || "",
        tenantName: tenant?.name || "",
        outletName: activeOutlet?.name || "",
        businessMode: settings?.businessMode || tenant?.businessType || "retail",
        currency: settings?.currency || "MVR",
      },
      setup: {
        steps: setupSteps,
        completed: setupSteps.filter((s) => s.done).length,
        total: setupSteps.length,
        skipped: 0,
      },
      sales: {
        netSales: {
          total: round2(netSalesTotal),
          today: round2(todayNet),
          daily,
        },
        today: {
          date: localDateKey(now),
          total: round2(todayTotal),
          net: round2(todayNet),
          bills: todayRows.length,
          credit: round2(todayCredit),
          deltaVsYesterday: pctChange(todayTotal, yesterdayCum[currentHour]),
          deltaVsLastWeek: pctChange(todayTotal, lastWeekCum[currentHour]),
          yesterdayTotal: round2(yesterdayTotal),
          lastWeekTotal: round2(lastWeekTotal),
          yesterdayLabel: weekdayName(yesterdayStart),
          lastWeekLabel: weekdayName(lastWeekStart),
          currentHour,
          hourly,
        },
      },
      kpis,
      risks,
      charts: { revenueTrend, salesByOutlet, revenueByCategory },
      leaders: { topProducts, topCustomers, topSuppliers },
      executiveSummary: summary,
    };
  }

  private async topProducts(tenantId: string, monthStart: Date) {
    const items = await this.prisma.saleItem.findMany({
      where: { sale: { tenantId, status: "completed", createdAt: { gte: monthStart } } },
      select: { productName: true, quantity: true, totalPrice: true },
    });
    const map = new Map<string, { qty: number; revenue: number }>();
    for (const i of items) {
      const e = map.get(i.productName) || { qty: 0, revenue: 0 };
      e.qty += i.quantity;
      e.revenue += i.totalPrice;
      map.set(i.productName, e);
    }
    return [...map.entries()].map(([name, e]) => ({ name, quantity: e.qty, revenue: round2(e.revenue) })).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }

  private async topCustomers(tenantId: string, monthStart: Date) {
    const sales = await this.prisma.sale.findMany({
      where: { tenantId, status: "completed", createdAt: { gte: monthStart }, customerId: { not: null } },
      select: { total: true, customer: { select: { name: true } } },
    });
    const map = new Map<string, number>();
    for (const s of sales) {
      const n = s.customer?.name || "Walk-in";
      map.set(n, (map.get(n) || 0) + s.total);
    }
    return [...map.entries()].map(([name, total]) => ({ name, total: round2(total) })).sort((a, b) => b.total - a.total).slice(0, 5);
  }

  private async topSuppliers(tenantId: string) {
    const pos = await this.prisma.purchaseOrder.findMany({
      where: { tenantId },
      select: { total: true, supplier: { select: { name: true } } },
    });
    const map = new Map<string, number>();
    for (const p of pos) {
      const n = p.supplier?.name || "Unknown";
      map.set(n, (map.get(n) || 0) + p.total);
    }
    return [...map.entries()].map(([name, total]) => ({ name, total: round2(total) })).sort((a, b) => b.total - a.total).slice(0, 5);
  }

  private buildSummary(kpis: any, risks: any): string[] {
    const s: string[] = [];
    if (kpis.revenueMonthDelta != null) {
      s.push(`Revenue is ${kpis.revenueMonthDelta >= 0 ? "up" : "down"} ${Math.abs(kpis.revenueMonthDelta)}% this month vs last month.`);
    } else {
      s.push("Revenue this month is being tracked.");
    }
    if (risks.accountsReceivable.overLimit > 0) {
      s.push(`${risks.accountsReceivable.overLimit} customer(s) exceed their credit limit.`);
    }
    if (risks.accountsReceivable.overdue90 > 0) {
      s.push(`${Math.round(risks.accountsReceivable.overdue90)} in receivables is aged beyond 90 days.`);
    }
    if (risks.inventory.atRisk > 0) {
      s.push(`${risks.inventory.atRisk} product(s) may stock out within 7 days.`);
    }
    if (risks.inventory.transferOpportunities > 0) {
      s.push(`${risks.inventory.transferOpportunities} cross-outlet transfer(s) could cover stock gaps.`);
    }
    if (risks.purchasing.openPOs > 0) {
      s.push(`${risks.purchasing.openPOs} purchase order(s) are awaiting delivery.`);
    }
    if (risks.delivery.delayed > 0) {
      s.push(`${risks.delivery.delayed} delivery(ies) are currently delayed.`);
    }
    if (s.length === 1) s.push("All systems look healthy.");
    return s;
  }
}
