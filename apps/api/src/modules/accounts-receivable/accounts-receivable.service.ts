import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import type { Insight } from "../ai-insights/ai-insights.service";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function confidenceOf(n: number): number {
  if (n <= 0) return 0;
  if (n < 10) return Math.min(40, 30 + n);
  if (n < 50) return Math.min(70, 50 + Math.round((n - 10) / 2));
  if (n < 200) return Math.min(85, 70 + Math.round((n - 50) / 10));
  return 95;
}

function priorityOf(impact: "low" | "medium" | "high", severity: "positive" | "neutral" | "warning", confidence: number, extra: number): number {
  const IMPACT = { high: 40, medium: 25, low: 10 } as const;
  const SEV = { warning: 25, positive: 15, neutral: 10 } as const;
  return Math.min(100, IMPACT[impact] + SEV[severity] + Math.round(confidence / 10) + extra);
}

interface Aging {
  current: number;
  d31: number;
  d61: number;
  d90: number;
  overdue: number;
  total: number;
}

function daysSince(date: Date, now: number): number {
  return Math.max(0, Math.floor((now - date.getTime()) / 86400000));
}

function emptyAging(): Aging {
  return { current: 0, d31: 0, d61: 0, d90: 0, overdue: 0, total: 0 };
}

function bucketOf(age: number, amount: number, a: Aging): Aging {
  a.total += amount;
  if (age <= 30) a.current += amount;
  else if (age <= 60) a.d31 += amount;
  else if (age <= 90) a.d61 += amount;
  else a.d90 += amount;
  if (age > 30) a.overdue += amount;
  return a;
}

@Injectable()
export class AccountsReceivableService {
  constructor(private prisma: PrismaService) {}

