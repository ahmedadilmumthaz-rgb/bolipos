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

@Injectable()
export class InventoryAdvisorProvider {
  constructor(private prisma: PrismaService) {}

  async generate(tenantId: string, outletId?: string, _startDate?: string, _endDate?: string) {
    const windowDays = 30;
    const startD = new Date(Date.now() - windowDays * 86400000);

    const [products, saleItems, outlets, pendingTransfers] = await Promise.all([
      this.prisma.product.findMany({
        where: { tenantId, trackStock: true },
        select: {
          id: true, name: true, stock: true, reorderLevel: true, targetStock: true,
          minimumOrderQty: true, orderMultiple: true, costPrice: true, sellingPrice: true,
          category: { select: { name: true } },
          productOutlets: { where: outletId ? { outletId } : {}, select: { outletId: true, stock: true } },
        },
      }),
      this.prisma.saleItem.findMany({
        where: {
          sale: { tenantId, status: "completed", createdAt: { gte: startD }, ...(outletId ? { outletId } : {}) },
        },
        select: { productId: true, quantity: true, refundedQuantity: true },
      }),
      this.prisma.outlet.findMany({ where: { tenantId }, select: { id: true, name: true } }),
      this.prisma.stockTransfer.findMany({
        where: { tenantId, status: "pending" },
        select: { id: true, transferNumber: true, sourceOutletId: true, destOutletId: true, items: { select: { productId: true, quantity: true } } },
      }),
    ]);

    const days = windowDays;
    const velocity = new Map<string, number>();
    for (const si of saleItems) {
      if (!si.productId) continue;
      const net = si.quantity - si.refundedQuantity;
      velocity.set(si.productId, (velocity.get(si.productId) || 0) + net);
    }

    const productRows = new Map<string, { name: string; stock: number; dailyRate: number; daysLeft: number | null; level: string | null; units: number; category: string | null; reorderLevel: number | null; targetStock: number | null }>();
    for (const p of products) {
      const stock = outletId && p.productOutlets.length > 0 ? p.productOutlets[0].stock ?? p.stock : p.stock;
      if (stock == null) continue;
      const units = velocity.get(p.id) || 0;
      const dailyRate = units / days;
      const daysLeft = dailyRate > 0 ? stock / dailyRate : null;
      const level = daysLeft == null ? null : daysLeft <= 3 ? "CRITICAL" : daysLeft <= 7 ? "HIGH" : daysLeft <= 14 ? "MEDIUM" : daysLeft > 90 ? "OVERSTOCK" : null;
      productRows.set(p.id, {
        name: p.name, stock, dailyRate: round2(dailyRate), daysLeft: daysLeft != null ? round2(daysLeft) : null,
        level, units, category: p.category?.name || null, reorderLevel: p.reorderLevel, targetStock: p.targetStock,
      });
    }

    const insights: Insight[] = [];
    const cat = "inventory" as const;

    // ── 1. Stockout prediction ────────────────────────────
    const atRisk = [...productRows.values()].filter((r) => r.level === "CRITICAL" || r.level === "HIGH" || r.level === "MEDIUM");
    atRisk.sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity));
    if (atRisk.length > 0) {
      const critical = atRisk.filter((r) => r.level === "CRITICAL").length;
      const high = atRisk.filter((r) => r.level === "HIGH").length;
      const conf = confidenceOf(atRisk.reduce((s, r) => s + r.units, 0));
      const urgency = critical > 0 ? 30 : high > 0 ? 20 : 10;
      insights.push({
        id: "inventory-stockout",
        type: "stockout_prediction",
        category: cat,
        severity: critical > 0 ? "warning" : "neutral",
        title: `${atRisk.length} product${atRisk.length > 1 ? "s" : ""} at stockout risk`,
        body: `${critical} critical, ${high} high, and ${atRisk.length - critical - high} medium products are projected to run out within 14 days at current velocity.`,
        confidence: conf,
        impact: impactOfMagnitude(atRisk.length / Math.max(1, products.length), 0.3, 0.15),
        priority: priorityOf(impactOfMagnitude(atRisk.length / Math.max(1, products.length), 0.3, 0.15), critical > 0 ? "warning" : "neutral", conf, urgency),
        recommendation: critical > 0
          ? "Place an urgent purchase order or transfer stock from another outlet for the critical items."
          : "Add the flagged items to your next purchase order or schedule a transfer before they run dry.",
        risk: "Stockouts lose sales and push customers to substitutes.",
        basis: `Days left = current stock ÷ daily net sales over the last ${days} days`,
        action: { label: "View Forecast", href: "/inventory?tab=forecast" },
        metrics: [
          { label: "Critical", value: String(critical) },
          { label: "High", value: String(high) },
          { label: "Medium", value: String(atRisk.length - critical - high) },
        ],
        items: atRisk.slice(0, 6).map((r) => ({
          label: r.name,
          value: `≈${r.daysLeft}d left`,
          sub: `${r.level} · ${r.stock} in stock · ${r.dailyRate}/day${r.category ? ` · ${r.category}` : ""}`,
        })),
      });
    }

    // ── 2. Overstock detection ────────────────────────────
    const overstock = [...productRows.values()].filter((r) => r.level === "OVERSTOCK");
    overstock.sort((a, b) => (b.daysLeft ?? 0) - (a.daysLeft ?? 0));
    if (overstock.length > 0) {
      const conf = confidenceOf(overstock.reduce((s, r) => s + r.units, 0));
      insights.push({
        id: "inventory-overstock",
        type: "overstock_detection",
        category: cat,
        severity: "neutral",
        title: `${overstock.length} product${overstock.length > 1 ? "s" : ""} carrying excess stock`,
        body: "These products hold more than 90 days of stock at the current sales pace — capital is sitting on the shelf.",
        confidence: conf,
        impact: impactOfMagnitude(overstock.length / Math.max(1, products.length), 0.4, 0.25),
        priority: priorityOf(impactOfMagnitude(overstock.length / Math.max(1, products.length), 0.4, 0.25), "neutral", conf, 5),
        recommendation: "Stop ordering these items and consider a transfer to another outlet, promotion, or supplier return.",
        risk: "Excess stock ties up cash and increases waste and expiry risk.",
        basis: `Overstock = more than 90 days of cover at current velocity`,
        action: { label: "View Forecast", href: "/inventory?tab=forecast" },
        metrics: [{ label: "Overstocked", value: String(overstock.length) }, { label: "Cover", value: `>90 days` }],
        items: overstock.slice(0, 6).map((r) => ({
          label: r.name,
          value: `${r.daysLeft != null ? Math.round(r.daysLeft) : "—"} days`,
          sub: `${r.stock} in stock · ${r.dailyRate}/day`,
        })),
      });
    }

    // ── 3. Cross-outlet transfer opportunities ────────────
    if (outlets.length > 1) {
      const opportunities = await this.findTransferOpportunities(tenantId, products, velocity, days, outlets, pendingTransfers);
      if (opportunities.length > 0) {
        const conf = confidenceOf(opportunities.reduce((s, o) => s + o.qty, 0));
        insights.push({
          id: "inventory-transfer-opportunity",
          type: "transfer_opportunity",
          category: cat,
          severity: "neutral",
          title: `${opportunities.length} cross-outlet transfer${opportunities.length > 1 ? "s" : ""} worth considering`,
          body: "Stock sits idle at one outlet while another is projected to run low. A transfer balances both without new purchases.",
          confidence: conf,
          impact: impactOfMagnitude(opportunities.length / Math.max(1, products.length), 0.3, 0.15),
          priority: priorityOf(impactOfMagnitude(opportunities.length / Math.max(1, products.length), 0.3, 0.15), "neutral", conf, 10),
          recommendation: "Create a transfer for the suggested quantities to level stock across outlets.",
          risk: "Unbalanced stock means one outlet wastes while another risks a stockout.",
          basis: `Surplus outlet (>30 days cover) feeding a deficit outlet (≤14 days cover)`,
          action: { label: "Create Transfer", href: "/inventory?tab=transfers" },
          items: opportunities.slice(0, 6).map((o) => ({
            label: o.name,
            value: `${o.qty} units`,
            sub: `${o.fromOutletName} (${o.fromDays}d) → ${o.toOutletName} (${o.toDays}d)`,
          })),
        });
      }
    }

    insights.sort((a, b) => (b.priority || 0) - (a.priority || 0));

    return {
      generatedAt: new Date().toISOString(),
      range: {
        startDate: startD.toISOString().slice(0, 10),
        endDate: new Date().toISOString().slice(0, 10),
        days,
      },
      insights,
    };
  }

  /** Cross-outlet surplus→deficit suggestions, excluding products already on a pending transfer. */
  private async findTransferOpportunities(
    tenantId: string,
    products: { id: string; name: string; stock: number }[],
    velocity: Map<string, number>,
    days: number,
    outlets: { id: string; name: string }[],
    pendingTransfers: { items: { productId: string; quantity: number }[] }[]
  ): Promise<{ name: string; qty: number; fromOutletName: string; toOutletName: string; fromDays: number; toDays: number }[]> {
    const outletName = new Map(outlets.map((o) => [o.id, o.name]));
    const productName = new Map(products.map((p) => [p.id, p.name]));
    const productOutlets = await this.prisma.productOutlet.findMany({
      where: { tenantId },
      select: { productId: true, outletId: true, stock: true },
    });
    const stockByOutlet = new Map<string, Map<string, number>>();
    for (const po of productOutlets) {
      if (!stockByOutlet.has(po.outletId)) stockByOutlet.set(po.outletId, new Map());
      stockByOutlet.get(po.outletId)!.set(po.productId, po.stock ?? 0);
    }
    // Products already inbound on a pending transfer shouldn't be re-suggested
    const inbound = new Set<string>();
    for (const t of pendingTransfers) {
      for (const it of t.items) inbound.add(it.productId);
    }

    const baseStock = new Map(products.map((p) => [p.id, p.stock]));
    const opportunities: { name: string; qty: number; fromOutletName: string; toOutletName: string; fromDays: number; toDays: number }[] = [];
    for (const p of products) {
      if (inbound.has(p.id)) continue;
      const perOutlet = outlets.map((o) => {
        const stock = stockByOutlet.get(o.id)?.get(p.id) ?? baseStock.get(p.id) ?? p.stock;
        return { outlet: o, stock };
      });
      // Per-outlet velocity from sale items grouped by outlet
      const v = velocity.get(p.id) || 0;
      const sharedRate = v / days;
      const deficit = perOutlet.filter((x) => x.stock > 0 && sharedRate > 0 && x.stock / sharedRate <= 14);
      const surplus = perOutlet.filter((x) => x.stock > 0 && sharedRate > 0 && x.stock / sharedRate > 30);
      for (const d of deficit) {
        for (const s of surplus) {
          if (d.outlet.id === s.outlet.id) continue;
          const suggestedQty = Math.min(Math.ceil(d.stock / 2), Math.floor((s.stock - Math.ceil(sharedRate * 14)) * 0.8));
          if (suggestedQty <= 0) continue;
          opportunities.push({
            name: productName.get(p.id) || p.id,
            qty: suggestedQty,
            fromOutletName: outletName.get(s.outlet.id) || s.outlet.name,
            toOutletName: outletName.get(d.outlet.id) || d.outlet.name,
            fromDays: round2(s.stock / sharedRate),
            toDays: round2(d.stock / sharedRate),
          });
        }
      }
    }
    opportunities.sort((a, b) => a.toDays - b.toDays);
    return opportunities;
  }
}