import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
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

function localHour(d: Date, offsetMin: number): number {
  const utcMin = d.getUTCHours() * 60 + d.getUTCMinutes();
  return Math.floor(((utcMin + offsetMin + 1440) % 1440) / 60) % 24;
}

function localDay(d: Date, offsetMin: number): string {
  const shifted = new Date(d.getTime() + offsetMin * 60000);
  return shifted.toISOString().slice(0, 10);
}

function hourLabel(h: number): string {
  return `${String(h).padStart(2, "0")}:00`;
}

function dayLabel(d: Date, offsetMin: number): string {
  const shifted = new Date(d.getTime() + offsetMin * 60000);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][shifted.getUTCDay()];
}

export type InsightCategory = "sales" | "inventory" | "customers" | "operations" | "payments" | "finance" | "purchasing" | "loyalty";
type Impact = "low" | "medium" | "high";
type Severity = "positive" | "neutral" | "warning";

export interface Insight {
  id: string;
  type: string;
  category?: InsightCategory;
  severity: Severity;
  title: string;
  body: string;
  confidence?: number;
  impact?: Impact;
  priority?: number;
  recommendation?: string;
  risk?: string;
  basis?: string;
  action?: { label: string; href: string };
  deltaPct?: number | null;
  metrics?: { label: string; value: string }[];
  items?: { label: string; value: string; sub?: string }[];
}

interface SaleLite {
  id: string;
  total: number;
  discount: number;
  paymentMethod: string;
  createdAt: Date;
  customerId: string | null;
  items: {
    productId: string | null;
    productName: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    refundedQuantity: number;
  }[];
}

const PRICE_BANDS = [
  { min: 0, max: 10, label: "Under 10" },
  { min: 10, max: 25, label: "10 - 25" },
  { min: 25, max: 50, label: "25 - 50" },
  { min: 50, max: 100, label: "50 - 100" },
  { min: 100, max: Number.POSITIVE_INFINITY, label: "100+" },
];

/** Deterministic confidence from an evidence sample size, capped at 95. */
function confidenceOf(n: number): number {
  if (n <= 0) return 0;
  if (n < 10) return Math.min(40, 30 + n);
  if (n < 50) return Math.min(70, 50 + Math.round((n - 10) / 2));
  if (n < 200) return Math.min(85, 70 + Math.round((n - 50) / 10));
  return 95;
}

function confidenceOfRatio(ratio: number): number {
  return Math.max(35, Math.min(95, Math.round(ratio * 90) + 35));
}

function impactOfRevenueChange(pct: number | null): Impact {
  if (pct == null) return "medium";
  if (Math.abs(pct) > 20) return "high";
  if (Math.abs(pct) > 10) return "medium";
  return "low";
}

function impactOfMagnitude(shareOrAbs: number, thresholdHigh: number, thresholdMed: number): Impact {
  if (shareOrAbs > thresholdHigh) return "high";
  if (shareOrAbs > thresholdMed) return "medium";
  return "low";
}

const SEV_WEIGHT: Record<Severity, number> = { warning: 25, positive: 15, neutral: 10 };
const IMPACT_WEIGHT: Record<Impact, number> = { high: 40, medium: 25, low: 10 };

/** Weighted priority = impact + severity + confidence + urgency. */
function priorityOf(impact: Impact, severity: Severity, confidence: number, urgency: number): number {
  return Math.min(100, IMPACT_WEIGHT[impact] + SEV_WEIGHT[severity] + Math.round(confidence / 10) + urgency);
}

/** Fold payment method variants into canonical buckets. */
function normalizePayment(raw: string): string {
  const v = (raw || "").trim().toLowerCase();
  if (!v) return "other";
  if (v.includes("cash")) return "cash";
  if (v.includes("card")) return "card";
  if (v.includes("credit")) return "credit";
  if (v.includes("transfer") || v.includes("bank")) return "bank_transfer";
  if (v.includes("upi")) return "upi";
  if (v.includes("qr")) return "qr";
  return "other";
}

const PAYMENT_LABEL: Record<string, string> = {
  cash: "Cash",
  card: "Card",
  credit: "Credit",
  bank_transfer: "Bank Transfer",
  upi: "UPI",
  qr: "QR",
  other: "Other",
};

@Injectable()
export class AiInsightsService {
  constructor(private prisma: PrismaService) {}

  async generate(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const endD = endDate ? new Date(endDate + "T23:59:59.999Z") : new Date();
    const startD = startDate
      ? new Date(startDate + "T00:00:00.000Z")
      : new Date(endD.getTime() - 29 * 86400000);
    const span = endD.getTime() - startD.getTime() + 1;
    const prevEnd = new Date(startD.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - span + 1);

    const settings = outletId
      ? await this.prisma.outletSettings.findUnique({ where: { outletId } })
      : null;
    const offset = tzOffsetMin(settings?.timezone);

    const scope = outletId ? { outletId } : {};
    const [currentSales, prevSales, products, categories, waitlist, reservations, customers, invoices, churnHistory] =
      await Promise.all([
        this.prisma.sale.findMany({
          where: { tenantId, createdAt: { gte: startD, lte: endD }, ...scope },
          select: {
            id: true,
            total: true,
            discount: true,
            paymentMethod: true,
            createdAt: true,
            customerId: true,
            items: {
              select: {
                productId: true,
                productName: true,
                quantity: true,
                unitPrice: true,
                totalPrice: true,
                refundedQuantity: true,
              },
            },
          },
        }),
        this.prisma.sale.findMany({
          where: { tenantId, createdAt: { gte: prevStart, lte: prevEnd }, ...scope },
          select: {
            id: true,
            total: true,
            discount: true,
            paymentMethod: true,
            createdAt: true,
            customerId: true,
            items: {
              select: {
                productId: true,
                productName: true,
                quantity: true,
                unitPrice: true,
                totalPrice: true,
                refundedQuantity: true,
              },
            },
          },
        }),
        this.prisma.product.findMany({
          where: { tenantId, isActive: true },
          select: {
            id: true,
            name: true,
            categoryId: true,
            stock: true,
            costPrice: true,
            lowStockThreshold: true,
            reorderLevel: true,
            trackStock: true,
          },
        }),
        this.prisma.category.findMany({ where: { tenantId }, select: { id: true, name: true } }),
        this.prisma.waitlistEntry.findMany({
          where: { tenantId, createdAt: { gte: startD, lte: endD }, ...scope },
          select: { status: true },
        }),
        this.prisma.reservation.findMany({
          where: { tenantId, createdAt: { gte: startD, lte: endD }, ...scope },
          select: { status: true, date: true },
        }),
        this.prisma.customer.findMany({
          where: { tenantId },
          select: { id: true, name: true, phone: true, outstandingBalance: true },
        }),
        this.prisma.invoice.findMany({
          where: { tenantId, status: { notIn: ["paid", "cancelled"] } },
          select: { total: true, dueDate: true, createdAt: true },
        }),
        this.prisma.sale.findMany({
          where: {
            tenantId,
            customerId: { not: null },
            createdAt: { gte: new Date(startD.getTime() - 60 * 86400000) },
            ...scope,
          },
          select: { customerId: true, total: true, createdAt: true },
        }),
      ]);

    const categoryName = new Map(categories.map((c) => [c.id, c.name]));
    const productCategory = new Map(products.map((p) => [p.id, p.categoryId]));
    const productCost = new Map(products.map((p) => [p.id, p.costPrice || 0]));
    const productStock = new Map(products.map((p) => [p.id, p]));
    const productTrack = new Set(products.filter((p) => p.trackStock).map((p) => p.id));

    const insights = this.buildInsights(
      currentSales,
      prevSales,
      productCategory,
      categoryName,
      productCost,
      productStock,
      productTrack,
      waitlist,
      reservations,
      customers,
      invoices,
      churnHistory,
      startD,
      endD,
      offset
    );

    return {
      generatedAt: new Date().toISOString(),
      range: {
        startDate: startD.toISOString().slice(0, 10),
        endDate: endD.toISOString().slice(0, 10),
        days: Math.round(span / 86400000),
      },
      revenue: round2(currentSales.reduce((s, x) => s + x.total, 0)),
      saleCount: currentSales.length,
      insights,
    };
  }

