import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { RfqService } from "../rfq/rfq.service";
import { SupplierPortalService } from "../supplier-portal/supplier-portal.service";
import { Insight } from "./ai-insights.service";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function confidenceOf(quotes: number): number {
  if (quotes <= 1) return 45;
  if (quotes === 2) return 70;
  if (quotes === 3) return 85;
  return 95;
}

@Injectable()
export class QuoteAdvisorProvider {
  constructor(
    private prisma: PrismaService,
    private rfqService: RfqService,
    private portalService: SupplierPortalService,
  ) {}

  async generate(tenantId: string, rfqId: string) {
    const rfq = await this.prisma.requestForQuote.findFirst({
      where: { id: rfqId, tenantId },
      include: {
        items: { include: { product: { select: { id: true, name: true, sku: true, unit: { select: { name: true } } } } } },
        suppliers: { include: { supplier: true, quote: { include: { items: true } } } },
      },
    });
    if (!rfq) throw new NotFoundException("RFQ not found");

    const comparison = this.rfqService.buildComparison(rfq as any);
    const quoted = (comparison.columns as any[]).filter((c) => c.hasQuote);
    const insights: Insight[] = [];

    if (quoted.length === 0) {
      return {
        generatedAt: new Date().toISOString(),
        rfqId,
        rfqNumber: rfq.rfqNumber,
        insights: [
          {
            id: "no_quotes",
            type: "no_quotes",
            category: "purchasing",
            severity: "neutral",
            title: "No quotes yet",
            body: "No suppliers have submitted quotes for this RFQ yet.",
            confidence: 95,
            basis: `${rfq.suppliers.length} invited, 0 quotes submitted.`,
          } as Insight,
        ],
      };
    }

    const confidence = confidenceOf(quoted.length);

    // Supplier performance lookup (deterministic from portal performance)
    const perf = new Map<string, any>();
    for (const col of quoted) {
      try {
        const p = await this.portalService.performance(tenantId, col.supplierId);
        perf.set(col.supplierId, p);
      } catch {
        perf.set(col.supplierId, null);
      }
    }

    const sortedByTotal = [...quoted].sort((a, b) => a.totalAmount - b.totalAmount);
    const cheapest = sortedByTotal[0];
    const second = sortedByTotal[1] || null;

    // 1. Best value
    const budgetTotal = rfq.items.reduce((s, i: any) => s + (i.budgetCost ?? 0) * i.quantity, 0);
    if (cheapest) {
      const saving = budgetTotal > 0 ? round2(budgetTotal - cheapest.totalAmount) : null;
      const vsSecond = second ? round2(((cheapest.totalAmount - second.totalAmount) / second.totalAmount) * 100) : null;
      insights.push({
        id: "best_value",
        type: "best_value",
        category: "purchasing",
        severity: "positive",
        title: `Lowest overall quote: ${cheapest.supplierName}`,
        body: `${cheapest.supplierName} offers the lowest total at ${cheapest.totalAmount}${
          vsSecond != null
            ? `, ${Math.abs(vsSecond) > 0 ? (vsSecond > 0 ? "but" : "which is") : "which is"} ${Math.abs(vsSecond).toFixed(1)}% ${vsSecond > 0 ? "higher than" : "below"} the next best`
            : ""
        }.`,
        confidence,
        recommendation: saving != null && saving > 0
          ? `Choosing ${cheapest.supplierName} saves ${saving} vs your budget estimate.`
          : undefined,
        basis: `${quoted.length} quotes compared.`,
        metrics: quoted.map((c) => ({ label: c.supplierName, value: String(c.totalAmount) })),
      });
    }

    // 2. Hidden risk: cheapest supplier with weak delivery/lead time
    const cheapestPerf = cheapest ? perf.get(cheapest.supplierId) : null;
    const deliveryScore = cheapestPerf?.deliveryScore;
    const fillRate = cheapestPerf?.fillRate;
    if (cheapest && (deliveryScore != null && deliveryScore < 75) || (fillRate != null && fillRate < 85)) {
      const reasons: string[] = [];
      if (deliveryScore != null && deliveryScore < 75) reasons.push(`delivery score of ${deliveryScore}`);
      if (fillRate != null && fillRate < 85) reasons.push(`fill rate of ${fillRate}%`);
      insights.push({
        id: "hidden_risk",
        type: "hidden_risk",
        category: "purchasing",
        severity: "warning",
        title: "Hidden risk in the lowest quote",
        body: `${cheapest.supplierName} is cheapest but shows ${reasons.join(" and ")}, which could offset the price saving through delays or short shipments.`,
        confidence,
        risk: reasons.join(", "),
        recommendation: "Factor lead time and fill rate into the decision; consider the runner-up if the risk is material.",
        basis: "Supplier performance computed from completed purchase orders and deliveries.",
      });
    }

    // 3. Cost impact (annualized)
    if (second && cheapest) {
      const annualDiff = round2((second.totalAmount - cheapest.totalAmount) * 12);
      insights.push({
        id: "cost_impact",
        type: "cost_impact",
        category: "purchasing",
        severity: annualDiff > 0 ? "neutral" : "positive",
        title: "Annual cost impact",
        body: `Choosing ${cheapest.supplierName} over ${second.supplierName} saves approximately ${annualDiff} per year if quoted monthly.`,
        confidence,
        recommendation: `Award to ${cheapest.supplierName} unless the risk signal above changes the decision.`,
        metrics: [
          { label: `${cheapest.supplierName} monthly`, value: String(cheapest.totalAmount) },
          { label: `${second.supplierName} monthly`, value: String(second.totalAmount) },
          { label: "Annual saving", value: `${annualDiff}` },
        ],
      });
    }

    // 4. Recommendation (weighted)
    const scored = quoted
      .map((c) => {
        const p = perf.get(c.supplierId);
        const score = p?.score ?? 50;
        const leadPenalty = c.leadTimeDays != null ? Math.min(30, c.leadTimeDays * 3) : 0;
        const priceComponent = Math.max(0, 100 - (c.totalAmount / cheapest.totalAmount - 1) * 100);
        const weighted = priceComponent * 0.5 + score * 0.35 - leadPenalty;
        return { ...c, weighted: round2(weighted) };
      })
      .sort((a, b) => b.weighted - a.weighted);

    const recommended = scored[0];
    const cheapestIsRecommended = recommended.supplierId === cheapest.supplierId;
    insights.push({
      id: "recommendation",
      type: "recommendation",
      category: "purchasing",
      severity: cheapestIsRecommended ? "positive" : "neutral",
      title: cheapestIsRecommended
        ? `Award to ${recommended.supplierName}`
        : `Consider ${recommended.supplierName} over the cheapest option`,
      body: cheapestIsRecommended
        ? `${recommended.supplierName} leads on price and performance.`
        : `${recommended.supplierName} scores highest overall: its price premium is offset by better delivery and fill performance.`,
      confidence,
      recommendation: `Award this RFQ to ${recommended.supplierName}.`,
      basis: "Weighted: price (50%), supplier score (35%), lead time penalty (15%).",
    });

    return {
      generatedAt: new Date().toISOString(),
      rfqId,
      rfqNumber: rfq.rfqNumber,
      insights,
    };
  }
}