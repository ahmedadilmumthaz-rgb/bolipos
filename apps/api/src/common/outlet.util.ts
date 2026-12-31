import { PrismaService } from "./prisma.service";
import type { PrismaClient } from "@prisma/client";

const OUTLET_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Client surface used by the helpers — satisfied by PrismaService or a transaction client. */
export type SettingsClient = Pick<PrismaClient, "outletSettings" | "tenantSettings" | "outlet" | "productOutlet" | "product">;

/** Per-outlet product overrides keyed by productId. */
export type ProductOverrides = Record<string, { sellingPrice: number | null; costPrice: number | null; stock: number | null }>;

/** Load ProductOutlet overrides for a product set in an outlet context. */
export async function getProductOverrides(
  prisma: SettingsClient,
  tenantId: string,
  outletId: string | null | undefined
): Promise<ProductOverrides> {
  if (!outletId) return {};
  const rows = await prisma.productOutlet.findMany({ where: { tenantId, outletId } });
  return Object.fromEntries(
    rows.map((r) => [r.productId, { sellingPrice: r.sellingPrice, costPrice: r.costPrice, stock: r.stock }])
  );
}

/** Apply outlet overrides onto a list of products (mutates in place). */
export function applyProductOverrides<T extends { id: string; sellingPrice: number; costPrice: number; stock: number }>(
  products: T[],
  overrides: ProductOverrides
): T[] {
  for (const p of products) {
    const o = overrides[p.id];
    if (!o) continue;
    if (o.sellingPrice != null) p.sellingPrice = o.sellingPrice;
    if (o.costPrice != null) p.costPrice = o.costPrice;
    if (o.stock != null) p.stock = o.stock;
  }
  return products;
}

/** Read a product's stock for an outlet (override if materialized, else base). */
export async function getOutletStock(
  prisma: SettingsClient,
  tenantId: string,
  outletId: string,
  productId: string
): Promise<number> {
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { stock: true } });
  if (!product) return 0;
  const override = await prisma.productOutlet.findUnique({
    where: { productId_outletId: { productId, outletId } },
    select: { stock: true },
  });
  return override?.stock ?? product.stock;
}

/**
 * Adjust a product's stock in an outlet context, lazily materializing a
 * ProductOutlet override from the base stock on first touch.
 */
export async function adjustOutletStock(
  prisma: SettingsClient,
  tenantId: string,
  outletId: string,
  productId: string,
  delta: number
): Promise<{ before: number; after: number }> {
  const key = { productId, outletId };
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { stock: true } });
  let override = await prisma.productOutlet.findUnique({ where: { productId_outletId: key } });
  const before = override?.stock ?? product?.stock ?? 0;
  if (!override) {
    await prisma.productOutlet.create({ data: { productId, outletId, tenantId, stock: before } });
    override = await prisma.productOutlet.findUnique({ where: { productId_outletId: key } });
  }
  const updated = await prisma.productOutlet.update({
    where: { productId_outletId: key },
    data: { stock: { increment: delta } },
  });
  return { before, after: updated.stock ?? 0 };
}

/** Roles allowed to switch between outlets (all others are scoped to an assigned outlet). */
export const SWITCHABLE_ROLES = ["administrator", "owner", "manager"];

export function isSwitchableRole(role?: string | null): boolean {
  return !!role && SWITCHABLE_ROLES.includes(role);
}

/**
 * Resolve operational settings for a request context: per-outlet settings when an
 * outlet is active, otherwise the tenant settings. Outlet settings are merged over
 * the tenant row so tenant-only fields (e.g. expiryAlertDays) remain available.
 */
export async function getSettingsForContext(
  prisma: SettingsClient,
  tenantId: string,
  outletId?: string | null
) {
  const tenantSettings = await prisma.tenantSettings
    .findUnique({ where: { tenantId } })
    .catch(() => null);
  if (!outletId) return tenantSettings;
  let settings = await prisma.outletSettings.findUnique({ where: { outletId } });
  if (!settings) {
    await seedOutletSettings(prisma, outletId, tenantId);
    settings = await prisma.outletSettings.findUnique({ where: { outletId } });
  }
  return { ...tenantSettings, ...settings };
}

/**
 * Read the next number for a document counter, honoring the outlet context,
 * and increment the counter on the matching settings row.
 */
