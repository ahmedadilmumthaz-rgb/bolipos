import { Injectable } from "@nestjs/common";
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

type CheckStatus = "ok" | "warning" | "error";

export interface Check {
  id: string;
  name: string;
  status: CheckStatus;
  description: string;
  count: number;
  drift: number;
  metrics: { label: string; value: string }[];
  detail: { label: string; value: string; sub?: string }[];
}

const KNOWN_TYPES = ["sale", "refund", "void", "purchase_receipt", "purchase_return", "transfer", "adjustment", "wastage", "count_adjustment", "produced"];
// Movement types that reliably capture beforeQty/afterQty (opening baseline).
const CAPTURE_TYPES = new Set(["sale", "refund", "void", "adjustment", "wastage", "count_adjustment", "produced"]);

@Injectable()
export class InventoryIntegrityService {
  constructor(private prisma: PrismaService) {}

  async overview(tenantId: string) {
    const [products, productOutlets, movements, transfers, receipts, returns, outlets] = await Promise.all([
      this.prisma.product.findMany({ where: { tenantId, trackStock: true }, select: { id: true, name: true, stock: true } }),
      this.prisma.productOutlet.findMany({ where: { tenantId }, select: { productId: true, outletId: true, stock: true } }),
      this.prisma.stockMovement.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } }),
      this.prisma.stockTransfer.findMany({ where: { tenantId }, include: { items: true } }),
      this.prisma.goodsReceipt.findMany({ where: { tenantId }, include: { items: true } }),
      this.prisma.supplierReturn.findMany({ where: { tenantId }, include: { items: true } }),
      this.prisma.outlet.findMany({ where: { tenantId }, select: { id: true, name: true } }),
    ]);

    const outletName = new Map(outlets.map((o) => [o.id, o.name]));
    const productName = new Map(products.map((p) => [p.id, p.name]));
    const checks: Check[] = [];

    // ── Check 1: Negative inventory ───────────────────────
    const negProducts = products.filter((p) => p.stock < 0);
    const negOutlets = productOutlets.filter((o) => (o.stock ?? 0) < 0);
    checks.push({
      id: "negative-stock",
      name: "Negative inventory",
      status: negProducts.length + negOutlets.length > 0 ? "error" : "ok",
      description: "Stock levels below zero anywhere are critical and must be corrected.",
      count: negProducts.length + negOutlets.length,
      drift: 0,
      metrics: [
        { label: "Products negative", value: String(negProducts.length) },
        { label: "Outlet stock negative", value: String(negOutlets.length) },
      ],
      detail: [
        ...negProducts.map((p) => ({ label: productName.get(p.id) || p.id, value: String(p.stock), sub: "base stock" })),
        ...negOutlets.map((o) => ({ label: productName.get(o.productId) || o.productId, value: String(o.stock), sub: outletName.get(o.outletId) || o.outletId })),
      ].slice(0, 20),
    });

    // ── Check 2: Transfer integrity ───────────────────────
    const accepted = transfers.filter((t) => t.status === "accepted");
    const transferIssues: { label: string; value: string; sub: string }[] = [];
    for (const t of accepted) {
      for (const item of t.items) {
        const srcQty = movements
          .filter((m) => m.referenceId === t.id && m.referenceType === "transfer" && m.outletId === t.sourceOutletId && m.productId === item.productId)
          .reduce((s, m) => s + m.quantity, 0);
        const dstQty = movements
          .filter((m) => m.referenceId === t.id && m.referenceType === "transfer" && m.outletId === t.destOutletId && m.productId === item.productId)
          .reduce((s, m) => s + m.quantity, 0);
        if (Math.abs(-srcQty - dstQty) > 0.009) {
          transferIssues.push({
            label: t.transferNumber || t.id,
            value: `${productName.get(item.productId) || item.productId}`,
            sub: `source ${srcQty} vs destination ${dstQty}`,
          });
        }
      }
    }
    checks.push({
      id: "transfer-integrity",
      name: "Transfer integrity",
      status: transferIssues.length > 0 ? "warning" : "ok",
      description: "Accepted transfers should decrement the source by the same quantity they increment the destination.",
      count: transferIssues.length,
      drift: 0,
      metrics: [
        { label: "Accepted transfers", value: String(accepted.length) },
        { label: "Mismatches", value: String(transferIssues.length) },
      ],
      detail: transferIssues.slice(0, 20),
    });

    // ── Check 3: Receipt integrity ────────────────────────
    const receiptQty = receipts.reduce((s, r) => s + r.items.reduce((a, i) => a + i.quantityReceived, 0), 0);
    const receiptMovementQty = movements.filter((m) => m.type === "purchase_receipt").reduce((s, m) => s + m.quantity, 0);
    const receiptDrift = receiptQty - receiptMovementQty;
    checks.push({
      id: "receipt-integrity",
      name: "Receipt integrity",
      status: Math.abs(receiptDrift) > 0.009 ? "warning" : "ok",
      description: "Goods received should equal the recorded stock increase from receipts.",
      count: 0,
      drift: round2(receiptDrift),
      metrics: [
        { label: "Receipts total", value: String(receiptQty) },
        { label: "Movement increase", value: String(receiptMovementQty) },
      ],
      detail: [],
    });

    // ── Check 4: Return integrity ─────────────────────────
    const returnQty = returns.reduce((s, r) => s + r.items.reduce((a, i) => a + i.quantity, 0), 0);
    const returnMovementQty = Math.abs(movements.filter((m) => m.type === "purchase_return").reduce((s, m) => s + m.quantity, 0));
    const returnDrift = returnQty - returnMovementQty;
    checks.push({
      id: "return-integrity",
      name: "Return integrity",
      status: Math.abs(returnDrift) > 0.009 ? "warning" : "ok",
      description: "Supplier returns should equal the recorded stock reduction.",
      count: 0,
      drift: round2(returnDrift),
      metrics: [
        { label: "Returns total", value: String(returnQty) },
        { label: "Movement decrease", value: String(returnMovementQty) },
      ],
      detail: [],
    });

    // ── Check 5: Ledger integrity (orphans / unknown types) ──
    const unknownTypes = movements.filter((m) => !KNOWN_TYPES.includes(m.type));
    const orphanOutlets = movements.filter((m) => m.outletId && !outletName.has(m.outletId));
    const ledgerIssues = [
      ...unknownTypes.map((m) => ({ label: "Unknown movement type", value: m.type, sub: m.id })),
      ...orphanOutlets.map((m) => ({ label: "Orphan outlet reference", value: m.outletId || "", sub: m.id })),
    ];
    checks.push({
      id: "ledger-integrity",
      name: "Movement ledger integrity",
      status: ledgerIssues.length > 0 ? "warning" : "ok",
      description: "Every movement must carry a valid type and resolve to existing records.",
      count: ledgerIssues.length,
      drift: 0,
      metrics: [
        { label: "Total movements", value: String(movements.length) },
        { label: "Orphan / invalid", value: String(ledgerIssues.length) },
      ],
      detail: ledgerIssues.slice(0, 20),
    });

    // ── Check 6: Stock reconciliation (ledger vs recorded) ──
    const reconciliations = this.reconcileStock(products, productOutlets, movements, outletName);
    const discrepancies = reconciliations.filter((r) => r.diff !== 0);
    checks.push({
      id: "stock-reconciliation",
      name: "Stock reconciliation",
      status: discrepancies.length > 0 ? "warning" : "ok",
      description: "Recorded stock is replayed from the movement ledger (opening balance + net movements) and compared.",
      count: discrepancies.length,
      drift: round2(discrepancies.reduce((s, r) => s + Math.abs(r.diff), 0)),
      metrics: [
        { label: "Checked", value: String(reconciliations.length) },
        { label: "Balanced", value: String(reconciliations.length - discrepancies.length) },
        { label: "Discrepancies", value: String(discrepancies.length) },
      ],
      detail: discrepancies.slice(0, 20).map((r) => ({
        label: r.name,
        value: `${r.expected > r.actual ? "+" : ""}${r.expected - r.actual}`,
        sub: `${r.outlet ? r.outlet + " · " : ""}expected ${r.expected}, actual ${r.actual}`,
      })),
    });

    const summary = {
      productsChecked: products.length,
      outletsChecked: productOutlets.length,
      balanced: checks.filter((c) => c.status === "ok").length,
      discrepancies: checks.filter((c) => c.status === "warning").length,
      criticalIssues: checks.filter((c) => c.status === "error").length,
    };

    const insights = this.buildInsights(checks, reconciliations, discrepancies, negProducts.length + negOutlets.length, transferIssues, outletName, productName);

    return { generatedAt: new Date().toISOString(), summary, checks, insights };
  }

  private reconcileStock(
    products: { id: string; name: string; stock: number }[],
    productOutlets: { productId: string; outletId: string; stock: number | null }[],
    movements: any[],
    outletName: Map<string, string>,
  ) {
    const result: { key: string; name: string; outlet: string | null; expected: number; actual: number; diff: number }[] = [];

    const byKey = new Map<string, any[]>();
    for (const m of movements) {
      const key = `${m.productId}:${m.outletId || "base"}`;
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key)!.push(m);
    }

    // Outlet rows
    for (const po of productOutlets) {
      const key = `${po.productId}:${po.outletId}`;
      const mvs = byKey.get(key);
      if (!mvs || mvs.length === 0) continue;
      const rec = this.reconcileOne(mvs);
      if (rec.expected == null) continue;
      result.push({ key, name: this.productName(po.productId, products), outlet: outletName.get(po.outletId) || po.outletId, expected: rec.expected, actual: po.stock ?? 0, diff: rec.expected - (po.stock ?? 0) });
    }

    // Base products (no outlet)
    for (const p of products) {
      const key = `${p.id}:base`;
      const mvs = byKey.get(key);
      if (!mvs || mvs.length === 0) continue;
      const rec = this.reconcileOne(mvs);
      if (rec.expected == null) continue;
      // Skip if an outlet override already covers this product's base movements uniquely
      result.push({ key, name: p.name, outlet: null, expected: rec.expected, actual: p.stock, diff: rec.expected - p.stock });
    }

    return result;
  }

  private reconcileOne(movements: any[]): { expected: number | null } {
    const earliest = movements[0]; // sorted asc
    if (!CAPTURE_TYPES.has(earliest.type)) return { expected: null };
    const net = movements.reduce((s, m) => s + m.quantity, 0);
    return { expected: earliest.beforeQty + net };
  }

  private productName(id: string, products: { id: string; name: string }[]): string {
    return products.find((p) => p.id === id)?.name || id;
  }

  // ─── Rebuild ─────────────────────────────────────────────
  async rebuild(tenantId: string, opts: { productId?: string; outletId?: string; rebuildAll?: boolean }) {
    const movements = await this.prisma.stockMovement.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } });
    const scopeMovements = movements.filter((m) => (opts.rebuildAll || opts.productId ? m.productId === opts.productId || opts.rebuildAll : false));
    const all = opts.rebuildAll;

    const byKey = new Map<string, any[]>();
    for (const m of (all ? movements : scopeMovements)) {
      const key = `${m.productId}:${m.outletId || "base"}`;
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key)!.push(m);
    }

    let rebuilt = 0;
    let skipped = 0;
    for (const [key, mvs] of byKey.entries()) {
      const [productId, outletIdRaw] = key.split(":");
      const outletId = outletIdRaw === "base" ? null : outletIdRaw;
      const earliest = mvs[0];
      if (!CAPTURE_TYPES.has(earliest.type)) { skipped++; continue; }
      const net = mvs.reduce((s, m) => s + m.quantity, 0);
      const expected = earliest.beforeQty + net;

      if (outletId) {
        await this.prisma.productOutlet.update({ where: { productId_outletId: { productId, outletId } }, data: { stock: expected } });
      } else {
        await this.prisma.product.update({ where: { id: productId }, data: { stock: expected } });
      }
      rebuilt++;
    }

    return { rebuilt, skipped };
  }

  private buildInsights(
    checks: Check[],
    reconciliations: any[],
    discrepancies: any[],
    negativeCount: number,
    transferIssues: any[],
    outletName: Map<string, string>,
    productName: Map<string, string>,
  ): Insight[] {
    const insights: Insight[] = [];
    const cat = "inventory" as const;

    if (negativeCount > 0) {
      insights.push({
        id: "inv-negative-stock",
        type: "stockout_prediction",
        category: cat,
        severity: "warning",
        title: `${negativeCount} negative stock record${negativeCount !== 1 ? "s" : ""}`,
        body: "Negative stock breaks forecasting, replenishment, and profit calculations.",
        confidence: 95,
        impact: "high",
        priority: priorityOf("high", "warning", 95, 30),
        recommendation: "Run a rebuild or correct these records immediately.",
        risk: "Sales and replenishment decisions are unreliable while negative stock exists.",
        basis: `products or outlet stock below zero`,
        action: { label: "View Integrity", href: "/inventory/integrity" },
      });
    }

    if (discrepancies.length > 0) {
      insights.push({
        id: "inv-stock-drift",
        type: "inventory",
        category: cat,
        severity: "warning",
        title: `${discrepancies.length} stock record${discrepancies.length !== 1 ? "s" : ""} out of sync with the ledger`,
        body: `Recorded stock differs from the movement ledger by a total of ${discrepancies.reduce((s, r) => s + Math.abs(r.diff), 0)} units.`,
        confidence: confidenceOf(reconciliations.length),
        impact: discrepancies.length >= 5 ? "high" : "medium",
        priority: priorityOf(discrepancies.length >= 5 ? "high" : "medium", "warning", confidenceOf(reconciliations.length), 20),
        recommendation: "Use the rebuild utility to recompute stock from the ledger, or investigate the underlying movements.",
        risk: "Inventory value and replenishment triggers are wrong until reconciled.",
        basis: `opening balance + net movements vs recorded stock`,
        action: { label: "Rebuild Stock", href: "/inventory/integrity" },
        items: discrepancies.slice(0, 5).map((r) => ({ label: r.name, value: `${r.diff > 0 ? "+" : ""}${r.diff}`, sub: `${r.outlet || "base"} · expected ${r.expected}, actual ${r.actual}` })),
      });
    }

    if (transferIssues.length > 0) {
      insights.push({
        id: "inv-transfer-mismatch",
        type: "transfer_opportunity",
        category: cat,
        severity: "warning",
        title: `${transferIssues.length} transfer${transferIssues.length !== 1 ? "s" : ""} with mismatched quantities`,
        body: "Source decrements do not match destination increments.",
        confidence: confidenceOf(transferIssues.length * 3),
        impact: "medium",
        priority: priorityOf("medium", "warning", confidenceOf(transferIssues.length), 15),
        recommendation: "Review these transfers and correct the movement records.",
        basis: `source decrement vs destination increment per accepted transfer`,
        items: transferIssues.slice(0, 5).map((t) => ({ label: t.label, value: t.value, sub: t.sub })),
      });
    }

    // High-risk outlet (most discrepancies)
    if (discrepancies.length > 0) {
      const byOutlet = new Map<string, number>();
      for (const r of discrepancies) {
        const o = r.outlet || "base";
        byOutlet.set(o, (byOutlet.get(o) || 0) + 1);
      }
      const worst = [...byOutlet.entries()].sort((a, b) => b[1] - a[1])[0];
      if (worst && worst[1] >= 2) {
        insights.push({
          id: "inv-highrisk-outlet",
          type: "inventory",
          category: cat,
          severity: "warning",
          title: `${worst[0]} has ${worst[1]} inventory discrepancies`,
          body: "This location has the most stock ledger mismatches and needs attention first.",
          confidence: confidenceOf(worst[1] * 2),
          impact: "medium",
          priority: priorityOf("medium", "warning", confidenceOf(worst[1]), 10),
          recommendation: "Reconcile this outlet's stock and movements first.",
          basis: `discrepancy count grouped by outlet`,
        });
      }
    }

    insights.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    return insights;
  }
}