  private buildInsights(
    current: SaleLite[],
    prev: SaleLite[],
    productCategory: Map<string, string | null>,
    categoryName: Map<string, string>,
    productCost: Map<string, number>,
    productStock: Map<string, { id: string; name: string; stock: number; costPrice: number | null; lowStockThreshold: number | null; reorderLevel: number | null; trackStock: boolean }>,
    productTrack: Set<string>,
    waitlist: { status: string }[],
    reservations: { status: string; date: Date }[],
    customers: { id: string; name: string | null; outstandingBalance: number }[],
    invoices: { total: number; dueDate: Date | null; createdAt: Date }[],
    churnHistory: { customerId: string | null; total: number; createdAt: Date }[],
    startD: Date,
    endD: Date,
    offset: number
  ): Insight[] {
    const insights: Insight[] = [];

    const revenue = current.reduce((s, x) => s + x.total, 0);
    const prevRevenue = prev.reduce((s, x) => s + x.total, 0);
    const deltaPct = prevRevenue ? round2(((revenue - prevRevenue) / prevRevenue) * 100) : null;

    if (current.length === 0) {
      return [
        {
          id: "no_sales",
          type: "overview",
          category: "sales",
          severity: "neutral",
          title: "No sales in this period",
          body: `There were no completed sales between ${startD.toISOString().slice(0, 10)} and ${endD.toISOString().slice(0, 10)}. Insights will populate once sales are recorded.`,
          confidence: 0,
          impact: "low",
          priority: 0,
        },
      ];
    }

    const days = Math.max(1, Math.round((endD.getTime() - startD.getTime()) / 86400000));
    const netRevenue = current.reduce((s, x) => s + (x.total - x.discount), 0);
    const prevNetRevenue = prev.reduce((s, x) => s + (x.total - x.discount), 0);
    const netDeltaPct = prevNetRevenue ? round2(((netRevenue - prevNetRevenue) / prevNetRevenue) * 100) : null;
    const overviewImpact = impactOfRevenueChange(netDeltaPct);
    const overviewConf = confidenceOf(current.length);
    const overviewUrgency = Math.abs(deltaPct ?? 0) > 20 ? 10 : Math.abs(deltaPct ?? 0) > 10 ? 5 : 0;

    insights.push({
      id: "revenue_summary",
      type: "overview",
      category: "sales",
      severity: revenue >= prevRevenue ? "positive" : revenue < prevRevenue ? "warning" : "neutral",
      title: revenue >= prevRevenue ? "Revenue up" : "Revenue down",
      body: `You posted ${revenue.toLocaleString()} in revenue across ${current.length} sales during this period.`,
      deltaPct,
      confidence: overviewConf,
      impact: overviewImpact,
      priority: priorityOf(overviewImpact, revenue < prevRevenue ? "warning" : "positive", overviewConf, overviewUrgency),
      basis: `Based on ${current.length} sales over ${days} days`,
      recommendation:
        revenue < prevRevenue
          ? "Review staffing and costs during slow periods, and re-check top movers for stockouts."
          : "Sustain momentum: keep top movers in stock and consider staffing for your busiest hours.",
      risk: revenue < prevRevenue ? "Profit margin pressure if the trend continues." : undefined,
      metrics: [
        { label: "Revenue", value: revenue.toLocaleString() },
        { label: "Sales", value: String(current.length) },
        { label: "Avg check", value: round2(revenue / current.length).toLocaleString() },
      ],
    });

    const unitsByProduct = new Map<string, { name: string; units: number; totalPrice: number; netQty: number }>();
    for (const sale of current) {
      for (const item of sale.items) {
        const net = item.quantity - item.refundedQuantity;
        if (net <= 0) continue;
        const agg = unitsByProduct.get(item.productName) || { name: item.productName, units: 0, totalPrice: 0, netQty: 0 };
        agg.units += net;
        agg.totalPrice += item.totalPrice;
        agg.netQty += net;
        unitsByProduct.set(item.productName, agg);
      }
    }
    const prevUnitsByProduct = new Map<string, number>();
    for (const sale of prev) {
      for (const item of sale.items) {
        const net = item.quantity - item.refundedQuantity;
        if (net <= 0) continue;
        prevUnitsByProduct.set(item.productName, (prevUnitsByProduct.get(item.productName) || 0) + net);
      }
    }

    const topMovers = [...unitsByProduct.entries()]
      .sort((a, b) => b[1].units - a[1].units)
      .slice(0, 5);
    if (topMovers.length > 0) {
      const conf = confidenceOf(topMovers.reduce((s, [, a]) => s + a.units, 0));
      insights.push({
        id: "top_movers",
        type: "products",
        category: "sales",
        severity: "positive",
        title: "Top movers",
        body: "These products drove the most units this period.",
        confidence: conf,
        impact: impactOfMagnitude(topMovers[0][1].totalPrice / (revenue || 1), 0.3, 0.15),
        priority: priorityOf(impactOfMagnitude(topMovers[0][1].totalPrice / (revenue || 1), 0.3, 0.15), "positive", conf, 0),
        basis: `Based on ${topMovers.reduce((s, [, a]) => s + a.units, 0)} sold units`,
        recommendation: "Keep these best sellers well stocked and feature them in displays or combos.",
        items: topMovers.map(([_, a]) => ({
          label: a.name,
          value: `${a.units} units`,
          sub: `${round2((a.totalPrice / (revenue || 1)) * 100)}% of revenue`,
        })),
      });
    }

    const declining = [...unitsByProduct.entries()]
      .map(([key, a]) => ({ key, ...a, prevUnits: prevUnitsByProduct.get(key) || 0 }))
      .filter((a) => a.prevUnits >= 10 && a.units <= a.prevUnits * 0.5 && a.units < a.prevUnits)
      .sort((a, b) => (a.units - a.prevUnits) - (b.units - b.prevUnits))
      .slice(0, 5);
    if (declining.length > 0) {
      const conf = confidenceOf(declining.reduce((s, a) => s + a.prevUnits, 0));
      const drop = round2(((declining[0].prevUnits - declining[0].units) / declining[0].prevUnits) * 100);
      const impact = drop > 50 ? "high" : "medium";
      insights.push({
        id: "declining",
        type: "products",
        category: "sales",
        severity: "warning",
        title: "Declining products",
        body: "These products are selling far below their previous-period volume.",
        confidence: conf,
        impact,
        priority: priorityOf(impact, "warning", conf, 10),
        basis: `Based on ${declining.reduce((s, a) => s + a.prevUnits, 0)} prior units sold`,
        recommendation: "Run a promotion or review pricing/quality for these items.",
        risk: `${declining[0].units} units at risk if the trend continues.`,
        items: declining.map((a) => ({
          label: a.name,
          value: `${a.units} units now vs ${a.prevUnits} before`,
          sub: `${round2(((a.prevUnits - a.units) / a.prevUnits) * 100)}% drop`,
        })),
      });
    }

    const rising = [...unitsByProduct.entries()]
      .map(([key, a]) => ({ key, ...a, prevUnits: prevUnitsByProduct.get(key) || 0 }))
      .filter(
        (a) =>
          a.units >= 5 &&
          (a.prevUnits === 0 || a.units >= a.prevUnits * 1.5)
      )
      .sort((a, b) => (a.prevUnits === 0 ? 1 : a.units / a.prevUnits) - (b.prevUnits === 0 ? 1 : b.units / b.prevUnits))
      .reverse()
      .slice(0, 5);
    if (rising.length > 0) {
      const conf = confidenceOf(rising.reduce((s, a) => s + a.units, 0));
      insights.push({
        id: "rising",
        type: "products",
        category: "sales",
        severity: "positive",
        title: "Rising products",
        body: "These products gained momentum versus the previous period.",
        confidence: conf,
        impact: impactOfMagnitude(rising[0].totalPrice / (revenue || 1), 0.3, 0.15),
        priority: priorityOf(impactOfMagnitude(rising[0].totalPrice / (revenue || 1), 0.3, 0.15), "positive", conf, 5),
        basis: `Based on ${rising.reduce((s, a) => s + a.units, 0)} units this period`,
        recommendation: "Increase reorder quantity by about 25% and confirm supplier stock.",
        risk: "Stockout likely in a few days at current velocity for these movers.",
        items: rising.map((a) => ({
          label: a.name,
          value: `${a.units} units now vs ${a.prevUnits} before`,
          sub: a.prevUnits === 0 ? "new mover" : `${round2(((a.units - a.prevUnits) / a.prevUnits) * 100)}% growth`,
        })),
      });
    }

    const hours = new Array(24).fill(0);
    for (const sale of current) {
      hours[localHour(new Date(sale.createdAt), offset)] += sale.total;
    }
    const busy = hours
      .map((v, h) => ({ hour: h, value: v }))
      .sort((a, b) => b.value - a.value)
      .filter((h) => h.value > 0)
      .slice(0, 3);
    if (busy.length > 0) {
      const conf = confidenceOf(current.length);
      const peakRevenue = busy[0].value;
      insights.push({
        id: "peak_hours",
        type: "timing",
        category: "operations",
        severity: "positive",
        title: "Peak hours",
        body: "The busiest trading hours by revenue. Plan staffing and stock around these windows.",
        confidence: conf,
        impact: impactOfMagnitude(peakRevenue / (revenue || 1), 0.4, 0.2),
        priority: priorityOf(impactOfMagnitude(peakRevenue / (revenue || 1), 0.4, 0.2), "positive", conf, 0),
        basis: `Based on ${current.length} sales over ${days} days`,
        recommendation: "Schedule an additional server during the busiest window to shorten wait times.",
        items: busy.map((h) => ({
          label: hourLabel(h.hour),
          value: h.value.toLocaleString(),
          sub: `${round2((h.value / (revenue || 1)) * 100)}% of period revenue`,
        })),
      });
    }

    const dayMap = new Map<string, number>();
    for (const sale of current) {
      const day = localDay(new Date(sale.createdAt), offset);
      dayMap.set(day, (dayMap.get(day) || 0) + sale.total);
    }
    if (dayMap.size >= 4) {
      const dayEntries = [...dayMap.entries()];
      const mean = dayEntries.reduce((s, [, v]) => s + v, 0) / dayEntries.length;
      const anomalies = dayEntries
        .filter(([, v]) => Math.abs(v - mean) >= mean * 0.4 && v >= revenue * 0.02)
        .sort((a, b) => Math.abs(b[1] - mean) - Math.abs(a[1] - mean))
        .slice(0, 3);
      if (anomalies.length > 0) {
        const spike = anomalies.filter(([, v]) => v > mean);
        const dip = anomalies.filter(([, v]) => v < mean);
        const conf = confidenceOf(current.length);
        const impact = dip.length > 0 ? "medium" : "low";
        insights.push({
          id: "sales_anomalies",
          type: "timing",
          category: "sales",
          severity: dip.length > 0 ? "warning" : "positive",
          title: "Sales anomalies",
          body:
            dip.length > 0
              ? "Some days deviated far below your typical daily average. Check closed days, stockouts, or staffing gaps."
              : "Some days outperformed your typical daily average significantly.",
          confidence: conf,
          impact,
          priority: priorityOf(impact, dip.length > 0 ? "warning" : "positive", conf, 5),
          basis: `Based on ${current.length} sales over ${days} days`,
          recommendation: dip.length > 0 ? "Investigate the low days for closures, stockouts, or staffing gaps." : "Identify what drove the strong days and repeat it.",
          items: anomalies.map(([day, v]) => ({
            label: day,
            value: v.toLocaleString(),
            sub: `${v > mean ? "+" : ""}${round2(((v - mean) / mean) * 100)}% vs daily avg ${round2(mean).toLocaleString()}`,
          })),
        });
      }
    }

    const bandBands = PRICE_BANDS.map((b) => ({ ...b, revenue: 0, units: 0 }));
    for (const sale of current) {
      for (const item of sale.items) {
        const band = bandBands.find((b) => item.unitPrice >= b.min && item.unitPrice < b.max);
        if (!band) continue;
        band.revenue += item.totalPrice;
        band.units += item.quantity - item.refundedQuantity;
      }
    }
    const activeBands = bandBands.filter((b) => b.revenue > 0);
    if (activeBands.length > 0) {
      const top = [...activeBands].sort((a, b) => b.revenue - a.revenue)[0];
      const conf = confidenceOf(current.length);
      insights.push({
        id: "price_bands",
        type: "pricing",
        category: "sales",
        severity: "neutral",
        title: `Price band ${top.label} leads`,
        body: "Revenue concentration by item unit price. The leading band may offer pricing or promotion opportunities.",
        confidence: conf,
        impact: impactOfMagnitude(top.revenue / (revenue || 1), 0.5, 0.3),
        priority: priorityOf(impactOfMagnitude(top.revenue / (revenue || 1), 0.5, 0.3), "neutral", conf, 0),
        basis: `Based on ${current.length} sales over ${days} days`,
        recommendation: "Test bundle or up-sell offers within your leading price band.",
        items: activeBands
          .sort((a, b) => b.revenue - a.revenue)
          .map((b) => ({
            label: b.label,
            value: b.revenue.toLocaleString(),
            sub: `${round2((b.revenue / (revenue || 1)) * 100)}% of revenue`,
          })),
      });
    }

    const catNameOfProduct = (productId: string | null) =>
      categoryName.get(productCategory.get(productId || "") || "") || "";
    const catRev = new Map<string, number>();
    const prevCatRev = new Map<string, number>();
    const addToCat = (map: Map<string, number>, sale: SaleLite) => {
      for (const item of sale.items) {
        const name = catNameOfProduct(item.productId);
        if (!name) continue;
        map.set(name, (map.get(name) || 0) + item.totalPrice);
      }
    };
    for (const sale of current) addToCat(catRev, sale);
    for (const sale of prev) addToCat(prevCatRev, sale);
    if (catRev.size > 0) {
      const rows = [...catRev.entries()].map(([name, v]) => ({
        name,
        revenue: round2(v),
        share: round2((v / (revenue || 1)) * 100),
        prev: prevCatRev.get(name) || 0,
        delta: round2(prevCatRev.get(name) ? ((v - (prevCatRev.get(name) || 0)) / (prevCatRev.get(name) || 1)) * 100 : 0),
      }));
      const top = [...rows].sort((a, b) => b.revenue - a.revenue)[0];
      const moved = [...rows].filter((r) => r.prev > 0 && Math.abs(r.delta) >= 15).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
      const conf = confidenceOf(current.length);
      insights.push({
        id: "category_mix",
        type: "mix",
        category: "sales",
        severity: moved && moved.delta < 0 ? "warning" : "neutral",
        title: `Category mix`,
        body:
          moved && moved.delta < 0
            ? `${top.name} leads revenue (${top.share}%) but ${moved.name} is down ${Math.abs(moved.delta)}% vs the prior period.`
            : `${top.name} is your top category at ${top.share}% of revenue.${moved ? ` ${moved.name} grew ${moved.delta}%.` : ""}`,
        confidence: conf,
        impact: moved && moved.delta < 0 ? "medium" : "low",
        priority: priorityOf(moved && moved.delta < 0 ? "medium" : "low", moved && moved.delta < 0 ? "warning" : "neutral", conf, 0),
        basis: `Based on ${current.length} sales over ${days} days`,
        recommendation: moved && moved.delta < 0 ? `Review the ${moved.name} range for pricing, stock, or demand changes.` : "Reinforce your strongest categories with features and displays.",
        items: rows.sort((a, b) => b.revenue - a.revenue).map((r) => ({ label: r.name, value: r.revenue.toLocaleString(), sub: `${r.share}% share` })),
      });
    }

    const seated = waitlist.filter((w) => w.status === "seated").length;
    const noShowed = waitlist.filter((w) => w.status === "no_show").length;
    if (waitlist.length > 0) {
      const seatedRate = round2((seated / waitlist.length) * 100);
      const conf = confidenceOf(waitlist.length);
      const impact = seatedRate < 60 ? "medium" : "low";
      insights.push({
        id: "waitlist_funnel",
        type: "flow",
        category: "operations",
        severity: seatedRate < 60 ? "warning" : "positive",
        title: "Waitlist funnel",
        body: `${seatedRate}% of waitlist parties were seated.${noShowed > 0 ? ` ${noShowed} parties did not show up.` : ""}`,
        confidence: conf,
        impact,
        priority: priorityOf(impact, seatedRate < 60 ? "warning" : "positive", conf, 5),
        basis: `Based on ${waitlist.length} waitlist entries`,
        recommendation: seatedRate < 60 ? "Re-balance table flow or add capacity during busy windows to seat more parties." : "Keep up the strong seating conversion.",
        metrics: [
          { label: "Entries", value: String(waitlist.length) },
          { label: "Seated", value: String(seated) },
          { label: "No-shows", value: String(noShowed) },
        ],
      });
    }

    const noShowRes = reservations.filter((r) => r.status === "no_show").length;
    if (reservations.length > 0) {
      const rate = round2((noShowRes / reservations.length) * 100);
      const conf = confidenceOf(reservations.length);
      const impact = rate > 20 ? "high" : "medium";
      insights.push({
        id: "reservation_no_show",
        type: "flow",
        category: "operations",
        severity: rate > 20 ? "warning" : "positive",
        title: "Reservation no-shows",
        body:
          rate > 20
            ? `No-show rate is ${rate}% this period. Consider reminder SMS or deposit policies.`
            : `No-show rate is a healthy ${rate}%.`,
        confidence: conf,
        impact,
        priority: priorityOf(impact, rate > 20 ? "warning" : "positive", conf, rate > 20 ? 10 : 0),
        basis: `Based on ${reservations.length} reservations`,
        recommendation: rate > 20 ? "Send reminders or require a deposit for high no-show windows." : undefined,
        action: { label: "View Reservations", href: "/reservations" },
        metrics: [
          { label: "Reservations", value: String(reservations.length) },
          { label: "No-shows", value: String(noShowRes) },
          { label: "Rate", value: `${rate}%` },
        ],
      });
    }

    const customerSales = new Map<string, { total: number; count: number }>();
    for (const sale of current) {
      if (!sale.customerId) continue;
      const agg = customerSales.get(sale.customerId) || { total: 0, count: 0 };
      agg.total += sale.total;
      agg.count += 1;
      customerSales.set(sale.customerId, agg);
    }
    const repeat = [...customerSales.values()].filter((c) => c.count >= 2);
    if (customers.length > 0 && customerSales.size > 0) {
      const repeatRate = round2((repeat.length / customerSales.size) * 100);
      const topCust = [...customerSales.entries()].sort((a, b) => b[1].total - a[1].total)[0];
      const topName = customers.find((c) => c.id === topCust[0])?.name || "Returning customer";
      const conf = confidenceOfRatio(repeat.length / customerSales.size);
      const impact = repeatRate >= 25 ? "medium" : "low";
      insights.push({
        id: "repeat_customers",
        type: "customers",
        category: "customers",
        severity: repeatRate >= 25 ? "positive" : "neutral",
        title: "Customer loyalty",
        body:
          repeatRate >= 25
            ? `${repeatRate}% of your active customers returned for multiple visits. Loyalty is a strong lever here.`
            : `${repeatRate}% of active customers returned more than once. Upsell a loyalty program to lift repeat visits.`,
        confidence: conf,
        impact,
        priority: priorityOf(impact, repeatRate >= 25 ? "positive" : "neutral", conf, 0),
        basis: `Based on ${customerSales.size} active customers`,
        recommendation: repeatRate < 25 ? "Launch a loyalty program to lift repeat-visit frequency." : "Reward your repeat customers to protect this loyalty.",
        metrics: [
          { label: "Active customers", value: String(customerSales.size) },
          { label: "Repeat rate", value: `${repeatRate}%` },
          { label: "Top spender", value: topName },
        ],
      });
    }

    this.buildStockoutInsight(insights, current, productStock, productTrack, days, revenue);
    this.buildMarginInsight(insights, current, unitsByProduct, productCost, revenue);
    this.buildChurnInsight(insights, customers, churnHistory, startD, endD);
    this.buildCreditInsight(insights, customers, invoices);
    this.buildReservationQualityInsight(insights, reservations, offset);
    this.buildPaymentMixInsight(insights, current, prev, revenue);

    return insights.sort((a, b) => (b.priority || 0) - (a.priority || 0));
  }

