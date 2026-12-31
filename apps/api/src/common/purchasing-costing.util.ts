/**
 * Deterministic purchasing / landed-cost / weighted-average calculations.
 * Existing BoliPOS money columns use DOUBLE PRECISION; all calculations here
 * round through integer minor units so repeated allocations reconcile exactly.
 */

export const round2 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const round4 = (n: number) => Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;
export const roundQty = (n: number) => Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;

/** Allocate a money pool proportionally using integer cents + largest-remainder rounding. */
export function allocateByWeights(total: number, weights: number[]): number[] {
  const cents = Math.round((Number(total) || 0) * 100);
  if (cents === 0 || weights.length === 0) return weights.map(() => 0);
  const safeWeights = weights.map((w) => Math.max(0, Number(w) || 0));
  const sum = safeWeights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map(() => 0);

  const raw = safeWeights.map((w) => (cents * w) / sum);
  const floors = raw.map((v) => Math.floor(v));
  let remainder = cents - floors.reduce((a, b) => a + b, 0);
  const order = raw
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  let k = 0;
  while (remainder > 0) {
    floors[order[k % order.length].i] += 1;
    remainder -= 1;
    k += 1;
  }
  return floors.map((c) => c / 100);
}

export type ExpenseAllocationMethod = "value" | "quantity" | "manual";

export interface ReceiptCostLineInput {
  key: string;
  /** Quantity in the purchase unit. */
  quantityReceived?: number;
  /** Accepted sellable quantity in the purchase unit. */
  acceptedQuantity: number;
  damagedQuantity?: number;
  missingQuantity?: number;
  rejectedQuantity?: number;
  /** Supplier invoice unit price per purchase unit. */
  unitCost: number;
  /** Base inventory units per purchase unit (carton 12 pcs => 12). */
  conversionFactor?: number;
  /** Manual additional-expense allocation for this line (when allocationMethod = manual). */
  manualExpenseAllocation?: number;
}

export interface ReceiptCostOptions {
  unitPriceIncludesTax: boolean;
  gstAmount: number;
  freightCost?: number;
  otherCosts?: number;
  taxRecoverable: boolean;
  allocationMethod: ExpenseAllocationMethod;
}

export interface ReceiptCostLineResult extends ReceiptCostLineInput {
  baseUnitQuantity: number;
  rawGoodsValue: number;
  goodsCostExTax: number;
  allocatedTax: number;
  allocatedExpenses: number;
  landedLineCost: number;
  landedUnitCost: number;
  damagedQuantity: number;
  missingQuantity: number;
  rejectedQuantity: number;
}

export interface ReceiptCostResult {
  lines: ReceiptCostLineResult[];
  totals: {
    goodsCostExTax: number;
    nonRecoverableTax: number;
    recoverableTax: number;
    allocatableExpenses: number;
    totalInventoryValue: number;
    acceptedBaseQuantity: number;
    lineValueWeight: number;
  };
}

export function allocateExpenses(
  total: number,
  lines: { valueWeight: number; quantityWeight: number; manual?: number }[],
  method: ExpenseAllocationMethod,
): number[] {
  if (lines.length === 0) return [];
  const pool = round2(total);
  if (method === "manual") {
    const amounts = lines.map((l) => round2(Math.max(0, Number(l.manual) || 0)));
    const diff = round2(pool - amounts.reduce((a, b) => a + b, 0));
    if (amounts.length > 0 && Math.abs(diff) >= 0.01) {
      // Reconcile the rounding/manual difference into the largest line so the
      // allocation always equals the allocatable expense pool exactly.
      let largest = 0;
      for (let i = 1; i < amounts.length; i++) if (amounts[i] > amounts[largest]) largest = i;
      amounts[largest] = round2(Math.max(0, amounts[largest] + diff));
    }
    return amounts;
  }
  const weights = method === "quantity" ? lines.map((l) => l.quantityWeight) : lines.map((l) => l.valueWeight);
  return allocateByWeights(pool, weights);
}

/**
 * Calculate landed cost per line from accepted quantities only.
 * - Recoverable GST is excluded from inventory cost.
 * - Non-recoverable GST is included in inventory cost.
 * - Additional expenses are allocated over accepted lines only.
 */
