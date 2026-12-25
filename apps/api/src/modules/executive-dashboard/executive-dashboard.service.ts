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

function dayStart(offsetDays = 0): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - offsetDays);
  return d;
}

@Injectable()
export class ExecutiveDashboardService {
  constructor(
    private prisma: PrismaService,
    private arService: AccountsReceivableService,
    private replenishmentService: ReplenishmentService,
    private deliveryService: DeliveryService,
  ) {}

  async getExecutive(tenantId: string) {
    const now = new Date();
    const todayStart = dayStart(0);
    const yesterdayStart = dayStart(1);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const [completed, saleItems, payments, openPOs, ar, plan, delivery] = await Promise.all([
      this.prisma.sale.findMany({
        where: { tenantId, status: "completed", createdAt: { gte: lastMonthStart } },
        select: { id: true, total: true, createdAt: true, outletId: true, paymentMethod: true, amountTendered: true },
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
    ]);

    const revenueToday = completed.filter((s) => s.createdAt >= todayStart).reduce((a, s) => a + s.total, 0);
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
      const start = dayStart(d);
      const end = dayStart(d - 1);
      const rev = completed.filter((s) => s.createdAt >= start && s.createdAt < end).reduce((a, s) => a + s.total, 0);
      revenueTrend.push({ date: start.toISOString().slice(0, 10), revenue: round2(rev) });
    }

    const outletMap = new Map<string, number>();
    for (const s of completed) {
      if (s.createdAt < monthStart) continue;
      const k = s.outletId || "base";
      outletMap.set(k, (outletMap.get(k) || 0) + s.total);
    }
    const outlets = await this.prisma.outlet.findMany({ where: { tenantId }, select: { id: true, name: true } });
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

    return {
      generatedAt: now.toISOString(),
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