  private buildStockoutInsight(
    insights: Insight[],
    current: SaleLite[],
    productStock: Map<string, { id: string; name: string; stock: number; costPrice: number | null; lowStockThreshold: number | null; reorderLevel: number | null; trackStock: boolean }>,
    productTrack: Set<string>,
    days: number,
    revenue: number
  ) {
    const netByProduct = new Map<string, { qty: number; revenue: number; tx: Set<string> }>();
    for (const sale of current) {
      for (const item of sale.items) {
        if (!item.productId || !productTrack.has(item.productId)) continue;
        const net = item.quantity - item.refundedQuantity;
        if (net <= 0) continue;
        const agg = netByProduct.get(item.productId) || { qty: 0, revenue: 0, tx: new Set<string>() };
        agg.qty += net;
        agg.revenue += item.totalPrice;
        agg.tx.add(sale.id);
        netByProduct.set(item.productId, agg);
      }
    }

    const risky: { name: string; daysRemaining: number; stock: number; level: "CRITICAL" | "HIGH" | "MEDIUM"; qty: number; tx: number }[] = [];
    for (const [productId, agg] of netByProduct) {
      const p = productStock.get(productId);
      if (!p || p.stock <= 0) continue;
      // Velocity protection: ignore 1-sale / tiny-volume signals
      if (agg.qty < 3 && agg.tx.size < 2) continue;
      const dailyRate = agg.qty / days;
      if (dailyRate <= 0) continue;
      const daysRemaining = p.stock / dailyRate;
      const level = daysRemaining <= 3 ? "CRITICAL" : daysRemaining <= 7 ? "HIGH" : daysRemaining <= 14 ? "MEDIUM" : null;
      if (!level) continue;
      risky.push({ name: p.name, daysRemaining, stock: p.stock, level, qty: agg.qty, tx: agg.tx.size });
    }

    if (risky.length === 0) return;
    const critical = risky.filter((r) => r.level === "CRITICAL").length;
    const urgency = critical > 0 ? 25 : risky.some((r) => r.level === "HIGH") ? 15 : 5;
    const conf = confidenceOf(risky.reduce((s, r) => s + r.qty, 0));
    const impact = critical > 0 ? "high" : "medium";
    insights.push({
      id: "stockout_risk",
      type: "inventory",
      category: "inventory",
      severity: "warning",
      title: `${risky.length} product${risky.length > 1 ? "s" : ""} may run out soon`,
      body: `${critical > 0 ? `${critical} critical, ` : ""}${risky.filter((r) => r.level === "HIGH").length} high and ${risky.filter((r) => r.level === "MEDIUM").length} medium stockout risks within the next two weeks.`,
      confidence: conf,
      impact,
      priority: priorityOf(impact, "warning", conf, urgency),
      basis: `Based on ${risky.reduce((s, r) => s + r.qty, 0)} units sold across ${days} days`,
      recommendation: "Place a purchase order now or reallocate stock from another outlet for these items.",
      risk: critical > 0 ? "Critical items could run out within 3 days." : "Items could run out within two weeks at current velocity.",
      action: { label: "Create Purchase Request", href: "/purchase-requests" },
      items: risky
        .sort((a, b) => a.daysRemaining - b.daysRemaining)
        .map((r) => ({
          label: r.name,
          value: `~${r.daysRemaining.toFixed(0)} days left`,
          sub: `${r.level} · ${r.stock} in stock`,
        })),
    });
  }