  async overview(tenantId: string) {
    const now = Date.now();

    const [customers, creditSales, payments] = await Promise.all([
      this.prisma.customer.findMany({
        where: { tenantId },
        select: { id: true, name: true, phone: true, creditLimit: true, outstandingBalance: true },
        orderBy: { name: "asc" },
      }),
      this.prisma.sale.findMany({
        where: { tenantId, paymentMethod: "credit", status: { in: ["completed", "partially_refunded"] } },
        select: { customerId: true, total: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.customerPayment.findMany({
        where: { tenantId },
        select: { customerId: true, amount: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    // Group sales & payments per customer
    const salesByCustomer = new Map<string, { total: number; createdAt: Date }[]>();
    const paysByCustomer = new Map<string, { amount: number; createdAt: Date }[]>();
    for (const s of creditSales) {
      if (!s.customerId) continue;
      if (!salesByCustomer.has(s.customerId)) salesByCustomer.set(s.customerId, []);
      salesByCustomer.get(s.customerId)!.push({ total: s.total, createdAt: s.createdAt });
    }
    for (const p of payments) {
      if (!paysByCustomer.has(p.customerId)) paysByCustomer.set(p.customerId, []);
      paysByCustomer.get(p.customerId)!.push({ amount: p.amount, createdAt: p.createdAt });
    }

    // FIFO aging per customer
    const customerRows = customers.map((c) => {
      const aging = this.computeAging(salesByCustomer.get(c.id) || [], paysByCustomer.get(c.id) || [], now);
      const available = c.creditLimit - aging.total;
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        creditLimit: round2(c.creditLimit),
        outstanding: round2(aging.total),
        recordedBalance: round2(c.outstandingBalance),
        available: round2(available),
        overLimit: available < 0,
        utilizationPct: c.creditLimit > 0 ? Math.min(100, Math.round((aging.total / c.creditLimit) * 100)) : (aging.total > 0 ? 100 : 0),
        current: round2(aging.current),
        d31: round2(aging.d31),
        d61: round2(aging.d61),
        d90: round2(aging.d90),
        overdue: round2(aging.overdue),
      };
    });

    // Totals
    const total = emptyAging();
    for (const r of customerRows) {
      total.current += r.current;
      total.d31 += r.d31;
      total.d61 += r.d61;
      total.d90 += r.d90;
      total.overdue += r.overdue;
      total.total += r.outstanding;
    }

    const withBalance = customerRows.filter((r) => r.outstanding > 0);
    const overdueCustomers = customerRows.filter((r) => r.overdue > 0);
    const riskCustomers = customerRows.filter((r) => r.overLimit || r.d90 > 0);
    const topDebtors = [...withBalance].sort((a, b) => b.outstanding - a.outstanding).slice(0, 10);

    const insights = this.buildInsights(customerRows, withBalance, overdueCustomers, riskCustomers, total, now);

    return {
      generatedAt: new Date().toISOString(),
      summary: {
        totalAR: round2(total.total),
        current: round2(total.current),
        d31: round2(total.d31),
        d61: round2(total.d61),
        d90: round2(total.d90),
        overdue: round2(total.overdue),
        overduePct: total.total > 0 ? Math.round((total.overdue / total.total) * 100) : 0,
        customersWithBalance: withBalance.length,
        overdueCustomers: overdueCustomers.length,
        overLimitCustomers: customerRows.filter((r) => r.overLimit).length,
      },
      aging: {
        current: round2(total.current),
        d31: round2(total.d31),
        d61: round2(total.d61),
        d90: round2(total.d90),
      },
      customers: customerRows,
      topDebtors,
      overdueCustomers,
      riskCustomers,
      insights,
    };
  }

  async customerDetail(tenantId: string, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
      select: { id: true, name: true, phone: true, email: true, creditLimit: true, outstandingBalance: true, notes: true },
    });
    if (!customer) throw new NotFoundException("Customer not found");

    const [sales, payments] = await Promise.all([
      this.prisma.sale.findMany({
        where: { tenantId, customerId: id, paymentMethod: "credit", status: { in: ["completed", "partially_refunded"] } },
        select: { id: true, total: true, status: true, createdAt: true, note: true },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.customerPayment.findMany({
        where: { tenantId, customerId: id },
        select: { id: true, amount: true, paymentMethod: true, note: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const aging = this.computeAging(
      sales.map((s) => ({ total: s.total, createdAt: s.createdAt })),
      payments.map((p) => ({ amount: p.amount, createdAt: p.createdAt })),
      Date.now(),
    );

    return {
      customer,
      aging: {
        current: round2(aging.current),
        d31: round2(aging.d31),
        d61: round2(aging.d61),
        d90: round2(aging.d90),
        overdue: round2(aging.overdue),
        total: round2(aging.total),
      },
      available: round2(customer.creditLimit - aging.total),
      sales,
      payments,
    };
  }

  /** FIFO aging: oldest payments settle oldest sales; leftover is bucketed by age. */
  private computeAging(sales: { total: number; createdAt: Date }[], payments: { amount: number; createdAt: Date }[], now: number): Aging {
    const aging = emptyAging();
    const payQueue = payments.map((p) => ({ ...p }));

    for (const sale of sales) {
      let remaining = sale.total;
      while (remaining > 0 && payQueue.length > 0) {
        const pay = payQueue[0];
        if (pay.amount <= remaining) {
          remaining -= pay.amount;
          payQueue.shift();
        } else {
          pay.amount -= remaining;
          remaining = 0;
        }
      }
      if (remaining > 0) {
        bucketOf(daysSince(sale.createdAt, now), remaining, aging);
      }
    }
    return aging;
  }

  private buildInsights(
    customers: { name: string; outstanding: number; creditLimit: number; overLimit: boolean; current: number; d31: number; d61: number; d90: number; overdue: number }[],
    withBalance: typeof customers,
    overdueCustomers: typeof customers,
    riskCustomers: typeof customers,
    total: Aging,
    now: number,
  ): Insight[] {
    const insights: Insight[] = [];
    const cat = "finance" as const;

    // 1. Overall AR snapshot
    if (total.total > 0) {
      const overduePct = total.total > 0 ? Math.round((total.overdue / total.total) * 100) : 0;
      insights.push({
        id: "ar-snapshot",
        type: "credit",
        category: cat,
        severity: overduePct >= 30 ? "warning" : "neutral",
        title: `${this.money(total.total)} outstanding across ${withBalance.length} customer${withBalance.length !== 1 ? "s" : ""}`,
        body: `${this.money(total.overdue)} (${overduePct}%) is overdue beyond 30 days.`,
        confidence: confidenceOf(withBalance.length * 3),
        impact: total.total > 50000 ? "high" : total.total > 20000 ? "medium" : "low",
        priority: priorityOf(total.total > 50000 ? "high" : "medium", overduePct >= 30 ? "warning" : "neutral", confidenceOf(withBalance.length), overduePct >= 30 ? 20 : 5),
        recommendation: overduePct >= 30 ? "Prioritise collections on the 31+ day buckets to protect cash flow." : "Monitor the 31-60 bucket to catch slippage early.",
        basis: `Aged receivables derived from credit sales (FIFO against payments)`,
        action: { label: "View AR", href: "/accounts-receivable" },
        metrics: [
          { label: "Current (0-30d)", value: this.money(total.current) },
          { label: "31-60d", value: this.money(total.d31) },
          { label: "61-90d", value: this.money(total.d61) },
          { label: "90+ days", value: this.money(total.d90) },
        ],
      });
    }

    // 2. 90+ bucket at risk
    if (total.d90 > 0) {
      const share = total.total > 0 ? total.d90 / total.total : 0;
      insights.push({
        id: "ar-90plus-risk",
        type: "credit",
        category: cat,
        severity: "warning",
        title: `${this.money(total.d90)} in the 90+ days bucket`,
        body: `This is ${Math.round(share * 100)}% of receivables and carries the highest collection risk.`,
        confidence: confidenceOf(riskCustomers.length * 2),
        impact: share >= 0.3 ? "high" : share >= 0.15 ? "medium" : "low",
        priority: priorityOf(share >= 0.3 ? "high" : "medium", "warning", confidenceOf(riskCustomers.length), 20),
        recommendation: "Review 90+ debtors and consider escalation or a write-off policy.",
        risk: "Long-overdue balances rarely recover in full.",
        basis: `90+ bucket as a share of total outstanding`,
        items: riskCustomers.filter((r) => r.d90 > 0).slice(0, 5).map((r) => ({
          label: r.name,
          value: this.money(r.d90),
          sub: "90+ days",
        })),
      });
    }

    // 3. Concentration risk
    if (withBalance.length >= 2 && total.total > 0) {
      const sorted = [...withBalance].sort((a, b) => b.outstanding - a.outstanding);
      const top3 = sorted.slice(0, 3);
      const top3Sum = top3.reduce((s, r) => s + r.outstanding, 0);
      const share = top3Sum / total.total;
      if (share >= 0.5 && withBalance.length >= 3) {
        insights.push({
          id: "ar-concentration",
          type: "credit",
          category: cat,
          severity: "warning",
          title: `${top3.length} customers hold ${Math.round(share * 100)}% of receivables`,
          body: `${top3.map((r) => r.name).join(", ")} account for ${this.money(top3Sum)} of the ${this.money(total.total)} outstanding.`,
          confidence: confidenceOf(withBalance.length * 3),
          impact: share >= 0.7 ? "high" : "medium",
          priority: priorityOf(share >= 0.7 ? "high" : "medium", "warning", confidenceOf(withBalance.length), 15),
          recommendation: "Spread credit exposure and tighten terms for the largest debtors.",
          risk: "A default by one large debtor materially hits cash flow.",
          basis: `Top-3 debtor share of total receivables`,
          items: top3.map((r) => ({ label: r.name, value: this.money(r.outstanding), sub: `${r.creditLimit > 0 ? Math.round((r.outstanding / r.creditLimit) * 100) : 100}% of limit` })),
        });
      }
    }

    // 4. Over-limit customers
    const overLimit = customers.filter((r) => r.overLimit);
    if (overLimit.length > 0) {
      const worst = overLimit.sort((a, b) => (b.outstanding - b.creditLimit) - (a.outstanding - a.creditLimit))[0];
      insights.push({
        id: "ar-over-limit",
        type: "credit",
        category: cat,
        severity: "warning",
        title: `${overLimit.length} customer${overLimit.length !== 1 ? "s" : ""} exceeded credit limit`,
        body: `${worst.name} is ${this.money(worst.outstanding - worst.creditLimit)} over a ${this.money(worst.creditLimit)} limit.`,
        confidence: confidenceOf(overLimit.length * 5),
        impact: "high",
        priority: priorityOf("high", "warning", confidenceOf(overLimit.length), 25),
        recommendation: "Block new credit sales for over-limit customers until balances are reduced.",
        risk: "Selling on credit beyond the agreed limit increases default risk.",
        basis: `outstanding vs. assigned credit limit`,
        action: { label: "View Customers", href: "/customers" },
        items: overLimit.slice(0, 5).map((r) => ({
          label: r.name,
          value: this.money(r.outstanding - r.creditLimit),
          sub: `limit ${this.money(r.creditLimit)}`,
        })),
      });
    }

    // 5. Overdue accounts
    if (overdueCustomers.length > 0) {
      const worst = [...overdueCustomers].sort((a, b) => b.overdue - a.overdue)[0];
      insights.push({
        id: "ar-overdue",
        type: "credit",
        category: cat,
        severity: "warning",
        title: `${overdueCustomers.length} customer${overdueCustomers.length !== 1 ? "s" : ""} past due`,
        body: `${worst.name} leads with ${this.money(worst.overdue)} overdue beyond 30 days.`,
        confidence: confidenceOf(overdueCustomers.length * 3),
        impact: overdueCustomers.length >= 3 ? "high" : "medium",
        priority: priorityOf(overdueCustomers.length >= 3 ? "high" : "medium", "warning", confidenceOf(overdueCustomers.length), 15),
        recommendation: "Start with the largest overdue account and agree a payment schedule.",
        basis: `Accounts with any balance aged >30 days`,
        items: overdueCustomers.slice(0, 5).map((r) => ({ label: r.name, value: this.money(r.overdue), sub: `90+: ${this.money(r.d90)}` })),
      });
    }

    insights.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    return insights;
  }

  private money(n: number): string {
    const v = Math.round(n);
    return `MVR ${v.toLocaleString("en-US")}`;
  }
}