export async function nextCounter(
  prisma: SettingsClient,
  tenantId: string,
  outletId: string | null | undefined,
  prefixField: string,
  nextField: string,
  defaultPrefix: string
): Promise<string> {
  const settings = await getSettingsForContext(prisma, tenantId, outletId);
  const prefix = (settings as any)?.[prefixField] || defaultPrefix;
  const next = (settings as any)?.[nextField] || 1;
  const data = { [nextField]: next + 1 };
  if (outletId) {
    await prisma.outletSettings.update({ where: { outletId }, data });
  } else {
    await prisma.tenantSettings.update({ where: { tenantId }, data });
  }
  return `${prefix}${String(next).padStart(5, "0")}`;
}

export function randomOutletCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += OUTLET_CODE_CHARS[Math.floor(Math.random() * OUTLET_CODE_CHARS.length)];
  }
  return code;
}

export async function generateUniqueOutletCode(prisma: SettingsClient): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = randomOutletCode();
    const existing = await prisma.outlet.findUnique({ where: { code } });
    if (!existing) return code;
  }
  return `${Date.now().toString(36).toUpperCase()}`;
}

/**
 * Create per-outlet settings for an outlet, copying the tenant's operational
 * defaults so each outlet starts with an isolated environment.
 */
export async function seedOutletSettings(
  prisma: SettingsClient,
  outletId: string,
  tenantId: string
) {
  const tenant = await prisma.tenantSettings.findUnique({ where: { tenantId } });
  if (!tenant) {
    await prisma.outletSettings.create({ data: { outletId, tenantId } });
    return;
  }
  await prisma.outletSettings.create({
    data: {
      outletId,
      tenantId,
      businessMode: tenant.businessMode,
      currency: tenant.currency,
      defaultTaxRate: tenant.defaultTaxRate,
      timezone: tenant.timezone,
      defaultPaymentMethod: tenant.defaultPaymentMethod,
      receiptHeader: tenant.receiptHeader,
      receiptFooter: tenant.receiptFooter,
      receiptShowPrices: tenant.receiptShowPrices,
      receiptPaperSize: tenant.receiptPaperSize,
      receiptColor: tenant.receiptColor,
      businessName: tenant.businessName,
      receiptLogo: tenant.receiptLogo,
      businessAddress: tenant.businessAddress,
      businessPhone: tenant.businessPhone,
      businessEmail: tenant.businessEmail,
      businessRegNo: tenant.businessRegNo,
      denominations: tenant.denominations,
      enabledPaymentMethods: tenant.enabledPaymentMethods,
      taxCalculationMode: tenant.taxCalculationMode,
      maxDiscountPercent: tenant.maxDiscountPercent,
      roundingMode: tenant.roundingMode,
      requireCustomer: tenant.requireCustomer,
      quickCashAmounts: tenant.quickCashAmounts,
      defaultPrinter: tenant.defaultPrinter,
      taxName: tenant.taxName,
      gstRate: tenant.gstRate,
      gstRegNo: tenant.gstRegNo,
      reservationBufferMin: tenant.reservationBufferMin,
      noShowGraceMin: tenant.noShowGraceMin,
      defaultGuestCount: tenant.defaultGuestCount,
      taxInclusivePricing: tenant.taxInclusivePricing,
      gstRecoverable: tenant.gstRecoverable,
      posView: tenant.posView,
      defaultPrepMinutes: tenant.defaultPrepMinutes,
      autoRouteToStation: tenant.autoRouteToStation,
      invoicePrefix: tenant.invoicePrefix,
      invoiceNextNumber: tenant.invoiceNextNumber,
      quotePrefix: tenant.quotePrefix,
      quoteNextNumber: tenant.quoteNextNumber,
      defaultTerms: tenant.defaultTerms,
      publicNotes: tenant.publicNotes,
      documentShowLogo: tenant.documentShowLogo,
      documentShowWatermark: tenant.documentShowWatermark,
      documentShowAmountWords: tenant.documentShowAmountWords,
      documentShowQR: tenant.documentShowQR,
      documentShowTaxBreakdown: tenant.documentShowTaxBreakdown,
      documentFooter: tenant.documentFooter,
      expenseBudgets: tenant.expenseBudgets,
      salesTargets: tenant.salesTargets,
      assetPrefix: tenant.assetPrefix,
      assetNextNumber: tenant.assetNextNumber,
      lowValueThreshold: tenant.lowValueThreshold,
      defaultDeprFrequency: tenant.defaultDeprFrequency,
      prPrefix: tenant.prPrefix,
      prNextNumber: tenant.prNextNumber,
      autoCreatePR: tenant.autoCreatePR,
      defaultPackageLabel: tenant.defaultPackageLabel,
      defaultPackageInstructions: tenant.defaultPackageInstructions,
    },
  });
}
