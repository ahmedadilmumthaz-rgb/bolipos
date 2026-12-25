import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { Insight } from "./ai-insights.service";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Deterministic confidence from an evidence sample size, capped at 95. */
function confidenceOf(n: number): number {
  if (n <= 0) return 0;
  if (n < 10) return Math.min(40, 30 + n);
  if (n < 50) return Math.min(70, 50 + Math.round((n - 10) / 2));
  if (n < 200) return Math.min(85, 70 + Math.round((n - 50) / 10));
  return 95;
}

const SEV_WEIGHT: Record<string, number> = { warning: 25, positive: 15, neutral: 10 };
const IMPACT_WEIGHT: Record<string, number> = { high: 40, medium: 25, low: 10 };

function priorityOf(impact: "low" | "medium" | "high", severity: "positive" | "neutral" | "warning", confidence: number, urgency: number): number {
  return Math.min(100, IMPACT_WEIGHT[impact] + SEV_WEIGHT[severity] + Math.round(confidence / 10) + urgency);
}

interface TierInfo {
  id: string;
  name: string;
  minSpend: number;
  minPoints: number;
  multiplier: number;
}

interface CustomerInfo {
  id: string;
  name: string;
  tierId: string | null;
  loyaltyPoints: number;
  lifetimeSpend: number;
  sales: { total: number; createdAt: Date }[];
}

@Injectable()
export class LoyaltyAdvisorProvider {
  constructor(private prisma: PrismaService) {}