export function calculateLandedCosts(lines: ReceiptCostLineInput[], opts: ReceiptCostOptions): ReceiptCostResult {
  const normalized = lines.map((line) => {
    const conversionFactor = Number(line.conversionFactor) > 0 ? Number(line.conversionFactor) : 1;
    const accepted = Math.max(0, Number(line.acceptedQuantity) || 0);
    const baseUnitQuantity = roundQty(accepted * conversionFactor);
    const rawGoodsValue = round2(accepted * (Number(line.unitCost) || 0));
    return {
      ...line,
      conversionFactor,
      acceptedQuantity: accepted,
      damagedQuantity: Math.max(0, Number(line.damagedQuantity) || 0),
      missingQuantity: Math.max(0, Number(line.missingQuantity) || 0),
      rejectedQuantity: Math.max(0, Number(line.rejectedQuantity) || 0),
      baseUnitQuantity,
      rawGoodsValue,
    };
  });

  const acceptedLines = normalized.filter((l) => l.baseUnitQuantity > 0 && l.rawGoodsValue > 0);
  const totalRaw = round2(acceptedLines.reduce((s, l) => s + l.rawGoodsValue, 0));
  const gstAmount = Math.max(0, round2(opts.gstAmount || 0));
  const taxRecoverable = !!opts.taxRecoverable;
  const includesTax = !!opts.unitPriceIncludesTax;

  // If unit prices include tax, strip GST from the line value pool first so
  // tax-recoverable businesses do not capitalise the recoverable portion.
  const netPool = includesTax && gstAmount > 0 ? Math.max(0, round2(totalRaw - gstAmount)) : totalRaw;
  const netFactor = totalRaw > 0 ? netPool / totalRaw : 1;
  const goodsExTaxByKey = new Map<string, number>();
  for (const l of acceptedLines) {
    goodsExTaxByKey.set(l.key, round2(l.rawGoodsValue * netFactor));
  }

  // Deterministic reconciliation of goods ex-tax pool (cent rounding).
  if (acceptedLines.length > 0) {
    const allocatedSum = acceptedLines.reduce((s, l) => s + (goodsExTaxByKey.get(l.key) || 0), 0);
    const diff = round2(netPool - allocatedSum);
    if (Math.abs(diff) >= 0.01) {
      let largest = acceptedLines[0];
      for (const l of acceptedLines) if (l.rawGoodsValue > largest.rawGoodsValue) largest = l;
      goodsExTaxByKey.set(largest.key, round2((goodsExTaxByKey.get(largest.key) || 0) + diff));
    }
  }

  const nonRecoverableTax = taxRecoverable ? 0 : gstAmount;
  const allocatableExpenses = Math.max(0, round2((Number(opts.freightCost) || 0) + (Number(opts.otherCosts) || 0)));

  const expenseAlloc = allocateExpenses(
    allocatableExpenses,
    acceptedLines.map((l) => ({
      valueWeight: goodsExTaxByKey.get(l.key) || 0,
      quantityWeight: l.baseUnitQuantity,
      manual: l.manualExpenseAllocation,
    })),
    opts.allocationMethod,
  );
  const taxAlloc = allocateByWeights(
    nonRecoverableTax,
    acceptedLines.map((l) => goodsExTaxByKey.get(l.key) || 0),
  );

  const resultByKey = new Map<string, ReceiptCostLineResult>();
  acceptedLines.forEach((l, i) => {
    const goodsCostExTax = goodsExTaxByKey.get(l.key) || 0;
    const allocatedTax = round2(taxAlloc[i] || 0);
    const allocatedExpenses = round2(expenseAlloc[i] || 0);
    const landedLineCost = round2(goodsCostExTax + allocatedTax + allocatedExpenses);
    const landedUnitCost = l.baseUnitQuantity > 0 ? round4(landedLineCost / l.baseUnitQuantity) : 0;
    resultByKey.set(l.key, {
      ...l,
      goodsCostExTax,
      allocatedTax,
      allocatedExpenses,
      landedLineCost,
      landedUnitCost,
    });
  });

  const resultLines: ReceiptCostLineResult[] = normalized.map((l) => {
    const computed = resultByKey.get(l.key);
    if (computed) return computed;
    return {
      ...l,
      goodsCostExTax: 0,
      allocatedTax: 0,
      allocatedExpenses: 0,
      landedLineCost: 0,
      landedUnitCost: 0,
    };
  });

  return {
    lines: resultLines,
    totals: {
      goodsCostExTax: round2(resultLines.reduce((s, l) => s + l.goodsCostExTax, 0)),
      nonRecoverableTax: round2(resultLines.reduce((s, l) => s + l.allocatedTax, 0)),
      recoverableTax: taxRecoverable ? gstAmount : 0,
      allocatableExpenses,
      totalInventoryValue: round2(resultLines.reduce((s, l) => s + l.landedLineCost, 0)),
      acceptedBaseQuantity: roundQty(resultLines.reduce((s, l) => s + l.baseUnitQuantity, 0)),
      lineValueWeight: round2(resultLines.reduce((s, l) => s + l.goodsCostExTax, 0)),
    },
  };
}

export function calculateWeightedAverageCost(
  existingQty: number,
  existingAvgCost: number | null | undefined,
  receivedQty: number,
  landedUnitCost: number,
): { newQty: number; newAvgCost: number } {
  const qty = Number(existingQty) || 0;
  const cost = Number(existingAvgCost) || 0;
  const incomingQty = Math.max(0, Number(receivedQty) || 0);
  if (incomingQty <= 0) return { newQty: roundQty(qty), newAvgCost: round4(cost) };
  const newQty = roundQty(qty + incomingQty);
  const newAvgCost = qty > 0
    ? round4((qty * cost + incomingQty * landedUnitCost) / newQty)
    : round4(landedUnitCost);
  return { newQty, newAvgCost };
}

export function pricingMetrics(sellingPrice: number, cost: number) {
  const selling = Number(sellingPrice) || 0;
  const unitCost = Number(cost) || 0;
  const grossProfit = round2(selling - unitCost);
  const grossMarginPct = selling > 0 ? round2(((selling - unitCost) / selling) * 100) : 0;
  const markupPct = unitCost > 0 ? round2(((selling - unitCost) / unitCost) * 100) : 0;
  return { grossProfit, grossMarginPct, markupPct };
}