  private buildMarginInsight(
    insights: Insight[],
    current: SaleLite[],
    unitsByProduct: Map<string, { name: string; units: number; totalPrice: number; netQty: number }>,
    productCost: Map<string, number>,
    revenue: number
  ) {
    // Net sales = sales - discounts (refunds already net of refundedQuantity in totalPrice)
    const discountTotal = current.reduce((s, x) => s + x.discount, 0);
    const netRevenue = Math.max(1, revenue - discountTotal);

    const productRows = new Map<string, { name: string; revenue: number; cost: number; netQty: number }>();
    for (const sale of current) {
      for (const item of sale.items) {
        if (!item.productId) continue;
        const cost = productCost.get(item.productId) ?? 0;
        const net = item.quantity - item.refundedQuantity;
        if (net <= 0) continue;
        const agg = productRows.get(item.productName) || { name: item.productName, revenue: 0, cost: 0, netQty: 0 };
        agg.revenue += item.totalPrice;
        agg.cost += cost * net;
        agg.netQty += net;
        productRows.set(item.productName, agg);
      }
    }

    const rows = [...productRows.values()].map((r) => ({
      ...r,
      profit: r.revenue - r.cost,
      margin: r.revenue > 0 ? round2(((r.revenue - r.cost) / r.revenue) * 100) : 0,
    }));
    if (rows.length === 0) return;

    const byRevenue = [...rows].sort((a, b) => b.revenue - a.revenue);
    const withCost = rows.filter((r) => r.cost > 0);
    const byProfit = withCost.length ? [...withCost].sort((a, b) => b.profit - a.profit) : [];
    const revenueLeader = byRevenue[0];
    const profitLeader = byProfit[0] || revenueLeader;

    const marginRisk = rows
      .filter((r) => r.cost > 0 && r.margin < 20 && r.revenue >= netRevenue * 0.05)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 3);

