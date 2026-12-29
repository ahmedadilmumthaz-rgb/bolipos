/**
 * Barcode helpers. Hardware scanners often prepend zeros to numeric codes
 * (e.g. stored "12345" scanned as "00012345", or vice versa). Comparisons
 * ignore leading zeros while stored values keep their original form.
 */

export function trimBarcode(value?: string | null): string {
  return (value ?? "").trim();
}

/** Canonical comparison key: lowercase + leading zeros stripped ("0" for all-zero codes). */
export function canonicalBarcode(value?: string | null): string {
  const v = trimBarcode(value).toLowerCase();
  if (!v) return "";
  const stripped = v.replace(/^0+/, "");
  return stripped || "0";
}

/** Exact barcode equivalence, tolerant of leading-zero padding. */
export function barcodesEquivalent(a?: string | null, b?: string | null): boolean {
  const na = trimBarcode(a).toLowerCase();
  const nb = trimBarcode(b).toLowerCase();
  if (!na || !nb) return false;
  if (na === nb) return true;
  return canonicalBarcode(na) === canonicalBarcode(nb);
}
