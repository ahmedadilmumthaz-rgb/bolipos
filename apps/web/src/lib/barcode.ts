/**
 * Barcode helpers. Hardware scanners and printed retail barcodes often pad
 * numeric codes with leading zeros (e.g. stored "12345" scanned as "00012345",
 * or vice versa). Matching should ignore leading zeros while keeping the
 * original value for storage/display.
 */

export function trimBarcode(value?: string | null): string {
  return (value ?? "").trim();
}

/** Canonical comparison key: lowercase + leading zeros stripped. */
export function canonicalBarcode(value?: string | null): string {
  const v = trimBarcode(value).toLowerCase();
  if (!v) return "";
  const stripped = v.replace(/^0+/, "");
  return stripped || "0";
}

/** Exact barcode comparison, tolerant of leading-zero padding. */
export function barcodesMatch(a?: string | null, b?: string | null): boolean {
  const na = trimBarcode(a).toLowerCase();
  const nb = trimBarcode(b).toLowerCase();
  if (!na || !nb) return false;
  if (na === nb) return true;
  return canonicalBarcode(na) === canonicalBarcode(nb);
}

/** Search-box match: raw substring OR leading-zero-insensitive substring. */
export function barcodeMatchesQuery(barcode?: string | null, query?: string | null): boolean {
  const nb = trimBarcode(barcode).toLowerCase();
  const nq = trimBarcode(query).toLowerCase();
  if (!nb || !nq) return false;
  if (nb.includes(nq)) return true;
  const cb = canonicalBarcode(nb);
  const cq = canonicalBarcode(nq);
  return !!cb && !!cq && cb.includes(cq);
}

/** Find a product by exact barcode or SKU (tolerant of leading zeros). */
export function findProductByCode<T extends { barcode?: string | null; sku?: string | null; variants?: { barcode?: string | null; sku?: string | null }[] }>(
  products: T[],
  code: string,
): T | undefined {
  const q = trimBarcode(code).toLowerCase();
  if (!q) return undefined;
  return products.find((p) =>
    barcodesMatch(p.barcode, code) ||
    (p.sku && p.sku.trim().toLowerCase() === q) ||
    (p.variants || []).some((v) => barcodesMatch(v.barcode, code) || (v.sku && v.sku.trim().toLowerCase() === q))
  );
}
