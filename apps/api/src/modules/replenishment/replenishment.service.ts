import { Injectable, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { getProductOverrides } from "../../common/outlet.util";
import { PurchasingService } from "../purchasing/purchasing.service";
import { RfqService } from "../rfq/rfq.service";
import { PurchaseRequestsService } from "../purchase-requests/purchase-requests.service";
import { InventoryService } from "../inventory/inventory.service";
import type { Insight } from "../ai-insights/ai-insights.service";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** Deterministic confidence from an evidence sample size, capped at 95. */
function confidenceOf(n: number): number {
  if (n <= 0) return 0;
  if (n < 10) return Math.min(40, 30 + n);
  if (n < 50) return Math.min(70, 50 + Math.round((n - 10) / 2));
  if (n < 200) return Math.min(85, 70 + Math.round((n - 50) / 10));
  return 95;
}

function priorityOf(impact: "low" | "medium" | "high", severity: "positive" | "neutral" | "warning", confidence: number, urgency: number): number {
  const IMPACT_WEIGHT: Record<string, number> = { high: 40, medium: 25, low: 10 };
  const SEV_WEIGHT: Record<string, number> = { warning: 25, positive: 15, neutral: 10 };
  return Math.min(100, IMPACT_WEIGHT[impact] + SEV_WEIGHT[severity] + Math.round(confidence / 10) + urgency);
}

@Injectable()
export class ReplenishmentService {
  constructor(
    private prisma: PrismaService,
    private purchasingService: PurchasingService,
    private rfqService: RfqService,
    private prService: PurchaseRequestsService,
    private inventoryService: InventoryService,
  ) {}

  // ─── Plan ─────────────────────────────────────────────────
  async getPlan(tenantId: string, outletId?: string | null) {
    const windowDays = 30;
    const startD = new Date(Date.now() - windowDays * 86400000);

    const [products, saleItems, outlets, poItems, overrides] = await Promise.all([
      this.prisma.product.findMany({
        where: { tenantId, trackStock: true },
        select: {
          id: true, name: true, sku: true, stock: true, reorderLevel: true,
          targetStock: true, minimumOrderQty: true, orderMultiple: true,
          costPrice: true, sellingPrice: true,
          preferredSupplier: { select: { id: true, name: true } },
          category: { select: { name: true } },
        },
      }),
      this.prisma.saleItem.findMany({
        where: {
          sale: { tenantId, status: "completed", createdAt: { gte: startD } },
          productId: { not: null },
        },
        select: { productId: true, quantity: true, refundedQuantity: true, sale: { select: { outletId: true } } },
      }),
      this.prisma.outlet.findMany({ where: { tenantId }, select: { id: true, name: true, code: true } }),
      this.prisma.purchaseOrderItem.findMany({
        where: { purchaseOrder: { tenantId, status: { not: "cancelled" } } },
        select: { productId: true, unitCost: true, quantity: true, purchaseOrder: { select: { supplierId: true, sentAt: true, createdAt: true, receipts: { select: { createdAt: true }, orderBy: { createdAt: "asc" } } } } },
      }),
      outletId ? getProductOverrides(this.prisma, tenantId, outletId) : Promise.resolve({}),
    ]);

    const days = windowDays;
    const saleScope: { all: boolean; outletId?: string } = { all: !outletId };
    if (outletId) saleScope.outletId = outletId;

    // Net sales velocity per product (scoped to active outlet when set)
    const velocityByProduct = new Map<string, number>();
    // Per-outlet velocity for cross-outlet transfer suggestions
    const velocityByOutletProduct = new Map<string, Map<string, number>>();
    for (const si of saleItems) {
      if (saleScope.outletId && si.sale.outletId !== saleScope.outletId) continue;
      const net = si.quantity - si.refundedQuantity;
      velocityByProduct.set(si.productId!, (velocityByProduct.get(si.productId!) || 0) + net);
      const oid = si.sale.outletId || "none";
      if (!velocityByOutletProduct.has(oid)) velocityByOutletProduct.set(oid, new Map());
      const m = velocityByOutletProduct.get(oid)!;
      m.set(si.productId!, (m.get(si.productId!) || 0) + net);
    }

    // Last known unit cost per product
    const lastCost = new Map<string, number>();
    const costSum = new Map<string, { total: number; qty: number }>();
    for (const it of poItems) {
      if (!it.productId) continue;
      const c = costSum.get(it.productId) || { total: 0, qty: 0 };
      c.total += it.unitCost * it.quantity;
      c.qty += it.quantity;
      costSum.set(it.productId, c);
    }
    for (const [pid, c] of costSum) {
      if (c.qty > 0) lastCost.set(pid, c.total / c.qty);
    }

    // Supplier lead time: avg (first receipt - sent/created) per supplier
    const leadBySupplier = new Map<string, number[]>();
    for (const it of poItems) {
      const first = it.purchaseOrder.receipts[0]?.createdAt;
      if (!first) continue;
      const base = it.purchaseOrder.sentAt || it.purchaseOrder.createdAt;
      const d = (first.getTime() - base.getTime()) / 86400000;
      if (d >= 0 && d < 3650) {
        const arr = leadBySupplier.get(it.purchaseOrder.supplierId) || [];
        arr.push(d);
        leadBySupplier.set(it.purchaseOrder.supplierId, arr);
      }
    }

    // Per-outlet current stock
    const productOutlets = await this.prisma.productOutlet.findMany({
      where: { tenantId },
      select: { productId: true, outletId: true, stock: true },
    });
    const stockByOutletProduct = new Map<string, Map<string, number>>();
    for (const po of productOutlets) {
      if (!stockByOutletProduct.has(po.outletId)) stockByOutletProduct.set(po.outletId, new Map());
      stockByOutletProduct.get(po.outletId)!.set(po.productId, po.stock ?? 0);
    }

    const overridesMap = overrides as Record<string, { stock: number | null }>;

    // ── Suggestions ─────────────────────────────────────────
    const suggestions: any[] = [];
    for (const p of products) {
      const stock = outletId && overridesMap[p.id]?.stock != null ? overridesMap[p.id].stock! : p.stock;
      const net = velocityByProduct.get(p.id) || 0;
      const dailyRate = net / days;
      const daysLeft = dailyRate > 0 ? stock / dailyRate : null;

      const supplierLead = p.preferredSupplier
        ? (() => {
            const arr = leadBySupplier.get(p.preferredSupplier.id) || [];
            return arr.length ? round2(arr.reduce((a, b) => a + b, 0) / arr.length) : null;
          })()
        : null;

      // Target: explicit targetStock, else reorderLevel, else lead-time cover, else 14-day velocity
      let target = p.targetStock;
      if (target == null && p.reorderLevel != null) target = p.reorderLevel;
      if (target == null && supplierLead != null) target = Math.ceil(dailyRate * Math.max(1, supplierLead));
      if (target == null) target = Math.ceil(dailyRate * 14);

      let suggestedQty = Math.max(0, Math.ceil(target - stock));
      if (suggestedQty > 0 && p.minimumOrderQty && suggestedQty < p.minimumOrderQty) suggestedQty = p.minimumOrderQty;
      if (suggestedQty > 0 && p.orderMultiple && p.orderMultiple > 1) suggestedQty = Math.ceil(suggestedQty / p.orderMultiple) * p.orderMultiple;
      if (suggestedQty === 0 && (p.minimumOrderQty || stock <= 0)) suggestedQty = p.minimumOrderQty || 10;

      let level: "CRITICAL" | "HIGH" | "MEDIUM" | "OK" | "OVERSTOCK" = "OK";
      if (daysLeft != null && daysLeft <= 3) level = "CRITICAL";
      else if (daysLeft != null && daysLeft <= 7) level = "HIGH";
      else if (daysLeft != null && daysLeft <= 14) level = "MEDIUM";
      else if (daysLeft != null && daysLeft > 90) level = "OVERSTOCK";

      // Threshold-based triggers kick in even with no sales history yet.
      if (level === "OK") {
        if (p.reorderLevel != null && stock <= p.reorderLevel) level = stock <= Math.max(1, Math.floor((p.reorderLevel as number) / 2)) ? "CRITICAL" : "HIGH";
        else if (p.targetStock != null && stock < p.targetStock) level = "MEDIUM";
        else if (stock <= 0) level = "CRITICAL";
      }

      if (level === "OK" || level === "OVERSTOCK") continue;

      const unitCost = lastCost.get(p.id) ?? p.costPrice ?? 0;
      suggestions.push({
        productId: p.id,
        name: p.name,
        sku: p.sku,
        category: p.category?.name || null,
        stock,
        velocity: round2(dailyRate),
        daysLeft: daysLeft != null ? round2(daysLeft) : null,
        level,
        confidence: dailyRate > 0 ? this.confidenceOfSample(net) : 0,
        supplierId: p.preferredSupplier?.id || null,
        supplierName: p.preferredSupplier?.name || null,
        leadTimeDays: supplierLead,
        targetStock: target,
        suggestedQty,
        unitCost: round2(unitCost),
        orderValue: round2(suggestedQty * unitCost),
      });
    }
    suggestions.sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity));

    // ── Transfer opportunities (tenant-wide) ────────────────
    const transferOpportunities: any[] = [];
    if (!outletId && outlets.length > 1) {
      const outletName = new Map(outlets.map((o) => [o.id, o.name]));
      for (const p of products) {
        const perOutlet = outlets.map((o) => {
          const stock = stockByOutletProduct.get(o.id)?.get(p.id) ?? p.stock;
          const vOut = velocityByOutletProduct.get(o.id)?.get(p.id) || 0;
          const rate = vOut / days;
          return { outlet: o, stock, rate, days: rate > 0 ? stock / rate : Infinity };
        });
        const deficit = perOutlet.filter((x) => x.days <= 7 && x.stock > 0);
        const surplus = perOutlet.filter((x) => x.days > 30 && x.stock > 0);
        if (deficit.length === 0 || surplus.length === 0) continue;
        for (const d of deficit) {
          for (const s of surplus) {
            if (d.outlet.id === s.outlet.id) continue;
            const suggestedQty = Math.min(Math.ceil(d.stock), Math.floor((s.stock - Math.ceil(s.rate * 14)) * 0.8));
            if (suggestedQty <= 0) continue;
            transferOpportunities.push({
              productId: p.id,
              name: p.name,
              fromOutletId: s.outlet.id,
              fromOutletName: outletName.get(s.outlet.id) || s.outlet.name,
              toOutletId: d.outlet.id,
              toOutletName: outletName.get(d.outlet.id) || d.outlet.name,
              qty: suggestedQty,
              fromDays: round2(s.days),
              toDays: round2(d.days),
            });
          }
        }
      }
      transferOpportunities.sort((a, b) => a.toDays - b.toDays);
    }

    // ── Summary ─────────────────────────────────────────────
    const critical = suggestions.filter((s) => s.level === "CRITICAL").length;
    const high7d = suggestions.filter((s) => s.level === "CRITICAL" || s.level === "HIGH").length;
    const estimatedRequirement = suggestions.reduce((sum, s) => sum + s.orderValue, 0);

    const spendBySupplier = new Map<string, { name: string; value: number }>();
    for (const s of suggestions) {
      if (!s.supplierId) continue;
      const e = spendBySupplier.get(s.supplierId) || { name: s.supplierName, value: 0 };
      e.value += s.orderValue;
      spendBySupplier.set(s.supplierId, e);
    }
    const supplierShare = [...spendBySupplier.entries()]
      .map(([supplierId, e]) => ({ supplierId, supplierName: e.name, value: round2(e.value) }))
      .sort((a, b) => b.value - a.value);
    const totalShareValue = supplierShare.reduce((s, x) => s + x.value, 0);

    const summary = {
      products: suggestions.length,
      critical,
      atRisk7d: high7d,
      estimatedRequirement30d: round2(estimatedRequirement),
      transferOpportunities: transferOpportunities.length,
      suppliersInvolved: supplierShare.length,
    };

    // ── AI Purchasing Planner (deterministic, real data) ────
    const insights: Insight[] = [];
    const cat = "purchasing" as const;

    // 1. Stockout window
    if (suggestions.length > 0) {
      insights.push({
        id: "replenishment-stockout-window",
        type: "reorder",
        category: cat,
        severity: critical > 0 ? "warning" : "neutral",
        title: `${suggestions.length} product${suggestions.length > 1 ? "s" : ""} need restocking`,
        body: `${high7d} will stock out within 7 days at the current sales pace${critical > 0 ? ` — ${critical} critical (≤3 days)` : ""}.`,
        confidence: confidenceOf(suggestions.reduce((sum, s) => sum + s.velocity * 30, 0)),
        impact: high7d >= 5 ? "high" : high7d >= 2 ? "medium" : "low",
        priority: priorityOf(high7d >= 5 ? "high" : high7d >= 2 ? "medium" : "low", critical > 0 ? "warning" : "neutral", confidenceOf(suggestions.length), critical > 0 ? 30 : 15),
        recommendation: "Create purchase requests or launch an RFQ for the flagged items before stock hits zero.",
        risk: "Stockouts lose sales and push guests to alternatives.",
        basis: `Days left = current stock ÷ daily net sales (30-day window, net of refunds)`,
        action: { label: "Create PR", href: "/purchasing/replenishment" },
        metrics: [
          { label: "At risk (≤7d)", value: String(high7d) },
          { label: "Critical (≤3d)", value: String(critical) },
        ],
        items: suggestions.slice(0, 5).map((s) => ({
          label: s.name,
          value: `≈${s.daysLeft}d left`,
          sub: `${s.level} · rec. ${s.suggestedQty} units${s.supplierName ? ` · ${s.supplierName}` : ""}`,
        })),
      });
    }

    // 2. Estimated requirement
    if (estimatedRequirement > 0) {
      insights.push({
        id: "replenishment-requirement",
        type: "reorder",
        category: cat,
        severity: "neutral",
        title: "Estimated purchasing requirement",
        body: `Restocking the flagged items is estimated to cost about ${this.money(estimatedRequirement)} at last known unit costs.`,
        confidence: confidenceOf(suggestions.reduce((sum, s) => sum + s.unitCost * 10, 0)),
        impact: "medium",
        priority: priorityOf("medium", "neutral", confidenceOf(suggestions.length), 10),
        recommendation: "Use this estimate to plan cash flow and consolidate orders by supplier.",
        basis: `Sum of suggestedQty × last-known unit cost (or product cost price) across ${suggestions.length} product(s)`,
        metrics: [
          { label: "Est. requirement", value: this.money(estimatedRequirement) },
          { label: "Suppliers", value: String(supplierShare.length) },
        ],
      });
    }

    // 3. Supplier share of upcoming spend
    if (supplierShare.length > 0) {
      const top = supplierShare[0];
      const share = totalShareValue > 0 ? top.value / totalShareValue : 0;
      insights.push({
        id: "replenishment-supplier-share",
        type: "spend_concentration",
        category: cat,
        severity: share >= 0.6 ? "warning" : "neutral",
        title: `${top.supplierName} holds ${Math.round(share * 100)}% of upcoming spend`,
        body: `Of the ${this.money(totalShareValue)} planned, ${top.supplierName} would receive ${this.money(top.value)}.`,
        confidence: confidenceOf(supplierShare.length * 3),
        impact: share >= 0.6 ? "medium" : "low",
        priority: priorityOf(share >= 0.6 ? "medium" : "low", share >= 0.6 ? "warning" : "neutral", confidenceOf(supplierShare.length), share >= 0.6 ? 15 : 5),
        recommendation: share >= 0.6
          ? "Consider quoting the concentrated items to a second supplier to keep leverage."
          : "Spend is reasonably spread across suppliers.",
        risk: "A single supplier holding most upcoming spend is a concentration risk.",
        basis: `Share of planned ${this.money(totalShareValue)} spend per preferred supplier`,
        action: { label: "View Suppliers", href: "/suppliers" },
        items: supplierShare.slice(0, 5).map((s) => ({
          label: s.supplierName,
          value: totalShareValue > 0 ? `${Math.round((s.value / totalShareValue) * 100)}%` : "0%",
          sub: this.money(s.value),
        })),
      });
    }

    // 4. Transfer-first guidance
    if (transferOpportunities.length > 0) {
      const items = transferOpportunities.reduce((m: Record<string, number>, o) => {
        m[o.productId] = Math.max(m[o.productId] || 0, o.qty);
        return m;
      }, {});
      insights.push({
        id: "replenishment-transfer-first",
        type: "reorder",
        category: cat,
        severity: "neutral",
        title: `${transferOpportunities.length} cross-outlet transfers suggested`,
        body: `Move stock from outlets with surplus to outlets running low before buying more. Covers ${Object.keys(items).length} product(s).`,
        confidence: confidenceOf(transferOpportunities.length * 2),
        impact: "low",
        priority: priorityOf("low", "neutral", confidenceOf(transferOpportunities.length), 5),
        recommendation: "Execute the suggested transfers first, then purchase only the remaining gap.",
        basis: `Surplus outlet has >30 days stock; deficit has ≤7 days at its own sales pace`,
        action: { label: "Review Transfers", href: "/inventory?tab=transfers" },
        items: transferOpportunities.slice(0, 5).map((o) => ({
          label: o.name,
          value: `${o.qty} units`,
          sub: `${o.fromOutletName} → ${o.toOutletName} (${o.fromDays}d → ${o.toDays}d)`,
        })),
      });
    }

    insights.sort((a, b) => (b.priority || 0) - (a.priority || 0));

    return {
      generatedAt: new Date().toISOString(),
      windowDays: days,
      outlet: outletId ? outlets.find((o) => o.id === outletId)?.name || outletId : null,
      outlets: outlets.length,
      summary,
      suggestions,
      transferOpportunities,
      supplierShare,
      insights,
    };
  }

  // ─── One-click actions ────────────────────────────────────
  async generatePR(tenantId: string, outletId: string | null | undefined, items: { productId: string; quantity: number; currentStock?: number }[]) {
    if (!items?.length) throw new BadRequestException("At least one item is required");
    return this.prService.createFromSuggestions(tenantId, outletId, items);
  }

  async generateRFQ(tenantId: string, outletId: string | null | undefined, items: { productId: string; quantity: number }[], title?: string) {
    if (!items?.length) throw new BadRequestException("At least one item is required");
    const ids = items.map((i) => i.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids }, tenantId },
      select: { id: true, preferredSupplierId: true },
    });
    const supplierIds = Array.from(new Set(products.map((p) => p.preferredSupplierId).filter(Boolean) as string[]));
    if (supplierIds.length === 0) throw new BadRequestException("No preferred supplier is set for these items; set one before generating an RFQ");
    return this.rfqService.create(tenantId, outletId ?? undefined, {
      title: title?.trim() || `Replenishment RFQ — ${new Date().toISOString().slice(0, 10)}`,
      items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
      supplierIds,
    });
  }

  async generatePO(tenantId: string, outletId: string | null | undefined, items: { productId: string; quantity: number; unitCost?: number }[], supplierId?: string) {
    if (!items?.length) throw new BadRequestException("At least one item is required");
    const ids = items.map((i) => i.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids }, tenantId },
      select: { id: true, costPrice: true, preferredSupplierId: true },
    });
    const productById = new Map(products.map((p) => [p.id, p]));

    // Last known unit cost per product
    const poItems = await this.prisma.purchaseOrderItem.findMany({
      where: { purchaseOrder: { tenantId, status: { not: "cancelled" } }, productId: { in: ids } },
      select: { productId: true, unitCost: true, quantity: true },
    });
    const costSum = new Map<string, { total: number; qty: number }>();
    for (const it of poItems) {
      if (!it.productId) continue;
      const c = costSum.get(it.productId) || { total: 0, qty: 0 };
      c.total += it.unitCost * it.quantity;
      c.qty += it.quantity;
      costSum.set(it.productId, c);
    }
    const lastCost = new Map<string, number>();
    for (const [pid, c] of costSum) if (c.qty > 0) lastCost.set(pid, c.total / c.qty);

    const resolvedSupplierId = supplierId || productById.get(items[0].productId)?.preferredSupplierId;
    if (!resolvedSupplierId) throw new BadRequestException("No supplier selected and the items have no preferred supplier");

    return this.purchasingService.createPO(
      tenantId,
      {
        supplierId: resolvedSupplierId,
        notes: "Generated by the replenishment planner",
        items: items.map((i) => ({
          productId: i.productId,
          quantity: i.quantity,
          unitCost: i.unitCost ?? lastCost.get(i.productId) ?? productById.get(i.productId)?.costPrice ?? 0,
        })),
      },
      outletId ?? undefined,
    );
  }

  async generateTransfer(tenantId: string, data: { fromOutletId: string; toOutletId: string; items: { productId: string; quantity: number }[]; notes?: string }) {
    if (!data.fromOutletId || !data.toOutletId) throw new BadRequestException("Source and destination outlets are required");
    if (data.fromOutletId === data.toOutletId) throw new BadRequestException("Source and destination outlets must differ");
    if (!data.items?.length) throw new BadRequestException("At least one item is required");
    return this.inventoryService.createTransfer(tenantId, {
      sourceOutletId: data.fromOutletId,
      destOutletId: data.toOutletId,
      items: data.items,
      notes: data.notes,
    });
  }

  private confidenceOfSample(n: number): number {
    return confidenceOf(n);
  }

  private money(n: number): string {
    const v = Math.round(n);
    return `MVR ${v.toLocaleString("en-US")}`;
  }
}