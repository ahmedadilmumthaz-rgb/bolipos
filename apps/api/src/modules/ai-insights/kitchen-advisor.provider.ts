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

function impactOfMagnitude(share: number, thresholdHigh: number, thresholdMed: number): "low" | "medium" | "high" {
  if (share > thresholdHigh) return "high";
  if (share > thresholdMed) return "medium";
  return "low";
}

function parseItems(json: string): { name?: string; qty?: number }[] {
  try {
    const arr = JSON.parse(json);
    if (Array.isArray(arr)) return arr;
  } catch { /* ignore */ }
  return [];
}

interface OrderLite {
  id: string;
  status: string;
  stationId: string | null;
  items: string;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  estimatedPrepMinutes: number | null;
  station: { id: string; name: string; color: string | null; sortOrder: number } | null;
}

@Injectable()
export class KitchenAdvisorProvider {
  constructor(private prisma: PrismaService) {}

  async generate(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const endD = endDate ? new Date(endDate + "T23:59:59.999Z") : new Date();
    const startD = startDate ? new Date(startDate + "T00:00:00.000Z") : new Date(endD.getTime() - 30 * 86400000);
    const days = Math.max(1, Math.round((endD.getTime() - startD.getTime()) / 86400000));

    const where: any = { tenantId, createdAt: { gte: startD, lte: endD } };
    if (outletId) where.outletId = outletId;

    const orders = await this.prisma.kitchenOrder.findMany({
      where,
      include: { station: true },
      orderBy: { createdAt: "asc" },
    });

    const insights: Insight[] = [];
    const cat = "operations" as const;

    // ── Per-station aggregates ────────────────────────────
    const byStation = new Map<string, { name: string; total: number; served: number; prepTotal: number; delayed: number; load: number }>();
    for (const o of orders) {
      const id = o.stationId || "unassigned";
      const s = byStation.get(id) || {
        name: o.station?.name || "Unassigned",
        total: 0, served: 0, prepTotal: 0, delayed: 0, load: 0,
      };
      s.total += 1;
      if (o.status === "new" || o.status === "preparing") s.load += 1;
      if (o.status === "served") {
        s.served += 1;
        const prep = o.startedAt && o.completedAt
          ? (o.completedAt.getTime() - o.startedAt.getTime()) / 60000
          : (o.completedAt ? (o.completedAt.getTime() - o.createdAt.getTime()) / 60000 : 0);
        s.prepTotal += prep;
        const expected = o.estimatedPrepMinutes ?? 30;
        if (prep > expected) s.delayed += 1;
      }
      byStation.set(id, s);
    }

    const stationRows = [...byStation.entries()].map(([id, s]) => ({
      id,
      name: s.name,
      total: s.total,
      served: s.served,
      avgPrepMin: round2(s.served ? s.prepTotal / s.served : 0),
      delayed: s.delayed,
      delayRate: round2(s.served ? (s.delayed / s.served) * 100 : 0),
      load: s.load,
    })).filter((s) => s.total > 0);

    // ── 1. Station bottleneck detection ───────────────────
    const bottlenecks = stationRows.filter((s) => s.served >= 5 && s.delayRate >= 40);
    bottlenecks.sort((a, b) => b.delayRate - a.delayRate);
    if (bottlenecks.length > 0) {
      const worst = bottlenecks[0];
      const conf = confidenceOf(worst.served);
      insights.push({
        id: "kitchen-station-bottleneck",
        type: "station_bottleneck",
        category: cat,
        severity: "warning",
        title: `${worst.name} is a prep bottleneck`,
        body: `${worst.name} delayed ${worst.delayed} of ${worst.served} served orders (${worst.delayRate}% delay rate) with ${worst.load} order${worst.load === 1 ? "" : "s"} still in the queue.`,
        confidence: conf,
        impact: impactOfMagnitude(worst.delayRate / 100, 0.6, 0.4),
        priority: priorityOf(impactOfMagnitude(worst.delayRate / 100, 0.6, 0.4), "warning", conf, 20),
        recommendation: "Redistribute tickets to another station during peak hours or add a cook to this station.",
        risk: "A single station bottleneck stalls the whole kitchen and lengthens table turnaround.",
        basis: "Delay rate of at least 40% on at least 5 served orders per station",
        action: { label: "View Kitchen", href: "/kitchen" },
        metrics: [
          { label: "Delay rate", value: `${worst.delayRate}%` },
          { label: "Delayed", value: String(worst.delayed) },
          { label: "In queue", value: String(worst.load) },
        ],
        items: bottlenecks.slice(0, 5).map((b) => ({
          label: b.name,
          value: `${b.delayRate}%`,
          sub: `${b.delayed}/${b.served} delayed · ${b.load} queued`,
        })),
      });
    }

    // ── 2. Rush hour prediction ───────────────────────────
    const byHour = new Map<number, number>();
    for (const o of orders) {
      const h = o.createdAt.getUTCHours();
      byHour.set(h, (byHour.get(h) || 0) + 1);
    }
    const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, count: byHour.get(h) || 0 }));
    const mean = hours.reduce((s, e) => s + e.count, 0) / 24;
    const peaks = hours
      .map((e) => ({ ...e, avg: round2(e.count / days) }))
      .filter((e) => e.count > 0 && e.count >= mean * 1.3)
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
    if (peaks.length > 0) {
      const conf = confidenceOf(orders.length);
      const peakLabel = peaks.map((p) => `${String(p.hour).padStart(2, "0")}:00`).join(", ");
      insights.push({
        id: "kitchen-rush-hours",
        type: "rush_hour_prediction",
        category: cat,
        severity: "neutral",
        title: `Expected rush around ${peakLabel}`,
        body: `Order volume peaks in the ${peaks[0].hour < 12 ? "morning" : "afternoon/evening"} hours (${peakLabel}) — these windows are where delays most often occur.`,
        confidence: conf,
        impact: impactOfMagnitude(peaks.length / 24, 0.25, 0.15),
        priority: priorityOf(impactOfMagnitude(peaks.length / 24, 0.25, 0.15), "neutral", conf, 10),
        recommendation: "Schedule extra prep staff or pre-station ingredients ahead of these hours to absorb the rush.",
        risk: "Unexpected rushes without coverage create ticket delays and unhappy tables.",
        basis: `Hours with ≥30% above the daily average order volume across ${days} days`,
        metrics: [
          { label: "Peak windows", value: String(peaks.length) },
          { label: "Avg orders/day", value: round2(orders.length / days).toString() },
        ],
        items: peaks.map((p) => ({
          label: `${String(p.hour).padStart(2, "0")}:00`,
          value: `${p.avg}/day`,
          sub: `${p.count} orders total`,
        })),
      });
    }

    // ── 3. Menu item prep analysis ────────────────────────
    const dishMap = new Map<string, { qty: number; prepTotal: number; count: number; delayed: number }>();
    for (const o of orders) {
      if (o.status !== "served") continue;
      const prep = o.startedAt && o.completedAt
        ? (o.completedAt.getTime() - o.startedAt.getTime()) / 60000
        : (o.completedAt ? (o.completedAt.getTime() - o.createdAt.getTime()) / 60000 : 0);
      const expected = o.estimatedPrepMinutes ?? 30;
      const isDelayed = prep > expected;
      for (const it of parseItems(o.items)) {
        const d = dishMap.get(it.name || "?") || { qty: 0, prepTotal: 0, count: 0, delayed: 0 };
        d.qty += it.qty || 1; d.prepTotal += prep; d.count += 1;
        if (isDelayed) d.delayed += 1;
        dishMap.set(it.name || "?", d);
      }
    }
    const riskDishes = [...dishMap.entries()].map(([name, d]) => ({
      name,
      qty: d.qty,
      avgPrepMin: round2(d.count ? d.prepTotal / d.count : 0),
      delayed: d.delayed,
      delayRate: round2(d.count ? (d.delayed / d.count) * 100 : 0),
    })).filter((d) => d.qty >= 5 && d.delayRate >= 40).sort((a, b) => b.delayed - a.delayed).slice(0, 6);
    if (riskDishes.length > 0) {
      const worst = riskDishes[0];
      const conf = confidenceOf(worst.qty);
      insights.push({
        id: "kitchen-menu-prep-risk",
        type: "menu_prep_analysis",
        category: cat,
        severity: "warning",
        title: `${worst.name} is slow to the pass`,
        body: `${worst.name} averaged ${worst.avgPrepMin} minutes and was late on ${worst.delayed} of ${worst.qty} served items (${worst.delayRate}% delay rate).`,
        confidence: conf,
        impact: impactOfMagnitude(worst.delayRate / 100, 0.6, 0.4),
        priority: priorityOf(impactOfMagnitude(worst.delayRate / 100, 0.6, 0.4), "warning", conf, 15),
        recommendation: "Consider mise-en-place improvements, a longer prep estimate, or moving this dish to a less loaded station.",
        risk: "Slow-moving dishes delay the whole ticket and increase table turnover time.",
        basis: "Dishes with a delay rate of at least 40% on at least 5 items served",
        action: { label: "View Analytics", href: "/analytics?tab=kitchen" },
        metrics: [
          { label: "Avg prep", value: `${worst.avgPrepMin} min` },
          { label: "Delayed", value: String(worst.delayed) },
          { label: "Delay rate", value: `${worst.delayRate}%` },
        ],
        items: riskDishes.slice(0, 5).map((d) => ({
          label: d.name,
          value: `${d.delayRate}%`,
          sub: `${d.delayed}/${d.qty} late · ${d.avgPrepMin} min avg`,
        })),
      });
    }

    // ── 4. Workload balancing ─────────────────────────────
    if (stationRows.length >= 2) {
      const busy = stationRows.filter((s) => s.id !== "unassigned" && s.served >= 5 && s.delayRate >= 40 && s.load > 0).sort((a, b) => b.load - a.load);
      const idle = stationRows.filter((s) => s.id !== "unassigned" && s.load === 0 && s.served >= 3).sort((a, b) => b.served - a.served);
      if (busy.length > 0 && idle.length > 0) {
        const from = busy[0];
        const to = idle[0];
        const conf = confidenceOf(from.served + to.served);
        insights.push({
          id: "kitchen-workload-balance",
          type: "workload_balance",
          category: cat,
          severity: "neutral",
          title: `Move tickets from ${from.name} to ${to.name}`,
          body: `${from.name} has ${from.load} order${from.load === 1 ? "" : "s"} queued with a ${from.delayRate}% delay rate, while ${to.name} is idle and could absorb overflow.`,
          confidence: conf,
          impact: impactOfMagnitude(from.load / Math.max(1, stationRows.reduce((s, x) => s + x.load, 0)), 0.4, 0.2),
          priority: priorityOf(impactOfMagnitude(from.load / Math.max(1, stationRows.reduce((s, x) => s + x.load, 0)), 0.4, 0.2), "neutral", conf, 15),
          recommendation: "Re-route new tickets for slower items to the idle station or cross-train staff so the queue drains faster.",
          risk: "Uneven loading means one station burns out while another stands idle, wasting capacity.",
          basis: `${from.name} delayed at least 40% with queued orders; ${to.name} has no queued orders`,
          action: { label: "View Kitchen", href: "/kitchen" },
          metrics: [
            { label: "Queued (busy)", value: String(from.load) },
            { label: "Delay rate", value: `${from.delayRate}%` },
            { label: "Idle station", value: to.name },
          ],
        });
      }
    }

    // ── 5. Overall delay summary ──────────────────────────
    if (orders.length >= 5) {
      const servedOrders = orders.filter((o) => o.status === "served");
      const totalPrep = servedOrders.reduce((s, o) => {
        if (!o.completedAt) return s;
        const prep = o.startedAt ? (o.completedAt.getTime() - o.startedAt.getTime()) / 60000 : (o.completedAt.getTime() - o.createdAt.getTime()) / 60000;
        return s + (prep > (o.estimatedPrepMinutes ?? 30) ? 1 : 0);
      }, 0);
      const delayRate = round2(servedOrders.length ? (totalPrep / servedOrders.length) * 100 : 0);
      insights.push({
        id: "kitchen-delay-summary",
        type: "kitchen_delay",
        category: cat,
        severity: delayRate >= 30 ? "warning" : "positive",
        title: delayRate >= 30 ? `${delayRate}% of served orders run late` : `Kitchen pacing looks healthy`,
        body: delayRate >= 30
          ? `${totalPrep} of ${servedOrders.length} served orders exceeded the prep estimate in this window.`
          : `${delayRate}% of ${servedOrders.length} served orders exceeded the prep estimate — pacing is under control.`,
        confidence: confidenceOf(servedOrders.length),
        impact: delayRate >= 30 ? "medium" : "low",
        priority: priorityOf(delayRate >= 30 ? "medium" : "low", delayRate >= 30 ? "warning" : "positive", confidenceOf(servedOrders.length), delayRate >= 30 ? 10 : 5),
        recommendation: delayRate >= 30 ? "Review estimates and staffing ahead of the predicted rush windows." : "Keep current prep estimates and staffing levels.",
        basis: `Orders whose actual prep exceeded the estimated prep minutes`,
        metrics: [
          { label: "Served", value: String(servedOrders.length) },
          { label: "Delayed", value: String(totalPrep) },
          { label: "Delay rate", value: `${delayRate}%` },
        ],
      });
    }

    insights.sort((a, b) => (b.priority || 0) - (a.priority || 0));

    return {
      generatedAt: new Date().toISOString(),
      range: {
        startDate: startD.toISOString().slice(0, 10),
        endDate: endD.toISOString().slice(0, 10),
        days,
      },
      insights,
    };
  }
}
