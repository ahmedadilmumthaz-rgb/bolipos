import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { Insight } from "./ai-insights.service";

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

function impactOfMagnitude(share: number, thresholdHigh: number, thresholdMed: number): "low" | "medium" | "high" {
  if (share > thresholdHigh) return "high";
  if (share > thresholdMed) return "medium";
  return "low";
}

const SEV_WEIGHT: Record<string, number> = { warning: 25, positive: 15, neutral: 10 };
const IMPACT_WEIGHT: Record<string, number> = { high: 40, medium: 25, low: 10 };

function priorityOf(impact: "low" | "medium" | "high", severity: "positive" | "neutral" | "warning", confidence: number, urgency: number): number {
  return Math.min(100, IMPACT_WEIGHT[impact] + SEV_WEIGHT[severity] + Math.round(confidence / 10) + urgency);
}

function leadScore(avgLeadDays: number | null): number {
  if (avgLeadDays == null) return 100;
  return clamp(100 - avgLeadDays * 10, 0, 100);
}

function fillScore(fillRate: number): number {
  return clamp(fillRate, 0, 100);
}

function returnScore(returnRate: number): number {
  return clamp(100 - returnRate * 2, 0, 100);
}

@Injectable()
export class PurchasingAdvisorProvider {
  constructor(private prisma: PrismaService) {}

