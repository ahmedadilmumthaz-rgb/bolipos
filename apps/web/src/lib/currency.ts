const CURRENCY_KEY = "pos_currency";
const DEFAULT_CURRENCY = "MVR";

export function getCurrency(): string {
  if (typeof window === "undefined") return DEFAULT_CURRENCY;
  try {
    return localStorage.getItem(CURRENCY_KEY) || DEFAULT_CURRENCY;
  } catch {
    return DEFAULT_CURRENCY;
  }
}

export function setCurrency(currency: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CURRENCY_KEY, currency);
  } catch {}
}

export function formatCurrency(amount: number, currency?: string): string {
  const cur = currency || getCurrency();
  return `${cur} ${typeof amount === "number" ? amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : amount}`;
}
