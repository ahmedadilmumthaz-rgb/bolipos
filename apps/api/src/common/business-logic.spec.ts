// Unit tests for core business logic — no database dependencies

// ── Tax Calculation ───────────────────────────────────────

interface Product {
  sellingPrice: number;
  isTaxable?: boolean;
  tax?: number;
  taxGroup?: { rate: number };
}

function calcUnitTax(product: Product): number {
  if (product.isTaxable === false) return 0;
  const rate = product.tax ?? product.taxGroup?.rate ?? 0;
  return (rate / 100) * product.sellingPrice;
}

describe("calcUnitTax", () => {
  it("returns 0 when product is not taxable", () => {
    expect(calcUnitTax({ sellingPrice: 100, isTaxable: false })).toBe(0);
  });

  it("uses product.tax rate when available", () => {
    expect(calcUnitTax({ sellingPrice: 200, tax: 8, isTaxable: true })).toBe(16);
  });

  it("uses taxGroup.rate when product.tax is not set", () => {
    expect(calcUnitTax({ sellingPrice: 200, taxGroup: { rate: 8 }, isTaxable: true })).toBe(16);
  });

  it("prefers product.tax over taxGroup.rate", () => {
    expect(calcUnitTax({ sellingPrice: 100, tax: 5, taxGroup: { rate: 8 }, isTaxable: true })).toBe(5);
  });

  it("returns 0 when no tax rate is set and isTaxable is undefined", () => {
    expect(calcUnitTax({ sellingPrice: 100 })).toBe(0);
  });

  it("returns 0 when sellingPrice is 0", () => {
    expect(calcUnitTax({ sellingPrice: 0, tax: 8, isTaxable: true })).toBe(0);
  });
});

// ── Depreciation Calculation ──────────────────────────────

interface Asset {
  cost: number;
  salvageValue: number;
  usefulLifeYears: number;
  depreciationMethod: string;
  accountingNetBookValue: number;
  accountingAccumulatedDepreciation: number;
}

function calcStraightLineDepreciation(asset: Asset): number {
  return (asset.cost - asset.salvageValue) / asset.usefulLifeYears / 12;
}

function calcDecliningDepreciation(asset: Asset): number {
  const annualRate = 2 / asset.usefulLifeYears;
  const base = asset.accountingNetBookValue > 0 ? asset.accountingNetBookValue : asset.cost;
  return base * annualRate / 12;
}

describe("Straight-Line Depreciation", () => {
  it("calculates correct monthly amount", () => {
    const asset: Asset = { cost: 15000, salvageValue: 0, usefulLifeYears: 5, depreciationMethod: "straight-line", accountingNetBookValue: 15000, accountingAccumulatedDepreciation: 0 };
    expect(calcStraightLineDepreciation(asset)).toBe(250);
  });

  it("accounts for salvage value", () => {
    const asset: Asset = { cost: 15000, salvageValue: 3000, usefulLifeYears: 5, depreciationMethod: "straight-line", accountingNetBookValue: 12000, accountingAccumulatedDepreciation: 0 };
    expect(calcStraightLineDepreciation(asset)).toBe(200);
  });

  it("returns correct amount for 3-year asset", () => {
    const asset: Asset = { cost: 3600, salvageValue: 0, usefulLifeYears: 3, depreciationMethod: "straight-line", accountingNetBookValue: 3600, accountingAccumulatedDepreciation: 0 };
    expect(calcStraightLineDepreciation(asset)).toBe(100);
  });
});

describe("Declining Balance Depreciation", () => {
  it("calculates correct monthly amount", () => {
    const asset: Asset = { cost: 10000, salvageValue: 0, usefulLifeYears: 5, depreciationMethod: "declining", accountingNetBookValue: 10000, accountingAccumulatedDepreciation: 0 };
    // Annual rate = 2/5 = 0.4, Monthly = 10000 * 0.4 / 12 = 333.33
    expect(calcDecliningDepreciation(asset)).toBeCloseTo(333.33, 1);
  });

  it("uses net book value when positive", () => {
    const asset: Asset = { cost: 10000, salvageValue: 0, usefulLifeYears: 5, depreciationMethod: "declining", accountingNetBookValue: 6000, accountingAccumulatedDepreciation: 4000 };
    // Annual rate = 2/5 = 0.4, Monthly = 6000 * 0.4 / 12 = 200
    expect(calcDecliningDepreciation(asset)).toBe(200);
  });

  it("falls back to cost when net book value is 0", () => {
    const asset: Asset = { cost: 10000, salvageValue: 0, usefulLifeYears: 5, depreciationMethod: "declining", accountingNetBookValue: 0, accountingAccumulatedDepreciation: 10000 };
    expect(calcDecliningDepreciation(asset)).toBeCloseTo(333.33, 1);
  });
});

// ── Split Bill Distribution ──────────────────────────────

function distributeQuantities(qty: number, splitCount: number, amounts: number[], grandTotal: number): number[] {
  const dist = amounts.map((a) => Math.floor(qty * (a / grandTotal)));
  const distributed = dist.reduce((a, b) => a + b, 0);
  const remainder = qty - distributed;
  const fractions = amounts.map((a) => (qty * (a / grandTotal)) % 1);
  for (let r = 0; r < remainder; r++) {
    const maxIdx = fractions.indexOf(Math.max(...fractions));
    dist[maxIdx]++;
    fractions[maxIdx] = 0;
  }
  return dist;
}

