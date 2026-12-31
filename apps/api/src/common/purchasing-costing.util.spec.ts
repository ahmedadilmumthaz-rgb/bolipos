import {
  allocateByWeights,
  calculateLandedCosts,
  calculateWeightedAverageCost,
  pricingMetrics,
} from "./purchasing-costing.util";

describe("purchasing costing", () => {
  it("allocates pools deterministically with exact rounding reconciliation", () => {
    const allocations = allocateByWeights(100.01, [1, 1, 1]);
    expect(allocations.reduce((s, n) => s + n, 0)).toBeCloseTo(100.01, 2);
    expect(allocations.map((n) => Math.round(n * 100))).toEqual([3334, 3334, 3333]);
  });

  it("converts purchase units to base inventory units and calculates landed cost (GST non-recoverable)", () => {
    const result = calculateLandedCosts(
      [{ key: "a", acceptedQuantity: 10, unitCost: 100, conversionFactor: 12 }],
      { unitPriceIncludesTax: false, gstAmount: 80, freightCost: 120, otherCosts: 0, taxRecoverable: false, allocationMethod: "value" },
    );
    const line = result.lines[0];
    expect(line.baseUnitQuantity).toBe(120);
    expect(line.goodsCostExTax).toBe(1000);
    expect(line.allocatedTax).toBe(80);
    expect(line.allocatedExpenses).toBe(120);
    expect(line.landedLineCost).toBe(1200);
    expect(line.landedUnitCost).toBe(10);
    expect(result.totals.totalInventoryValue).toBe(1200);
  });

  it("excludes recoverable GST from inventory cost", () => {
    const result = calculateLandedCosts(
      [{ key: "a", acceptedQuantity: 10, unitCost: 100, conversionFactor: 1 }],
      { unitPriceIncludesTax: false, gstAmount: 80, freightCost: 20, otherCosts: 0, taxRecoverable: true, allocationMethod: "value" },
    );
    expect(result.lines[0].allocatedTax).toBe(0);
    expect(result.lines[0].landedLineCost).toBe(1020);
    expect(result.totals.recoverableTax).toBe(80);
  });

  it("strips included GST for recoverable tax and includes it for non-recoverable tax", () => {
    const line = [{ key: "a", acceptedQuantity: 2, unitCost: 108, conversionFactor: 1 }];
    const recoverable = calculateLandedCosts(line, {
      unitPriceIncludesTax: true, gstAmount: 16, freightCost: 0, otherCosts: 0, taxRecoverable: true, allocationMethod: "value",
    });
    expect(recoverable.lines[0].goodsCostExTax).toBe(200);
    expect(recoverable.lines[0].landedLineCost).toBe(200);

    const nonRecoverable = calculateLandedCosts(line, {
      unitPriceIncludesTax: true, gstAmount: 16, freightCost: 0, otherCosts: 0, taxRecoverable: false, allocationMethod: "value",
    });
    expect(nonRecoverable.lines[0].goodsCostExTax).toBe(200);
    expect(nonRecoverable.lines[0].allocatedTax).toBe(16);
    expect(nonRecoverable.lines[0].landedLineCost).toBe(216);
  });

  it("allocates expenses by quantity, value and manual", () => {
    const lines = [
      { key: "a", acceptedQuantity: 1, unitCost: 100, conversionFactor: 1 },
      { key: "b", acceptedQuantity: 3, unitCost: 100, conversionFactor: 1 },
    ];
    const byQty = calculateLandedCosts(lines, { unitPriceIncludesTax: false, gstAmount: 0, freightCost: 40, otherCosts: 0, taxRecoverable: false, allocationMethod: "quantity" });
    expect(byQty.lines.map((l) => l.allocatedExpenses)).toEqual([10, 30]);
    const byVal = calculateLandedCosts(lines, { unitPriceIncludesTax: false, gstAmount: 0, freightCost: 40, otherCosts: 0, taxRecoverable: false, allocationMethod: "value" });
    expect(byVal.lines.map((l) => l.allocatedExpenses)).toEqual([10, 30]);
    const manual = calculateLandedCosts(
      lines.map((l, i) => ({ ...l, manualExpenseAllocation: i === 0 ? 5 : 35 })),
      { unitPriceIncludesTax: false, gstAmount: 0, freightCost: 40, otherCosts: 0, taxRecoverable: false, allocationMethod: "manual" },
    );
    expect(manual.lines.map((l) => l.allocatedExpenses)).toEqual([5, 35]);
  });

  it("does not allocate expenses or tax to damaged / rejected / missing quantities", () => {
    const result = calculateLandedCosts(
      [{ key: "a", acceptedQuantity: 8, damagedQuantity: 1, missingQuantity: 1, rejectedQuantity: 0, unitCost: 100, conversionFactor: 1 }],
      { unitPriceIncludesTax: false, gstAmount: 80, freightCost: 100, otherCosts: 0, taxRecoverable: false, allocationMethod: "value" },
    );
    expect(result.totals.acceptedBaseQuantity).toBe(8);
    expect(result.totals.goodsCostExTax).toBe(800);
    expect(result.lines[0].landedLineCost).toBe(980);
    expect(result.lines[0].landedUnitCost).toBe(122.5);
  });

  it("calculates weighted average cost including zero-stock case", () => {
    expect(calculateWeightedAverageCost(10, 100, 20, 120)).toEqual({ newQty: 30, newAvgCost: 113.3333 });
    expect(calculateWeightedAverageCost(0, 0, 5, 40)).toEqual({ newQty: 5, newAvgCost: 40 });
  });

  it("calculates margin and markup", () => {
    const p = pricingMetrics(150, 100);
    expect(p.grossProfit).toBe(50);
    expect(p.grossMarginPct).toBe(33.33);
    expect(p.markupPct).toBe(50);
  });
});