  async generate(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const endD = endDate ? new Date(endDate + "T23:59:59.999Z") : new Date();
    const startD = startDate
      ? new Date(startDate + "T00:00:00.000Z")
      : new Date(endD.getTime() - 29 * 86400000);
    const span = endD.getTime() - startD.getTime() + 1;
    const prevEnd = new Date(startD.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - span + 1);

    const scope = outletId ? { outletId } : {};
    const curWhere: any = { tenantId, createdAt: { gte: startD, lte: endD }, ...scope };
    const prevWhere: any = { tenantId, createdAt: { gte: prevStart, lte: prevEnd }, ...scope };

    const [suppliers, pos, poItemsPrev, creditNotes, products, saleItems] =
      await Promise.all([
        this.prisma.supplier.findMany({
          where: { tenantId },
          select: { id: true, name: true, rating: true, isActive: true },
        }),
        this.prisma.purchaseOrder.findMany({
          where: { tenantId, status: { not: "cancelled" }, createdAt: { gte: startD, lte: endD }, ...scope },
          select: {
            id: true,
            supplierId: true,
            total: true,
            sentAt: true,
            createdAt: true,
            items: { select: { productId: true, quantity: true, receivedQuantity: true, returnedQuantity: true, unitCost: true } },
            receipts: { select: { createdAt: true }, orderBy: { createdAt: "asc" } },
          },
        }),
        this.prisma.purchaseOrderItem.findMany({
          where: { purchaseOrder: { tenantId, status: { not: "cancelled" }, createdAt: { gte: prevStart, lte: prevEnd }, ...scope } },
          select: { productId: true, unitCost: true, quantity: true, purchaseOrder: { select: { supplierId: true, createdAt: true } } },
        }),
        this.prisma.supplierCreditNote.findMany({
          where: { tenantId, status: "pending" },
          select: {
            supplierId: true,
            amount: true,
            issuedDate: true,
            applications: { select: { amountApplied: true } },
          },
        }),
        this.prisma.product.findMany({
          where: { tenantId, trackStock: true },
          select: {
            id: true,
            name: true,
            stock: true,
            reorderLevel: true,
            targetStock: true,
            categoryId: true,
            preferredSupplier: { select: { id: true, name: true } },
            productOutlets: {
              where: outletId ? { outletId } : {},
              select: { stock: true },
            },
          },
        }),
        this.prisma.saleItem.findMany({
          where: {
            sale: { tenantId, status: "completed", createdAt: { gte: startD, lte: endD }, ...scope },
          },
          select: { productId: true, quantity: true, refundedQuantity: true },
        }),
      ]);

    const supplierNames = new Map(suppliers.map((s) => [s.id, s.name]));

    // ── Supplier-level metrics (current window) ─────────────────────────
    const stats = new Map<
      string,
      { poCount: number; spend: number; ordered: number; received: number; returned: number; leadDays: number[]; itemCount: number }
    >();
    for (const po of pos) {
      const s = stats.get(po.supplierId) || { poCount: 0, spend: 0, ordered: 0, received: 0, returned: 0, leadDays: [] as number[], itemCount: 0 };
      s.poCount += 1;
      s.spend += po.total || 0;
      const firstReceipt = po.receipts[0]?.createdAt;
      if (firstReceipt) {
        const base = po.sentAt || po.createdAt;
        const days = (firstReceipt.getTime() - base.getTime()) / 86400000;
        if (days >= 0 && days < 3650) s.leadDays.push(days);
      }
      for (const it of po.items) {
        s.ordered += it.quantity;
        s.received += it.receivedQuantity;
        s.returned += it.returnedQuantity;
        s.itemCount += 1;
      }
      stats.set(po.supplierId, s);
    }

    // ── Sole-source dependence across all history ───────────────────────
    const poItemsAll = await this.prisma.purchaseOrderItem.findMany({
      where: { purchaseOrder: { tenantId, status: { not: "cancelled" } } },
      select: { productId: true, purchaseOrder: { select: { supplierId: true } } },
    });
    const productSuppliers = new Map<string, Set<string>>();
    for (const it of poItemsAll) {
      const pid = it.productId;
      if (!pid) continue;
      if (!productSuppliers.has(pid)) productSuppliers.set(pid, new Set());
      productSuppliers.get(pid)!.add(it.purchaseOrder.supplierId);
    }
    const soleSourceCount = new Map<string, number>();
    const soleSourceProducts = new Map<string, string[]>();
    for (const [pid, supSet] of productSuppliers) {
      if (supSet.size === 1) {
        const sid = [...supSet][0];
        soleSourceCount.set(sid, (soleSourceCount.get(sid) || 0) + 1);
        const list = soleSourceProducts.get(sid) || [];
        if (list.length < 5) list.push(pid);
        soleSourceProducts.set(sid, list);
      }
    }

    // ── Price increase: current window avg vs prior window avg ──────────
    const curCosts = new Map<string, { total: number; qty: number }>();
    for (const po of pos) {
      for (const it of po.items) {
        if (!it.productId) continue;
        const c = curCosts.get(it.productId) || { total: 0, qty: 0 };
        c.total += it.unitCost * it.quantity;
        c.qty += it.quantity;
        curCosts.set(it.productId, c);
      }
    }
    const prevCosts = new Map<string, { total: number; qty: number }>();
    for (const it of poItemsPrev) {
      if (!it.productId) continue;
      const c = prevCosts.get(it.productId) || { total: 0, qty: 0 };
      c.total += it.unitCost * it.quantity;
      c.qty += it.quantity;
      prevCosts.set(it.productId, c);
    }
    const priceHikes: { productId: string; prevAvg: number; curAvg: number; pct: number; annualExtra: number }[] = [];
    for (const [pid, cur] of curCosts) {
      const prev = prevCosts.get(pid);
      if (!prev || prev.qty <= 0 || cur.qty <= 0) continue;
      const prevAvg = prev.total / prev.qty;
      const curAvg = cur.total / cur.qty;
      if (curAvg >= prevAvg * 1.1) {
        const dailyRate = cur.qty / Math.max(1, span / 86400000);
        priceHikes.push({
          productId: pid,
          prevAvg: round2(prevAvg),
          curAvg: round2(curAvg),
          pct: round2((curAvg / prevAvg - 1) * 100),
          annualExtra: round2((curAvg - prevAvg) * dailyRate * 365),
        });
      }
    }
    priceHikes.sort((a, b) => b.annualExtra - a.annualExtra);

    // ── Spending concentration ──────────────────────────────────────────
    let totalSpend = 0;
    for (const s of stats.values()) totalSpend += s.spend;
    const spendBySupplier = [...stats.entries()]
      .map(([sid, s]) => ({ supplierId: sid, spend: s.spend }))
      .sort((a, b) => b.spend - a.spend);

    // ── Credit recovery ─────────────────────────────────────────────────
    const creditBySupplier = new Map<string, { available: number; count: number; oldestDays: number }>();
    for (const cn of creditNotes) {
      const applied = cn.applications.reduce((sum, a) => sum + a.amountApplied, 0);
      const available = cn.amount - applied;
      if (available <= 0) continue;
      const ageDays = (endD.getTime() - cn.issuedDate.getTime()) / 86400000;
      const c = creditBySupplier.get(cn.supplierId) || { available: 0, count: 0, oldestDays: 0 };
      c.available = round2(c.available + available);
      c.count += 1;
      c.oldestDays = Math.max(c.oldestDays, Math.round(ageDays));
      creditBySupplier.set(cn.supplierId, c);
    }

    // ── Reorder intelligence ────────────────────────────────────────────
    const velocity = new Map<string, number>();
    for (const si of saleItems) {
      if (!si.productId) continue;
      const net = si.quantity - si.refundedQuantity;
      velocity.set(si.productId, (velocity.get(si.productId) || 0) + net);
    }
    const days = Math.max(1, span / 86400000);
    const productNames = new Map<string, string>();
    for (const p of products) productNames.set(p.id, p.name);
    const reorderItems: { name: string; stock: number; rate: number; daysLeft: number; suggest: number; supplier: string | null }[] = [];
    for (const p of products) {
      const stock = p.productOutlets.length > 0 ? p.productOutlets[0].stock ?? p.stock : p.stock;
      if (stock == null) continue;
      const dailyRate = (velocity.get(p.id) || 0) / days;
      if (dailyRate < 0.5) continue;
      const daysLeft = stock / dailyRate;
      if (daysLeft > 7) continue;
      const cover = p.targetStock ?? Math.ceil(dailyRate * 14);
      const suggest = Math.max(0, cover - stock);
      if (suggest <= 0) continue;
      reorderItems.push({
        name: p.name,
        stock,
        rate: round2(dailyRate),
        daysLeft: round2(daysLeft),
        suggest,
        supplier: p.preferredSupplier?.name || null,
      });
    }
    reorderItems.sort((a, b) => a.daysLeft - b.daysLeft);

    const insights: Insight[] = [];
    const cat = "purchasing" as const;

    // ── 1. Supplier risk score ──────────────────────────────────────────
    const risks: { name: string; risk: number; fill: number; lead: number | null; ret: number }[] = [];
    for (const [sid, s] of stats) {
      if (s.poCount < 2 && s.itemCount < 1) continue;
      const avgLead = s.leadDays.length > 0 ? s.leadDays.reduce((a, b) => a + b, 0) / s.leadDays.length : null;
      const fill = s.ordered > 0 ? (s.received / s.ordered) * 100 : 100;
      const ret = s.received > 0 ? (s.returned / s.received) * 100 : 0;
      const risk = round2(
        100 - (0.4 * leadScore(avgLead) + 0.4 * fillScore(fill) + 0.2 * returnScore(ret))
      );
      risks.push({ name: supplierNames.get(sid) || sid, risk, fill: round2(fill), lead: avgLead ? round2(avgLead) : null, ret: round2(ret) });
    }
    risks.sort((a, b) => b.risk - a.risk);
    const risky = risks.filter((r) => r.risk >= 45);
    if (risky.length > 0) {
      const worst = risky[0].risk;
      insights.push({
        id: "purchasing-supplier-risk",
        type: "supplier_risk",
        category: cat,
        severity: worst >= 60 ? "warning" : "neutral",
        title: `${risky.length} supplier${risky.length > 1 ? "s" : ""} at elevated risk`,
        body: "A weighted risk score from delivery lead time, order fill rate and return rate. Higher is riskier.",
        confidence: confidenceOf(risky.reduce((sum, r) => sum + r.fill, 0)),
        impact: impactOfMagnitude(worst / 100, 0.6, 0.45),
        priority: priorityOf(impactOfMagnitude(worst / 100, 0.6, 0.45), worst >= 60 ? "warning" : "neutral", confidenceOf(risky.length), worst >= 60 ? 20 : 10),
        recommendation: "Negotiate lead times or diversify to a second source for the flagged suppliers.",
        risk: "A single unreliable supplier can stall the whole outlet's stock position.",
        basis: `Risk = 100 - (40% lead + 40% fill + 20% return quality) across ${stats.size} supplier(s)`,
        action: { label: "View Suppliers", href: "/purchasing/suppliers" },
        items: risky.slice(0, 5).map((r) => ({
          label: r.name,
          value: `${r.risk}/100`,
          sub: `fill ${r.fill}% · lead ${r.lead != null ? `${r.lead}d` : "n/a"} · returns ${r.ret}%`,
        })),
      });
    }

    // ── 2. Price increase detection ─────────────────────────────────────
    if (priceHikes.length > 0) {
      const totalExtra = priceHikes.reduce((s, h) => s + h.annualExtra, 0);
      insights.push({
        id: "purchasing-price-increase",
        type: "price_increase",
        category: cat,
        severity: "warning",
        title: `${priceHikes.length} product cost${priceHikes.length > 1 ? "s" : ""} rising`,
        body: `Unit costs in this period are at least 10% above the prior equal-length period, projected to cost about ${this.money(totalExtra)} a year.`,
        confidence: confidenceOf(priceHikes.reduce((s, h) => s + h.curAvg * 10, 0)),
        impact: impactOfMagnitude(totalExtra / (totalSpend || 1), 0.2, 0.1),
        priority: priorityOf(impactOfMagnitude(totalExtra / (totalSpend || 1), 0.2, 0.1), "warning", confidenceOf(priceHikes.length), 15),
        recommendation: "Renegotiate pricing or request quotes from alternative suppliers for the flagged items.",
        risk: "Unchecked cost inflation quietly erodes food & beverage margin.",
        basis: `Compared average unit cost this period vs the prior ${Math.round(days)}-day period; 10%+ rise flagged`,
        action: { label: "View Purchases", href: "/purchasing" },
        metrics: [
          { label: "Products flagged", value: String(priceHikes.length) },
          { label: "Projected annual", value: this.money(totalExtra) },
        ],
        items: priceHikes.slice(0, 5).map((h) => ({
          label: productNames.get(h.productId) || h.productId,
          value: `+${h.pct}%`,
          sub: `${this.money(h.prevAvg)} → ${this.money(h.curAvg)}`,
        })),
      });
    }

    // ── 3. Supplier dependence risk ─────────────────────────────────────
    const dependent = [...soleSourceCount.entries()]
      .filter(([, count]) => count >= 3)
      .sort((a, b) => b[1] - a[1]);
    if (dependent.length > 0) {
      insights.push({
        id: "purchasing-dependence",
        type: "dependence",
        category: cat,
        severity: "warning",
        title: `${dependent.length} supplier${dependent.length > 1 ? "s" : ""} are sole sources`,
        body: "These suppliers are the only source, on record, for at least 3 products each — a single point of failure.",
        confidence: confidenceOf(soleSourceCount.size * 3),
        impact: impactOfMagnitude(dependent.length / Math.max(1, suppliers.length), 0.4, 0.25),
        priority: priorityOf(impactOfMagnitude(dependent.length / Math.max(1, suppliers.length), 0.4, 0.25), "warning", confidenceOf(soleSourceCount.size * 3), 20),
        recommendation: "Qualify a second supplier for the products currently locked to one vendor.",
        risk: "A delay or stop from the sole source directly halts those products.",
        basis: `Sole-source = every purchase of that product ever went to one supplier`,
        action: { label: "View Suppliers", href: "/purchasing/suppliers" },
        items: dependent.slice(0, 5).map(([sid, count]) => ({
          label: supplierNames.get(sid) || sid,
          value: `${count} products`,
          sub: `sole source for ${count} product${count > 1 ? "s" : ""}`,
        })),
      });
    }

    // ── 4. Reorder intelligence ─────────────────────────────────────────
    if (reorderItems.length > 0) {
      const critical = reorderItems.filter((r) => r.daysLeft <= 3).length;
      insights.push({
        id: "purchasing-reorder",
        type: "reorder",
        category: cat,
        severity: critical > 0 ? "warning" : "neutral",
        title: `${reorderItems.length} tracked product${reorderItems.length > 1 ? "s" : ""} need restocking`,
        body: `Current stock will run out within 7 days at the period's sales pace${critical > 0 ? ` — ${critical} critical (≤3 days)` : ""}.`,
        confidence: confidenceOf(reorderItems.reduce((s, r) => s + r.rate * 30, 0)),
        impact: impactOfMagnitude(reorderItems.length / Math.max(1, products.length), 0.3, 0.15),
        priority: priorityOf(impactOfMagnitude(reorderItems.length / Math.max(1, products.length), 0.3, 0.15), critical > 0 ? "warning" : "neutral", confidenceOf(reorderItems.length), critical > 0 ? 30 : 15),
        recommendation: "Create purchase requests for the listed quantities before stock hits zero.",
        risk: "Stockouts lose sales and force customers to alternatives.",
        basis: `Days left = current stock ÷ daily net sales (period, net of refunds)`,
        action: { label: "Open Purchasing", href: "/purchasing" },
        items: reorderItems.slice(0, 5).map((r) => ({
          label: r.name,
          value: `≈${r.daysLeft}d left`,
          sub: `${r.daysLeft <= 3 ? "CRITICAL · " : r.daysLeft <= 7 ? "HIGH · " : ""}rec. ${r.suggest} units${r.supplier ? ` · ${r.supplier}` : ""}`,
        })),
      });
    }

    // ── 5. Supplier ranking ─────────────────────────────────────────────
    const ranking: { name: string; score: number; fill: number; lead: number | null; ret: number; rating: number | null }[] = [];
    for (const [sid, s] of stats) {
      const avgLead = s.leadDays.length > 0 ? s.leadDays.reduce((a, b) => a + b, 0) / s.leadDays.length : null;
      const fill = s.ordered > 0 ? (s.received / s.ordered) * 100 : 100;
      const ret = s.received > 0 ? (s.returned / s.received) * 100 : 0;
      const supplier = suppliers.find((su) => su.id === sid);
      const rating = supplier?.rating ?? null;
      const ratingScore = rating ? (rating / 5) * 100 : 0;
      const score = round2(0.4 * fillScore(fill) + 0.3 * leadScore(avgLead) + 0.2 * returnScore(ret) + 0.1 * ratingScore);
      ranking.push({ name: supplierNames.get(sid) || sid, score, fill: round2(fill), lead: avgLead ? round2(avgLead) : null, ret: round2(ret), rating });
    }
    ranking.sort((a, b) => b.score - a.score);
    if (ranking.length > 0) {
      const top = ranking[0].score;
      insights.push({
        id: "purchasing-ranking",
        type: "supplier_ranking",
        category: cat,
        severity: top >= 80 ? "positive" : "neutral",
        title: "Supplier performance ranking",
        body: "Weighted score from order fill rate (40%), lead time (30%), return rate (20%) and manual rating (10%).",
        confidence: confidenceOf(ranking.length * 3),
        impact: "low",
        priority: priorityOf("low", top >= 80 ? "positive" : "neutral", confidenceOf(ranking.length), 0),
        basis: `Score = 40% fill + 30% lead + 20% return + 10% rating across ${ranking.length} supplier(s)`,
        items: ranking.slice(0, 6).map((r) => ({
          label: r.name,
          value: `${r.score}/100`,
          sub: `fill ${r.fill}% · lead ${r.lead != null ? `${r.lead}d` : "n/a"} · returns ${r.ret}%${r.rating ? ` · rating ${r.rating}/5` : ""}`,
        })),
      });
    }

    // ── 6. Credit note recovery ─────────────────────────────────────────
    const credits = [...creditBySupplier.entries()]
      .map(([sid, c]) => ({ name: supplierNames.get(sid) || sid, ...c }))
      .sort((a, b) => b.available - a.available);
    if (credits.length > 0) {
      const totalAvail = credits.reduce((s, c) => s + c.available, 0);
      const oldest = Math.max(...credits.map((c) => c.oldestDays));
      insights.push({
        id: "purchasing-credit-recovery",
        type: "credit_recovery",
        category: cat,
        severity: oldest >= 60 ? "warning" : "neutral",
        title: `${this.money(totalAvail)} in supplier credits unused`,
        body: `Pending supplier credit notes worth ${this.money(totalAvail)} have not been applied to purchase orders.`,
        confidence: confidenceOf(credits.reduce((s, c) => s + c.count * 2, 0)),
        impact: impactOfMagnitude(totalAvail / (totalSpend || 1), 0.25, 0.1),
        priority: priorityOf(impactOfMagnitude(totalAvail / (totalSpend || 1), 0.25, 0.1), oldest >= 60 ? "warning" : "neutral", confidenceOf(credits.reduce((s, c) => s + c.count, 0)), oldest >= 60 ? 20 : 10),
        recommendation: "Apply the outstanding credits against your next purchase from each supplier.",
        risk: "Unused credits are cash left with suppliers and may expire.",
        basis: `Available = credit note amount minus already-applied portions on pending notes`,
        action: { label: "View Credit Notes", href: "/purchasing/credit-notes" },
        metrics: [
          { label: "Available", value: this.money(totalAvail) },
          { label: "Suppliers", value: String(credits.length) },
          { label: "Oldest", value: `${oldest}d` },
        ],
        items: credits.slice(0, 5).map((c) => ({
          label: c.name,
          value: this.money(c.available),
          sub: `${c.count} pending note${c.count > 1 ? "s" : ""} · oldest ${c.oldestDays}d`,
        })),
      });
    }

    // ── 7. Spending concentration ───────────────────────────────────────
    if (totalSpend > 0 && spendBySupplier.length > 0) {
      const top3 = spendBySupplier.slice(0, 3);
      const top3Share = top3.reduce((s, x) => s + x.spend, 0) / totalSpend;
      const largest = spendBySupplier[0].spend / totalSpend;
      insights.push({
        id: "purchasing-spend-concentration",
        type: "spend_concentration",
        category: cat,
        severity: top3Share >= 0.6 ? "warning" : largest >= 0.5 ? "warning" : top3Share <= 0.35 ? "positive" : "neutral",
        title: top3Share >= 0.6
          ? `Top 3 suppliers hold ${Math.round(top3Share * 100)}% of spend`
          : "Spending is spread across suppliers",
        body: `Total purchase spend this period was ${this.money(totalSpend)} across ${spendBySupplier.length} supplier(s).`,
        confidence: confidenceOf(spendBySupplier.length * 3),
        impact: impactOfMagnitude(top3Share, 0.6, 0.4),
        priority: priorityOf(impactOfMagnitude(top3Share, 0.6, 0.4), top3Share >= 0.6 ? "warning" : "positive", confidenceOf(spendBySupplier.length), top3Share >= 0.6 ? 15 : 0),
        recommendation: top3Share >= 0.6
          ? "Spread orders to more suppliers to reduce leverage and negotiate better terms."
          : "Keep monitoring; current concentration is healthy.",
        risk: "High concentration leaves the outlet exposed to one vendor's pricing and reliability.",
        basis: `Share of ${this.money(totalSpend)} spend per supplier this period`,
        action: { label: "View Analytics", href: "/purchasing/analytics" },
        items: top3.map((t) => ({
          label: supplierNames.get(t.supplierId) || t.supplierId,
          value: `${Math.round((t.spend / totalSpend) * 100)}%`,
          sub: this.money(t.spend),
        })),
      });
    }

    insights.sort((a, b) => (b.priority || 0) - (a.priority || 0));

    return {
      generatedAt: new Date().toISOString(),
      range: {
        startDate: startD.toISOString().slice(0, 10),
        endDate: endD.toISOString().slice(0, 10),
        days: Math.round(span / 86400000),
      },
      suppliers: suppliers.length,
      totalSpend: round2(totalSpend),
      insights,
    };
  }

  private money(n: number): string {
    const v = Math.round(n);
    return v.toLocaleString("en-US", { style: "currency", currency: "USD" });
  }
}