describe("distributeQuantities", () => {
  it("distributes evenly for equal splits", () => {
    const result = distributeQuantities(10, 2, [50, 50], 100);
    expect(result).toEqual([5, 5]);
    expect(result.reduce((a, b) => a + b, 0)).toBe(10);
  });

  it("distributes proportionally for unequal splits", () => {
    const result = distributeQuantities(10, 2, [75, 25], 100);
    expect(result).toEqual([8, 2]);
    expect(result.reduce((a, b) => a + b, 0)).toBe(10);
  });

  it("handles remainder correctly (rounding)", () => {
    const result = distributeQuantities(3, 3, [33.33, 33.33, 33.34], 100);
    expect(result.reduce((a, b) => a + b, 0)).toBe(3);
  });

  it("handles single split", () => {
    const result = distributeQuantities(5, 1, [100], 100);
    expect(result).toEqual([5]);
  });

  it("does not inflate total quantity", () => {
    const result = distributeQuantities(1, 3, [33.33, 33.33, 33.34], 100);
    expect(result.reduce((a, b) => a + b, 0)).toBe(1);
    result.forEach((v) => expect(v).toBeLessThanOrEqual(1));
  });
});

// ── Capital Allowance ─────────────────────────────────────

function calcCapitalAllowance(openingValue: number, rate: number, previousClosingValue?: number): { openingValue: number; allowanceAmount: number; closingValue: number } {
  const ov = previousClosingValue ?? openingValue;
  const allowance = ov * (rate / 100);
  return { openingValue: ov, allowanceAmount: allowance, closingValue: ov - allowance };
}

describe("calcCapitalAllowance", () => {
  it("calculates first year allowance", () => {
    const result = calcCapitalAllowance(10000, 20);
    expect(result.allowanceAmount).toBe(2000);
    expect(result.closingValue).toBe(8000);
  });

  it("carries forward closing value as opening", () => {
    const year1 = calcCapitalAllowance(10000, 20);
    const year2 = calcCapitalAllowance(0, 20, year1.closingValue);
    expect(year2.openingValue).toBe(8000);
    expect(year2.allowanceAmount).toBe(1600);
    expect(year2.closingValue).toBe(6400);
  });

  it("handles 33.33% computer rate", () => {
    const result = calcCapitalAllowance(30000, 33.33);
    expect(result.allowanceAmount).toBeCloseTo(9999, 0);
    expect(result.closingValue).toBeCloseTo(20001, 0);
  });
});

// ── Grand Total ───────────────────────────────────────────

function calcGrandTotal(subtotal: number, totalTax: number, discount: number, discountType: "percent" | "fixed", redeemValue: number): { computedDiscount: number; grandTotal: number } {
  const computedDiscount = discountType === "percent" ? subtotal * (discount / 100) : discount;
  const grandTotal = Math.max(0, subtotal + totalTax - computedDiscount - redeemValue);
  return { computedDiscount, grandTotal };
}

describe("calcGrandTotal", () => {
  it("subtracts fixed discount", () => {
    const result = calcGrandTotal(100, 8, 10, "fixed", 0);
    expect(result.grandTotal).toBe(98);
  });

  it("subtracts percentage discount", () => {
    const result = calcGrandTotal(100, 8, 10, "percent", 0);
    expect(result.computedDiscount).toBe(10);
    expect(result.grandTotal).toBe(98);
  });

  it("subtracts loyalty redemption", () => {
    const result = calcGrandTotal(100, 8, 0, "fixed", 5);
    expect(result.grandTotal).toBe(103);
  });

  it("does not go below zero", () => {
    const result = calcGrandTotal(10, 0, 100, "fixed", 50);
    expect(result.grandTotal).toBe(0);
  });

  it("applies all deductions together", () => {
    const result = calcGrandTotal(200, 16, 10, "percent", 20);
    expect(result.computedDiscount).toBe(20);
    expect(result.grandTotal).toBe(176);
  });
});

// ── Permission Resolution ─────────────────────────────────

const HARDCODED_DEFAULTS: Record<string, string[]> = {
  cashier: ["can_discount"],
  manager: ["can_refund", "can_void", "can_discount", "can_view_reports", "can_adjust_inventory", "can_verify_payments", "can_view_accounting"],
};

function resolvePermissions(
  userPermissions: string | null,
  role: string,
  roleOverrides: Record<string, string[]> | null,
): string[] {
  // Per-user override takes precedence
  if (userPermissions) {
    try { return JSON.parse(userPermissions); } catch {}
  }
  // Tenant role overrides
  if (roleOverrides && roleOverrides[role]) {
    return roleOverrides[role];
  }
  // Code defaults
  return HARDCODED_DEFAULTS[role] || [];
}

describe("resolvePermissions", () => {
  it("uses user permissions when set (per-user override)", () => {
    const result = resolvePermissions('["can_manage_users"]', "cashier", null);
    expect(result).toEqual(["can_manage_users"]);
  });

  it("uses role overrides from tenant settings when no user override", () => {
    const overrides = { cashier: ["can_refund", "can_void"] };
    const result = resolvePermissions(null, "cashier", overrides);
    expect(result).toEqual(["can_refund", "can_void"]);
  });

  it("falls back to hardcoded defaults when no overrides exist", () => {
    const result = resolvePermissions(null, "manager", null);
    expect(result).toContain("can_discount");
    expect(result).toContain("can_view_reports");
  });

  it("user override beats tenant role override", () => {
    const overrides = { cashier: ["can_refund"] };
    const result = resolvePermissions('["can_manage_settings"]', "cashier", overrides);
    expect(result).toEqual(["can_manage_settings"]);
    expect(result).not.toContain("can_refund");
  });

  it("returns empty array for unknown role with no overrides", () => {
    const result = resolvePermissions(null, "unknown_role", null);
    expect(result).toEqual([]);
  });

  it("handles invalid JSON gracefully", () => {
    const result = resolvePermissions("{invalid}", "cashier", null);
    expect(result).toEqual(["can_discount"]);
  });
});
