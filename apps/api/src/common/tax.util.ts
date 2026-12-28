import { getSettingsForContext, SettingsClient } from "./outlet.util";

export interface TaxConfig {
  /** Effective tax percentage (gstRate, falling back to legacy defaultTaxRate). */
  rate: number;
  name: string;
  /** Item prices already include tax when true. */
  inclusive: boolean;
  regNo: string;
}

/** Normalise the tax-related fields of a settings row (tenant or outlet). */
export function taxConfigFromSettings(settings: any): TaxConfig {
  const gstRate = Number(settings?.gstRate) || 0;
  const defaultRate = Number(settings?.defaultTaxRate) || 0;
  return {
    rate: gstRate > 0 ? gstRate : defaultRate,
    name: (settings?.taxName || "GST").trim() || "GST",
    inclusive: !!settings?.taxInclusivePricing,
    regNo: settings?.gstRegNo || "",
  };
}

/** Resolve the tax configuration for a tenant/outlet context. */
export async function getTaxConfig(
  prisma: SettingsClient,
  tenantId: string,
  outletId?: string | null,
): Promise<TaxConfig> {
  const settings = await getSettingsForContext(prisma, tenantId, outletId);
  return taxConfigFromSettings(settings);
}

export interface TaxableProduct {
  isTaxable?: boolean | null;
  tax?: number | null;
  taxGroupId?: string | null;
  taxGroup?: { rate?: number | null } | null;
}

/**
 * Effective rate for a product:
 * - explicitly non-taxable → 0
 * - product-specific rate → that rate
 * - assigned tax group → the group's rate
 * - otherwise → the store's configured default rate
 */
export function productTaxRate(product: TaxableProduct | null | undefined, fallbackRate: number): number {
  if (!product) return fallbackRate;
  if (product.isTaxable === false) return 0;
  if (product.tax && product.tax > 0) return Number(product.tax);
  if (product.taxGroup) return Number(product.taxGroup.rate) || 0;
  return fallbackRate;
}

export interface TaxableLine {
  productId?: string | null;
  quantity: number;
  unitPrice: number;
}

export const roundMoney = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Load product → effective tax rate for a set of product ids. */
export async function loadProductTaxRates(
  prisma: SettingsClient,
  tenantId: string,
  productIds: (string | null | undefined)[],
  cfg: TaxConfig,
): Promise<Map<string, number>> {
  const ids = [...new Set(productIds.filter((id): id is string => !!id))];
  if (ids.length === 0) return new Map();
  const products = await prisma.product.findMany({
    where: { id: { in: ids }, tenantId },
    select: { id: true, isTaxable: true, tax: true, taxGroupId: true, taxGroup: { select: { rate: true } } },
  });
  return new Map(products.map((p) => [p.id, productTaxRate(p as TaxableProduct, cfg.rate)]));
}

/**
 * Compute document totals.
 * Returns `subtotal` (net of tax), `tax`, and `total`.
 * - Exclusive pricing: subtotal = gross line sum; total = subtotal + tax.
 * - Inclusive pricing: line prices already contain tax; subtotal = gross - tax;
 *   total = gross.
 */
export function computeDocumentTaxes(lines: TaxableLine[], rates: Map<string, number>, cfg: TaxConfig) {
  const gross = lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
  let tax = 0;
  for (const line of lines) {
    const rate = line.productId && rates.has(line.productId) ? rates.get(line.productId)! : cfg.rate;
    if (!rate) continue;
    const amount = line.quantity * line.unitPrice;
    tax += cfg.inclusive ? (amount * rate) / (100 + rate) : (amount * rate) / 100;
  }
  tax = roundMoney(tax);
  if (cfg.inclusive) {
    const total = roundMoney(gross);
    const subtotal = roundMoney(gross - tax);
    return { subtotal, tax, total };
  }
  const subtotal = roundMoney(gross);
  return { subtotal, tax, total: roundMoney(subtotal + tax) };
}