  async generate(tenantId: string, startDate?: string, endDate?: string) {
    const endD = endDate ? new Date(endDate + "T23:59:59.999Z") : new Date();
    const startD = startDate
      ? new Date(startDate + "T00:00:00.000Z")
      : new Date(endD.getTime() - 29 * 86400000);
    const days = Math.max(1, (endD.getTime() - startD.getTime()) / 86400000);

    const [tiers, customers, history] = await Promise.all([
      this.prisma.loyaltyTier.findMany({
        where: { tenantId, isActive: true },
        orderBy: [{ minSpend: "asc" }, { minPoints: "asc" }],
        select: { id: true, name: true, minSpend: true, minPoints: true, multiplier: true },
      }),
      this.prisma.customer.findMany({
        where: { tenantId },
        select: {
          id: true,
          name: true,
          tierId: true,
          loyaltyPoints: true,
          lifetimeSpend: true,
          sales: { where: { status: { notIn: ["refunded", "voided"] } }, select: { total: true, createdAt: true }, orderBy: { createdAt: "desc" } },
        },
      }),
      this.prisma.loyaltyTierHistory.count({ where: { tenantId } }),
    ]);

    const tierMap = new Map(tiers.map((t) => [t.id, t as TierInfo]));
    const insights: Insight[] = [];
    const cat = "loyalty" as const;

    // ── 1. Nearing next tier ────────────────────────────────────────────
    const nearing: { customer: CustomerInfo; current: TierInfo | null; next: TierInfo; gap: number }[] = [];
    for (const c of customers) {
      const current = c.tierId ? tierMap.get(c.tierId) || null : null;
      const next = tiers.find((t) => (current ? t.minSpend > current.minSpend : t.minSpend > 0));
      if (!next) continue;
      const spend = c.lifetimeSpend || 0;
      const gap = next.minSpend - spend;
      if (gap > 0 && gap <= 2000) {
        nearing.push({ customer: c, current, next, gap: round2(gap) });
      }
    }
    nearing.sort((a, b) => a.gap - b.gap);

    if (nearing.length > 0) {
      insights.push({
        id: "loyalty-nearing-tier",
        type: "nearing_tier",
        category: cat,
        severity: "positive",
        title: `${nearing.length} customer${nearing.length > 1 ? "s" : ""} near the next tier`,
        body: `These customers are within MVR 2,000 of their next loyalty tier — a targeted push can convert them.`,
        confidence: confidenceOf(nearing.length * 3),
        impact: nearing.length >= 5 ? "high" : nearing.length >= 2 ? "medium" : "low",
        priority: priorityOf(nearing.length >= 5 ? "high" : nearing.length >= 2 ? "medium" : "low", "positive", confidenceOf(nearing.length * 3), 15),
        recommendation: "Send a targeted promotion (e.g. double points weekend) to close each gap.",
        risk: "Customers who stall just below a threshold often never return without a nudge.",
        basis: `Next tier = the tier with the next highest minSpend; gap = minSpend − lifetime spend, ≤ MVR 2,000`,
        metrics: [
          { label: "Opportunities", value: String(nearing.length) },
          { label: "Closest gap", value: `MVR ${nearing[0].gap.toLocaleString()}` },
        ],
        items: nearing.slice(0, 5).map((n) => ({
          label: n.customer.name,
          value: `MVR ${n.gap.toLocaleString()}`,
          sub: `${n.current?.name || "No tier"} → ${n.next.name} · spend MVR ${(n.customer.lifetimeSpend || 0).toLocaleString()}`,
        })),
      });
    }

    // ── 2. VIP churn risk ───────────────────────────────────────────────
    const vipMin = tiers.length >= 2 ? tiers[tiers.length - 2].minSpend : (tiers[0]?.minSpend ?? 0);
    const churned: { customer: CustomerInfo; tierName: string; lastVisitDays: number; avgInterval: number }[] = [];
    for (const c of customers) {
      const tier = c.tierId ? tierMap.get(c.tierId) : undefined;
      if (!tier || tier.minSpend < vipMin) continue;
      if (c.sales.length === 0) continue;
      const lastDays = (endD.getTime() - c.sales[0].createdAt.getTime()) / 86400000;
      if (lastDays <= 30) continue;
      const recent = c.sales.filter((s) => s.createdAt >= startD).length;
      const avgInterval = recent > 0 ? days / recent : 30;
      if (lastDays >= 2 * avgInterval && lastDays >= 21) {
        churned.push({ customer: c, tierName: tier.name, lastVisitDays: Math.round(lastDays), avgInterval: round2(avgInterval) });
      }
    }
    churned.sort((a, b) => b.lastVisitDays - a.lastVisitDays);

    if (churned.length > 0) {
      insights.push({
        id: "loyalty-vip-churn",
        type: "vip_churn",
        category: cat,
        severity: "warning",
        title: `${churned.length} ${churned.length > 1 ? "VIPs" : "VIP"} at risk of churn`,
        body: `High-tier customers have been inactive well past their usual visit cadence.`,
        confidence: confidenceOf(churned.length * 3),
        impact: churned.length >= 3 ? "high" : "medium",
        priority: priorityOf(churned.length >= 3 ? "high" : "medium", "warning", confidenceOf(churned.length * 3), 25),
        recommendation: "Send a re-engagement offer (discount or bonus points) to the inactive VIPs.",
        risk: "Losing a high-tier customer means losing their spend and the points liability already earned.",
        basis: `VIP = top 2 tiers by minSpend; risk when last visit > 2× their average visit interval and ≥ 21 days ago`,
        action: { label: "View Loyalty", href: "/loyalty" },
        items: churned.slice(0, 5).map((c) => ({
          label: c.customer.name,
          value: `${c.lastVisitDays}d ago`,
          sub: `${c.tierName} · usually every ${c.avgInterval}d`,
        })),
      });
    }

    // ── 3. Upgrade opportunities (annual value) ─────────────────────────
    const periodSales = customers.flatMap((c) => c.sales.filter((s) => s.createdAt >= startD));
    const annualRate = (periodSales.reduce((s, x) => s + x.total, 0) / days) * 365;
    const totalSpendAll = customers.reduce((s, c) => s + (c.lifetimeSpend || 0), 0);

    if (totalSpendAll > 0) {
      const potentialAnnual = round2(nearing.reduce((s, n) => s + (n.customer.lifetimeSpend || 0), 0) * 0.25);
      insights.push({
        id: "loyalty-upgrade-value",
        type: "upgrade_value",
        category: cat,
        severity: "neutral",
        title: `Upgrade pipeline worth ~MVR ${potentialAnnual.toLocaleString()} a year`,
        body: `${nearing.length} customers are within MVR 2,000 of the next tier. Their combined lifetime spend represents real recurring revenue to defend.`,
        confidence: confidenceOf(customers.length),
        impact: "low",
        priority: priorityOf("low", "neutral", confidenceOf(customers.length), 5),
        basis: `Pipeline value = 25% of flagged customers' lifetime spend; spend rate = MVR ${round2(annualRate).toLocaleString()}/yr`,
        metrics: [
          { label: "Members", value: String(customers.length) },
          { label: "Lifetime spend", value: `MVR ${Math.round(totalSpendAll).toLocaleString()}` },
          { label: "Spend rate", value: `MVR ${Math.round(annualRate).toLocaleString()}/yr` },
          { label: "Tier changes", value: String(history) },
        ],
      });
    }

    insights.sort((a, b) => (b.priority || 0) - (a.priority || 0));

    return {
      generatedAt: new Date().toISOString(),
      range: {
        startDate: startD.toISOString().slice(0, 10),
        endDate: endD.toISOString().slice(0, 10),
        days: Math.round(days),
      },
      tiers: tiers.map((t) => t.name),
      insights,
    };
  }
}