    const conf = confidenceOf(current.length);
    const impact = marginRisk.length > 0 ? "high" : "medium";
    insights.push({
      id: "margin_analysis",
      type: "margin",
      category: "sales",
      severity: marginRisk.length > 0 ? "warning" : "positive",
      title: "Margin analysis",
      body:
        marginRisk.length > 0
          ? `${revenueLeader.name} leads revenue but ${marginRisk.map((m) => m.name).join(", ")} carry thin margins. Review their pricing or cost.`
          : `${profitLeader.name} is your top profit item at ${profitLeader.margin}% margin.`,
      confidence: conf,
      impact,
      priority: priorityOf(impact, marginRisk.length > 0 ? "warning" : "positive", conf, 10),
      basis: `Based on ${current.length} sales over the period`,
      recommendation: marginRisk.length > 0 ? "Review cost or price on thin-margin, high-volume items." : "Feature your highest-margin items more prominently.",
      risk: marginRisk.length > 0 ? "Thin margins on high-volume items erode overall profitability." : undefined,
      metrics: [
        { label: "Revenue leader", value: `${revenueLeader.name}` },
        { label: "Profit leader", value: `${profitLeader.name} (${profitLeader.margin}%)` },
      ],
      items: rows.sort((a, b) => b.profit - a.profit).slice(0, 5).map((r) => ({
        label: r.name,
        value: `${round2(r.margin)}% margin`,
        sub: `rev ${r.revenue.toLocaleString()} · profit ${round2(r.profit).toLocaleString()}`,
      })),
    });
  }

  private buildChurnInsight(
    insights: Insight[],
    customers: { id: string; name: string | null; outstandingBalance: number }[],
    churnHistory: { customerId: string | null; total: number; createdAt: Date }[],
    startD: Date,
    endD: Date
  ) {
    if (customers.length === 0) return;
    const windowStart = new Date(startD.getTime() - 60 * 86400000);
    const endT = endD.getTime();

    // Group history by customer
    const visitsByCustomer = new Map<string, { total: number; last: number; recent: number; prior: number }>();
    for (const sale of churnHistory) {
      if (!sale.customerId) continue;
      const ts = new Date(sale.createdAt).getTime();
      const agg = visitsByCustomer.get(sale.customerId) || { total: 0, last: 0, recent: 0, prior: 0 };
      agg.total += sale.total;
      agg.last = Math.max(agg.last, ts);
      // "recent" = in the 30 days before startD (i.e. within the prior window)
      if (ts >= startD.getTime() - 30 * 86400000) agg.recent += 1;
      // "prior" = before that, back to 60 days before startD
      else if (ts >= windowStart.getTime()) agg.prior += 1;
      visitsByCustomer.set(sale.customerId, agg);
    }

    const churned: { id: string; name: string; total: number }[] = [];
    for (const [id, agg] of visitsByCustomer) {
      // Regular: at least 2 visits in the 60 days before startD
      const regularVisits = agg.recent + agg.prior;
      if (regularVisits < 2) continue;
      const daysSinceLast = (endT - agg.last) / 86400000;
      if (daysSinceLast >= 30) {
        churned.push({ id, name: customers.find((c) => c.id === id)?.name || "Customer", total: agg.total });
      }
    }

    if (churned.length === 0) return;
    const regularCount = [...visitsByCustomer.values()].filter((v) => v.recent + v.prior >= 2).length || 1;
    const ratio = churned.length / (regularCount + churned.length);
    const conf = confidenceOfRatio(ratio);
    const monthlyLoss = round2(churned.reduce((s, c) => s + (c.total / 90) * 30, 0));
    const impact = monthlyLoss > 0 ? impactOfMagnitude(monthlyLoss, 10000, 3000) : "low";
    insights.push({
      id: "customer_churn",
      type: "customers",
      category: "customers",
      severity: "warning",
      title: `${churned.length} regular customer${churned.length > 1 ? "s" : ""} inactive`,
      body: `${churned.length} regular customer${churned.length > 1 ? "s" : ""} (${ratio >= 0.25 ? "a meaningful share" : "a small share"}) have not returned in 30 days.`,
      confidence: conf,
      impact,
      priority: priorityOf(impact, "warning", conf, 10),
      basis: `Based on ${regularCount + churned.length} regular customers`,
      recommendation: "Re-engage these lapsed regulars with an offer or personal outreach.",
      risk: `Estimated monthly revenue loss: ${monthlyLoss.toLocaleString()}`,
      action: { label: "View Customers", href: "/customers" },
      metrics: [
        { label: "Inactive regulars", value: String(churned.length) },
        { label: "Est. monthly loss", value: monthlyLoss.toLocaleString() },
        { label: "Share of regulars", value: `${round2(ratio * 100)}%` },
      ],
    });
  }

  private buildCreditInsight(
    insights: Insight[],
    customers: { id: string; name: string | null; outstandingBalance: number }[],
    invoices: { total: number; dueDate: Date | null; createdAt: Date }[]
  ) {
    const now = Date.now();
    let current = 0;
    let mid = 0;
    let old = 0;
    for (const inv of invoices) {
      const due = inv.dueDate ? new Date(inv.dueDate).getTime() : new Date(inv.createdAt).getTime() + 30 * 86400000;
      const ageDays = Math.max(0, (now - due) / 86400000);
      if (ageDays >= 60) old += inv.total;
      else if (ageDays >= 30) mid += inv.total;
      else current += inv.total;
    }
    const custBal = round2(customers.reduce((s, c) => s + (c.outstandingBalance || 0), 0));
    const totalOutstanding = round2(current + mid + old + custBal);
    if (totalOutstanding <= 0) return;

    const overduePct = totalOutstanding > 0 ? round2(((old + mid) / totalOutstanding) * 100) : 0;
    const conf = confidenceOf(invoices.length + customers.filter((c) => c.outstandingBalance > 0).length);
    const impact = old > 0 ? "high" : impactOfMagnitude(totalOutstanding, 50000, 10000);
    insights.push({
      id: "credit_risk",
      type: "credit",
      category: "finance",
      severity: old > 0 ? "warning" : "neutral",
      title: "Outstanding receivables",
      body: `${totalOutstanding.toLocaleString()} is outstanding, ${overduePct}% of it overdue beyond 30 days.`,
      confidence: conf,
      impact,
      priority: priorityOf(impact, old > 0 ? "warning" : "neutral", conf, old > 0 ? 20 : 10),
      basis: `Based on ${invoices.length} open invoices and ${customers.filter((c) => c.outstandingBalance > 0).length} credit customers`,
      recommendation: old > 0 ? "Follow up immediately on balances overdue more than 60 days." : "Monitor receivables and tighten credit terms where appropriate.",
      risk: old > 0 ? `${old.toLocaleString()} overdue beyond 60 days.` : undefined,
      action: { label: "View Invoices", href: "/invoices" },
      metrics: [
        { label: "Total outstanding", value: totalOutstanding.toLocaleString() },
        { label: "Current (0-30d)", value: round2(current + custBal).toLocaleString() },
        { label: "31-60d", value: mid.toLocaleString() },
        { label: "60d+", value: old.toLocaleString() },
      ],
    });
  }

  private buildReservationQualityInsight(
    insights: Insight[],
    reservations: { status: string; date: Date }[],
    offset: number
  ) {
    const noShow = reservations.filter((r) => r.status === "no_show");
    if (noShow.length === 0 || reservations.length < 5) return;
    const rate = round2((noShow.length / reservations.length) * 100);

    const bySlot = new Map<string, { noShow: number; total: number }>();
    for (const r of reservations) {
      const day = dayLabel(new Date(r.date), offset);
      const hour = localHour(new Date(r.date), offset);
      const slot = `${day} ${String(hour).padStart(2, "0")}:00-${String(hour + 2).padStart(2, "0")}:00`;
      const agg = bySlot.get(slot) || { noShow: 0, total: 0 };
      agg.total += 1;
      if (r.status === "no_show") agg.noShow += 1;
      bySlot.set(slot, agg);
    }

    const worst = [...bySlot.entries()]
      .map(([slot, agg]) => ({ slot, ...agg, slotRate: round2((agg.noShow / agg.total) * 100) }))
      .filter((s) => s.total >= 2)
      .sort((a, b) => b.slotRate - a.slotRate)[0];

    if (!worst || worst.slotRate <= rate) return;
    const impact = worst.slotRate > 25 ? "medium" : "low";
    insights.push({
      id: "reservation_quality",
      type: "flow",
      category: "operations",
      severity: worst.slotRate > 25 ? "warning" : "neutral",
      title: `High no-show slot: ${worst.slot}`,
      body: `${worst.slot} has a ${worst.slotRate}% no-show rate vs your ${rate}% average.`,
      confidence: confidenceOf(reservations.length),
      impact,
      priority: priorityOf(impact, worst.slotRate > 25 ? "warning" : "neutral", confidenceOf(reservations.length), 5),
      basis: `Based on ${reservations.length} reservations`,
      recommendation: "Send a reminder or require a deposit for bookings in this slot.",
      action: { label: "View Reservations", href: "/reservations" },
      metrics: [
        { label: "Slot no-show", value: `${worst.slotRate}%` },
        { label: "Period average", value: `${rate}%` },
        { label: "Slot bookings", value: String(worst.total) },
      ],
    });
  }

  private buildPaymentMixInsight(
    insights: Insight[],
    current: SaleLite[],
    prev: SaleLite[],
    revenue: number
  ) {
    const curMix = new Map<string, number>();
    for (const sale of current) {
      const k = normalizePayment(sale.paymentMethod);
      curMix.set(k, (curMix.get(k) || 0) + sale.total);
    }
    const prevMix = new Map<string, number>();
    for (const sale of prev) {
      const k = normalizePayment(sale.paymentMethod);
      prevMix.set(k, (prevMix.get(k) || 0) + sale.total);
    }
    if (curMix.size === 0 || prevMix.size === 0) return;

    const curTotal = [...curMix.values()].reduce((s, v) => s + v, 0) || 1;
    const prevTotal = [...prevMix.values()].reduce((s, v) => s + v, 0) || 1;
    const shifts = [...curMix.keys()]
      .map((k) => {
        const curShare = (curMix.get(k) || 0) / curTotal;
        const prevShare = (prevMix.get(k) || 0) / prevTotal;
        const delta = prevShare > 0 ? round2(((curShare - prevShare) / prevShare) * 100) : curShare > 0 ? 100 : 0;
        return { method: k, curShare: round2(curShare * 100), prevShare: round2(prevShare * 100), delta, revenue: round2(curMix.get(k) || 0) };
      })
      .filter((s) => Math.abs(s.delta) >= 15);

    if (shifts.length === 0) return;
    const conf = confidenceOf(current.length);
    const largest = [...shifts].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
    const impact = impactOfMagnitude(largest.revenue / (revenue || 1), 0.3, 0.1);
    insights.push({
      id: "payment_mix_shift",
      type: "payments",
      category: "payments",
      severity: "neutral",
      title: "Payment mix shifted",
      body: `${PAYMENT_LABEL[largest.method] || largest.method} is ${largest.delta > 0 ? "up" : "down"} ${Math.abs(largest.delta)}% of its share versus the previous period.`,
      confidence: conf,
      impact,
      priority: priorityOf(impact, "neutral", conf, 0),
      basis: `Based on ${current.length} sales this period`,
      recommendation: "Plan cash float and terminal usage to match the shifting mix.",
      items: shifts
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
        .map((s) => ({
          label: PAYMENT_LABEL[s.method] || s.method,
          value: `${s.delta > 0 ? "+" : ""}${s.delta}%`,
          sub: `${s.curShare}% of revenue now (was ${s.prevShare}%)`,
        })),
    });
  }

  // ─────────────────────────────────────────────
  // Employee performance insights
  // ─────────────────────────────────────────────
  async generateEmployeeInsights(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const endD = endDate ? new Date(endDate + "T23:59:59.999Z") : new Date();
    const startD = startDate
      ? new Date(startDate + "T00:00:00.000Z")
      : new Date(endD.getTime() - 29 * 86400000);
    const span = endD.getTime() - startD.getTime() + 1;
    const prevEnd = new Date(startD.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - span + 1);

    const scope = outletId ? { outletId } : {};
    const curWhere: any = { createdAt: { gte: startD, lte: endD } };
    const prevWhere: any = { createdAt: { gte: prevStart, lte: prevEnd } };

    const [waiters, users, completed, refunded, prevCompleted, sessions, kitchenOrders, activities] =
      await Promise.all([
        this.prisma.waiter.findMany({ where: { tenantId }, orderBy: { name: "asc" } }),
        this.prisma.user.findMany({ where: { tenantId }, select: { id: true, name: true } }),
        this.prisma.sale.findMany({
          where: { tenantId, status: "completed", ...curWhere, ...scope },
          select: { id: true, waiterId: true, userId: true, total: true, discount: true, tip: true, tableId: true, createdAt: true },
        }),
        this.prisma.sale.findMany({
          where: { tenantId, status: { in: ["refunded", "partially_refunded", "voided"] }, ...curWhere, ...scope },
          select: { id: true, waiterId: true, userId: true, status: true },
        }),
        this.prisma.sale.findMany({
          where: { tenantId, status: "completed", ...prevWhere, ...scope },
          select: { id: true, waiterId: true, total: true },
        }),
        this.prisma.registerSession.findMany({
          where: { tenantId, openedAt: { gte: startD, lte: endD }, ...scope },
          select: { id: true, userId: true, isOpen: true, variance: true, openedAt: true, closedAt: true },
        }),
        this.prisma.kitchenOrder.findMany({
          where: { tenantId, createdAt: { gte: startD, lte: endD }, ...scope },
          select: { id: true, status: true, assignedTo: true, startedAt: true, completedAt: true, createdAt: true, estimatedPrepMinutes: true },
        }),
        this.prisma.tableActivity.findMany({
          where: { tenantId, createdAt: { gte: startD, lte: endD }, type: { in: ["seated", "order", "paid", "cleaning_started", "cleaning_done"] } },
          select: { tableId: true, type: true, createdAt: true, completedAt: true, waiterName: true, message: true },
          orderBy: { createdAt: "asc" },
        }),
      ]);

    const userNames = new Map(users.map((u) => [u.id, u.name]));
    const insights: Insight[] = [];

    this.buildWaiterInsights(insights, waiters, completed, refunded, prevCompleted, activities, tenantId);
    this.buildCashierInsights(insights, users, completed, refunded, sessions);
    this.buildKitchenInsights(insights, kitchenOrders, userNames);
    this.buildCleanerInsights(insights, activities);

    insights.sort((a, b) => (b.priority || 0) - (a.priority || 0));

    return {
      generatedAt: new Date().toISOString(),
      range: {
        startDate: startD.toISOString().slice(0, 10),
        endDate: endD.toISOString().slice(0, 10),
        days: Math.round(span / 86400000),
      },
      employees: {
        waiters: new Set(completed.filter((s) => s.waiterId).map((s) => s.waiterId)).size,
        cashiers: new Set(completed.filter((s) => s.userId).map((s) => s.userId)).size,
        kitchen: new Set(kitchenOrders.filter((o) => o.assignedTo).map((o) => o.assignedTo)).size,
        cleaners: new Set(activities.filter((a) => a.type === "cleaning_done" && (a.waiterName || a.message)).map((a) => a.waiterName || a.message || "")).size,
      },
      insights,
    };
  }

  private buildWaiterInsights(
    insights: Insight[],
    waiters: { id: string; name: string }[],
    completed: { id: string; waiterId: string | null; userId: string | null; total: number; discount: number; tip: number; tableId: string | null; createdAt: Date }[],
    refunded: { id: string; waiterId: string | null; userId: string | null; status: string }[],
    prevCompleted: { id: string; waiterId: string | null; total: number }[],
    activities: { tableId: string; type: string; createdAt: Date; completedAt: Date | null; waiterName: string | null; message: string | null }[],
    tenantId: string
  ) {
    const waiterNames = new Map(waiters.map((w) => [w.id, w.name]));
    const sales = new Map<string, { orders: number; revenue: number; tips: number; discounts: number; tables: Set<string> }>();
    for (const s of completed) {
      if (!s.waiterId) continue;
      const w = sales.get(s.waiterId) || { orders: 0, revenue: 0, tips: 0, discounts: 0, tables: new Set<string>() };
      w.orders += 1; w.revenue += s.total; w.tips += s.tip || 0; w.discounts += s.discount || 0;
      if (s.tableId) w.tables.add(s.tableId);
      sales.set(s.waiterId, w);
    }
    const prevRevenue = new Map<string, number>();
    for (const s of prevCompleted) if (s.waiterId) prevRevenue.set(s.waiterId, (prevRevenue.get(s.waiterId) || 0) + s.total);

    const rv = new Map<string, { refunds: number; voids: number }>();
    for (const s of refunded) {
      const who = s.waiterId || "";
      const r = rv.get(who) || { refunds: 0, voids: 0 };
      if (s.status === "voided") r.voids += 1; else r.refunds += 1;
      rv.set(who, r);
    }

    // service time: seated -> sale (per waiter)
    const seatedByTable = new Map<string, Date[]>();
    for (const a of activities) {
      if (a.type !== "seated") continue;
      const list = seatedByTable.get(a.tableId) || [];
      list.push(a.createdAt);
      seatedByTable.set(a.tableId, list);
    }
    const service = new Map<string, { total: number; count: number }>();
    for (const s of completed) {
      if (!s.waiterId || !s.tableId) continue;
      const seatin = seatedByTable.get(s.tableId) || [];
      let best: Date | null = null;
      for (const d of seatin) if (d <= s.createdAt && (!best || d > best)) best = d;
      if (best) {
        const mins = (s.createdAt.getTime() - best.getTime()) / 60000;
        if (mins >= 0 && mins < 600) {
          const c = service.get(s.waiterId) || { total: 0, count: 0 };
          c.total += mins; c.count += 1;
          service.set(s.waiterId, c);
        }
      }
    }

    const stats = waiters.map((w) => {
      const s = sales.get(w.id) || { orders: 0, revenue: 0, tips: 0, discounts: 0, tables: new Set<string>() };
      const r = rv.get(w.id) || { refunds: 0, voids: 0 };
      const sv = service.get(w.id) || { total: 0, count: 0 };
      return {
        id: w.id, name: w.name,
        orders: s.orders, revenue: s.revenue, tips: s.tips, discounts: s.discounts,
        tables: s.tables.size, prevRevenue: prevRevenue.get(w.id) || 0,
        refunds: r.refunds, voids: r.voids,
        avgServiceMin: sv.count ? round2(sv.total / sv.count) : 0, serviceCount: sv.count,
      };
    }).filter((w) => w.orders > 0 || w.refunds > 0 || w.voids > 0);

    const active = stats.filter((w) => w.orders > 0);
    if (active.length === 0) return;
    const peerAvgRev = active.reduce((s, w) => s + w.revenue, 0) / active.length;

    // top waiter
    const top = [...active].sort((a, b) => b.revenue - a.revenue)[0];
    if (top.orders >= 3 && top.revenue >= peerAvgRev) {
      const impact = impactOfMagnitude(top.revenue, 100000, 30000);
      insights.push({
        id: "top_waiter",
        type: "waiter",
        category: "operations",
        severity: "positive",
        title: `${top.name} leads waiter revenue`,
        body: `${top.name} brought in the most revenue this period.`,
        confidence: confidenceOf(top.orders),
        impact,
        priority: priorityOf(impact, "positive", confidenceOf(top.orders), 5),
        basis: `Based on ${top.orders} orders totalling ${round2(top.revenue).toLocaleString()} vs a ${round2(peerAvgRev).toLocaleString()} peer average`,
        recommendation: "Recognize top performers and feature them on the busiest shifts.",
        metrics: [
          { label: "Revenue", value: round2(top.revenue).toLocaleString() },
          { label: "Orders", value: String(top.orders) },
          { label: "Avg bill", value: round2(top.revenue / top.orders).toLocaleString() },
        ],
      });
    }

    // declining waiter
    const declining = active.filter((w) => w.prevRevenue >= 10000 && w.revenue <= w.prevRevenue * 0.5 && w.orders >= 3);
    if (declining.length > 0) {
      const d = [...declining].sort((a, b) => (b.prevRevenue - b.revenue) - (a.prevRevenue - a.revenue))[0];
      const dropPct = round2(((d.prevRevenue - d.revenue) / d.prevRevenue) * 100);
      const impact = dropPct > 50 ? "high" : "medium";
      insights.push({
        id: "declining_waiter",
        type: "waiter",
        category: "operations",
        severity: "warning",
        title: `${d.name} revenue declining`,
        body: `${d.name} is down ${dropPct}% versus the previous period (${round2(d.prevRevenue).toLocaleString()} to ${round2(d.revenue).toLocaleString()}).`,
        confidence: confidenceOf(d.orders),
        impact,
        priority: priorityOf(impact, "warning", confidenceOf(d.orders), 10),
        basis: `Based on ${d.orders} current orders vs prior-period revenue of ${round2(d.prevRevenue).toLocaleString()}`,
        recommendation: "Review shift assignments or check for changes in their tables/sections.",
        risk: "A continued slide for top earners directly reduces revenue.",
        metrics: [
          { label: "Drop", value: `${dropPct}%` },
          { label: "Now", value: round2(d.revenue).toLocaleString() },
          { label: "Before", value: round2(d.prevRevenue).toLocaleString() },
        ],
        items: declining.slice(0, 5).map((w) => ({
          label: w.name,
          value: `${round2(((w.prevRevenue - w.revenue) / w.prevRevenue) * 100)}%`,
          sub: `${round2(w.revenue).toLocaleString()} vs ${round2(w.prevRevenue).toLocaleString()}`,
        })),
      });
    }

    // high refund / void waiter
    const totalOrders = active.reduce((s, w) => s + w.orders, 0);
    const totalRV = active.reduce((s, w) => s + w.refunds + w.voids, 0);
    const peerRate = totalOrders ? totalRV / totalOrders : 0;
    const riskyRV = active.filter((w) => w.refunds + w.voids >= 3 && peerRate > 0 && (w.refunds + w.voids) / w.orders >= 1.5 * peerRate);
    if (riskyRV.length > 0) {
      const worst = [...riskyRV].sort((a, b) => (b.refunds + b.voids) - (a.refunds + a.voids))[0];
      const count = worst.refunds + worst.voids;
      const impact = count >= 5 ? "high" : "medium";
      insights.push({
        id: "high_void_refund_waiter",
        type: "waiter",
        category: "operations",
        severity: "warning",
        title: `${worst.name} has high refund/void activity`,
        body: `${worst.name} logged ${count} refund/void event${count > 1 ? "s" : ""} across ${worst.orders} orders (${round2((count / worst.orders) * 100)}%).`,
        confidence: confidenceOf(count * 2),
        impact,
        priority: priorityOf(impact, "warning", confidenceOf(count * 2), 10),
        basis: `Based on ${count} refund/void events across ${worst.orders} orders (peer rate ${round2(peerRate * 100)}%)`,
        recommendation: "Review order-entry errors or verify these transactions.",
        risk: "Repeated refunds/voids may signal training needs or process issues.",
        action: { label: "Manage Waiters", href: "/waiters" },
        metrics: [
          { label: "Refunds", value: String(worst.refunds) },
          { label: "Voids", value: String(worst.voids) },
          { label: "Rate", value: `${round2((count / worst.orders) * 100)}%` },
        ],
        items: riskyRV.slice(0, 5).map((w) => ({
          label: w.name,
          value: `${w.refunds + w.voids} r/v`,
          sub: `${round2(((w.refunds + w.voids) / w.orders) * 100)}% of orders`,
        })),
      });
    }

    // slow service waiter
    const withService = stats.filter((w) => w.serviceCount >= 1);
    if (withService.length > 0) {
      const peerAvgService = withService.reduce((s, w) => s + w.avgServiceMin, 0) / withService.length;
      const slow = active.filter((w) => w.orders >= 5 && w.avgServiceMin >= 25 && w.avgServiceMin >= 1.5 * peerAvgService);
      if (slow.length > 0) {
        const worst = [...slow].sort((a, b) => b.avgServiceMin - a.avgServiceMin)[0];
        insights.push({
          id: "slow_service_waiter",
          type: "waiter",
          category: "operations",
          severity: "warning",
          title: `${worst.name} service time above peer average`,
          body: `${worst.name} averages ${worst.avgServiceMin} minutes to serve tables vs a ${round2(peerAvgService)} minute peer average.`,
          confidence: confidenceOf(worst.serviceCount),
          impact: "low",
          priority: priorityOf("low", "warning", confidenceOf(worst.serviceCount), 5),
          basis: `Based on ${worst.serviceCount} measured seatings`,
          recommendation: "Look into table service flow or staffing during their shifts.",
          risk: "Long service times can reduce table turnover and revenue.",
          metrics: [
            { label: "Avg service", value: `${worst.avgServiceMin} min` },
            { label: "Peer avg", value: `${round2(peerAvgService)} min` },
            { label: "Orders", value: String(worst.orders) },
          ],
          items: slow.slice(0, 5).map((w) => ({
            label: w.name,
            value: `${w.avgServiceMin} min`,
            sub: `vs ${round2(peerAvgService)} min peer avg`,
          })),
        });
      }
    }
  }

  private buildCashierInsights(
    insights: Insight[],
    users: { id: string; name: string }[],
    completed: { id: string; waiterId: string | null; userId: string | null; total: number; discount: number; tip: number; tableId: string | null; createdAt: Date }[],
    refunded: { id: string; waiterId: string | null; userId: string | null; status: string }[],
    sessions: { id: string; userId: string | null; isOpen: boolean; variance: number | null; openedAt: Date; closedAt: Date | null }[]
  ) {
    const sales = new Map<string, { sales: number; revenue: number }>();
    for (const s of completed) {
      if (!s.userId) continue;
      const c = sales.get(s.userId) || { sales: 0, revenue: 0 };
      c.sales += 1; c.revenue += s.total;
      sales.set(s.userId, c);
    }
    const sessionMap = new Map<string, { shifts: number; closed: number; varSum: number }>();
    for (const sess of sessions) {
      if (!sess.userId) continue;
      const c = sessionMap.get(sess.userId) || { shifts: 0, closed: 0, varSum: 0 };
      c.shifts += 1;
      if (sess.closedAt && sess.variance != null) { c.closed += 1; c.varSum += Math.abs(sess.variance); }
      sessionMap.set(sess.userId, c);
    }

    const stats = users.map((u) => {
      const s = sales.get(u.id) || { sales: 0, revenue: 0 };
      const sess = sessionMap.get(u.id) || { shifts: 0, closed: 0, varSum: 0 };
      return {
        id: u.id, name: u.name, sales: s.sales, revenue: s.revenue,
        shifts: sess.shifts, closed: sess.closed, avgVariance: sess.closed ? sess.varSum / sess.closed : 0,
      };
    }).filter((c) => c.sales > 0 || c.shifts > 0);

    const active = stats.filter((c) => c.sales > 0);
    if (active.length === 0) return;

    const top = [...active].sort((a, b) => b.revenue - a.revenue)[0];
    if (top.sales >= 3) {
      const impact = impactOfMagnitude(top.revenue, 100000, 30000);
      insights.push({
        id: "top_cashier",
        type: "cashier",
        category: "operations",
        severity: "positive",
        title: `${top.name} leads cashier revenue`,
        body: `${top.name} processed the most revenue this period.`,
        confidence: confidenceOf(top.sales),
        impact,
        priority: priorityOf(impact, "positive", confidenceOf(top.sales), 5),
        basis: `Based on ${top.sales} transactions totalling ${round2(top.revenue).toLocaleString()}`,
        recommendation: "Recognize accuracy and speed on the till.",
        metrics: [
          { label: "Revenue", value: round2(top.revenue).toLocaleString() },
          { label: "Sales", value: String(top.sales) },
          { label: "Avg order", value: round2(top.revenue / top.sales).toLocaleString() },
        ],
      });
    }

    const varianceRisky = stats.filter((c) => c.closed >= 2 && c.avgVariance >= 10);
    if (varianceRisky.length > 0) {
      const worst = [...varianceRisky].sort((a, b) => b.avgVariance - a.avgVariance)[0];
      const impact = worst.avgVariance >= 50 ? "high" : "medium";
      insights.push({
        id: "high_variance_cashier",
        type: "cashier",
        category: "operations",
        severity: "warning",
        title: `${worst.name} has cash drawer variance`,
        body: `${worst.name}'s shifts average ${round2(worst.avgVariance)} in variance across ${worst.closed} closed shift${worst.closed > 1 ? "s" : ""}.`,
        confidence: confidenceOf(worst.closed * 2),
        impact,
        priority: priorityOf(impact, "warning", confidenceOf(worst.closed * 2), 10),
        basis: `Based on ${worst.closed} closed register sessions`,
        recommendation: "Review their register closes and provide cash-handling training.",
        risk: "Repeated drawer variance can indicate miscounts or procedural issues.",
        action: { label: "View Register Sessions", href: "/register-sessions" },
        metrics: [
          { label: "Avg variance", value: round2(worst.avgVariance).toLocaleString() },
          { label: "Closed shifts", value: String(worst.closed) },
        ],
        items: varianceRisky.slice(0, 5).map((c) => ({
          label: c.name,
          value: round2(c.avgVariance).toLocaleString(),
          sub: `${c.closed} shifts`,
        })),
      });
    }
  }

  private buildKitchenInsights(
    insights: Insight[],
    orders: { id: string; status: string; assignedTo: string | null; startedAt: Date | null; completedAt: Date | null; createdAt: Date; estimatedPrepMinutes: number | null }[],
    userNames: Map<string, string>
  ) {
    const byStaff = new Map<string, { orders: number; served: number; prepTotal: number; delayed: number }>();
    for (const o of orders) {
      if (!o.assignedTo) continue;
      const k = byStaff.get(o.assignedTo) || { orders: 0, served: 0, prepTotal: 0, delayed: 0 };
      k.orders += 1;
      if (o.status === "served") {
        k.served += 1;
        const prep = o.startedAt && o.completedAt
          ? (o.completedAt.getTime() - o.startedAt.getTime()) / 60000
          : o.completedAt ? (o.completedAt.getTime() - o.createdAt.getTime()) / 60000 : 0;
        k.prepTotal += prep;
        const expected = o.estimatedPrepMinutes ?? 30;
        if (prep > expected) k.delayed += 1;
      }
      byStaff.set(o.assignedTo, k);
    }

    const stats = [...byStaff.entries()].map(([uid, k]) => ({
      id: uid,
      name: userNames.get(uid) || uid,
      orders: k.orders,
      served: k.served,
      avgPrepMin: round2(k.served ? k.prepTotal / k.served : 0),
      delayed: k.delayed,
      delayRate: round2(k.served ? (k.delayed / k.served) * 100 : 0),
    })).filter((k) => k.orders > 0);

    if (stats.length === 0) return;

    const candidates = stats.filter((k) => k.served >= 5);
    if (candidates.length > 0) {
      const top = [...candidates].sort((a, b) => a.avgPrepMin - b.avgPrepMin)[0];
      const peerAvg = candidates.reduce((s, k) => s + k.avgPrepMin, 0) / candidates.length;
      if (top.avgPrepMin <= peerAvg) {
        insights.push({
          id: "top_kitchen",
          type: "kitchen",
          category: "operations",
          severity: "positive",
          title: `${top.name} leads kitchen speed`,
          body: `${top.name} has the fastest average prep at ${top.avgPrepMin} minutes per served order.`,
          confidence: confidenceOf(top.served),
          impact: "low",
          priority: priorityOf("low", "positive", confidenceOf(top.served), 5),
          basis: `Based on ${top.served} served orders across ${candidates.length} kitchen staff`,
          recommendation: "Use efficient prep routines as a benchmark for the kitchen.",
          metrics: [
            { label: "Avg prep", value: `${top.avgPrepMin} min` },
            { label: "Served", value: String(top.served) },
            { label: "Delayed", value: String(top.delayed) },
          ],
        });
      }
    }

    const risk = stats.filter((k) => k.delayed >= 5 && k.delayRate >= 30);
    if (risk.length > 0) {
      const worst = [...risk].sort((a, b) => b.delayRate - a.delayRate)[0];
      const impact = worst.delayRate >= 50 ? "high" : "medium";
      insights.push({
        id: "kitchen_delay_risk",
        type: "kitchen",
        category: "operations",
        severity: "warning",
        title: `${worst.name} has high ticket delays`,
        body: `${worst.name} was delayed on ${worst.delayed} of ${worst.served} served orders (${worst.delayRate}%).`,
        confidence: confidenceOf(worst.served),
        impact,
        priority: priorityOf(impact, "warning", confidenceOf(worst.served), 10),
        basis: `Based on ${worst.served} served orders against the prep estimate`,
        recommendation: "Investigate prep bottlenecks or redistribute tickets during peak times.",
        risk: "Delays lengthen table turnover and hurt the dining experience.",
        metrics: [
          { label: "Delayed", value: String(worst.delayed) },
          { label: "Delay rate", value: `${worst.delayRate}%` },
          { label: "Avg prep", value: `${worst.avgPrepMin} min` },
        ],
        items: risk.slice(0, 5).map((k) => ({
          label: k.name,
          value: `${k.delayRate}%`,
          sub: `${k.delayed}/${k.served} delayed`,
        })),
      });
    }
  }

  private buildCleanerInsights(
    insights: Insight[],
    activities: { tableId: string; type: string; createdAt: Date; completedAt: Date | null; waiterName: string | null; message: string | null }[]
  ) {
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
          else list.push({ start: a.createdAt, end: a.completedAt || a.createdAt, cleaner: a.waiterName || "Unassigned", tableId: a.tableId });
        } else {
          const list2 = tasks.get(a.tableId) || [];
          list2.push({ start: a.createdAt, end: a.completedAt || a.createdAt, cleaner: a.waiterName || "Unassigned", tableId: a.tableId });
          tasks.set(a.tableId, list2);
        }
      }
    }

    const map = new Map<string, { done: number; totalMin: number; tables: Set<string>; overdue: number; open: number }>();
    for (const list of tasks.values()) {
      for (const t of list) {
        const c = map.get(t.cleaner) || { done: 0, totalMin: 0, tables: new Set<string>(), overdue: 0, open: 0 };
        c.tables.add(t.tableId);
        if (t.end) {
          c.done += 1;
          c.totalMin += (t.end.getTime() - t.start.getTime()) / 60000;
        } else {
          c.open += 1;
          if ((new Date().getTime() - t.start.getTime()) / 60000 > 20) c.overdue += 1;
        }
        map.set(t.cleaner, c);
      }
    }

    const stats = [...map.entries()].map(([name, c]) => ({
      name,
      done: c.done,
      open: c.open,
      overdue: c.overdue,
      tables: c.tables.size,
      avgCleaningMin: round2(c.done ? c.totalMin / c.done : 0),
    })).filter((c) => c.done > 0 || c.open > 0);

    if (stats.length === 0) return;
    const active = stats.filter((c) => c.done > 0);
    if (active.length > 0) {
      const peerAvg = active.reduce((s, c) => s + c.avgCleaningMin, 0) / active.length;
      const top = [...active].sort((a, b) => b.done - a.done)[0];
      // Floor of 3 min so a single improbable sub-minute outlier cannot distort the peer benchmark.
      if (top.done >= 2 && top.avgCleaningMin <= Math.max(peerAvg, 3) * 1.5) {
        insights.push({
          id: "top_cleaner",
          type: "cleaner",
          category: "operations",
          severity: "positive",
          title: `${top.name} leads cleaning volume`,
          body: `${top.name} completed the most cleaning tasks (${top.done}) at ${top.avgCleaningMin} min average.`,
          confidence: confidenceOf(top.done * 2),
          impact: "low",
          priority: priorityOf("low", "positive", confidenceOf(top.done * 2), 5),
          basis: `Based on ${top.done} completed cleaning tasks`,
          recommendation: "Use their workflow as the benchmark for turnaround time.",
          metrics: [
            { label: "Tasks", value: String(top.done) },
            { label: "Avg clean", value: `${top.avgCleaningMin} min` },
            { label: "Tables", value: String(top.tables) },
          ],
        });
      }
    }

    const risk = stats.filter((c) => c.overdue >= 2);
    if (risk.length > 0) {
      const worst = [...risk].sort((a, b) => b.overdue - a.overdue)[0];
      insights.push({
        id: "cleaner_overdue",
        type: "cleaner",
        category: "operations",
        severity: "warning",
        title: `${worst.name} has overdue cleaning tasks`,
        body: `${worst.name} has ${worst.overdue} cleaning task${worst.overdue > 1 ? "s" : ""} left open beyond 20 minutes.`,
        confidence: confidenceOf(worst.overdue * 3),
        impact: "low",
        priority: priorityOf("low", "warning", confidenceOf(worst.overdue * 3), 10),
        basis: `Based on ${worst.overdue} open cleaning tasks exceeding 20 minutes`,
        recommendation: "Reassign or follow up on the open cleaning requests.",
        risk: "Slow cleaning reduces table availability during peak hours.",
        action: { label: "View Tables", href: "/tables" },
        metrics: [
          { label: "Overdue", value: String(worst.overdue) },
          { label: "Open", value: String(worst.open) },
          { label: "Completed", value: String(worst.done) },
        ],
        items: risk.slice(0, 5).map((c) => ({
          label: c.name,
          value: `${c.overdue} overdue`,
          sub: `${c.open} open total`,
        })),
      });
    }
  }

  private extractCleaner(message: string | null | undefined): string | null {
    if (!message) return null;
    const m = message.match(/assigned to (.+)$/i);
    return m ? m[1].trim() : null;
  }
}