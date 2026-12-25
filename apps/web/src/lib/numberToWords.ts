const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function convertBelow1000(n: number): string {
  if (n === 0) return "";
  const parts: string[] = [];
  if (n >= 100) { parts.push(ones[Math.floor(n / 100)] + " Hundred"); n %= 100; }
  if (n >= 20) { parts.push(tens[Math.floor(n / 10)]); n %= 10; }
  if (n > 0) { parts.push(ones[n]); }
  return parts.join(" ");
}

export function numberToWords(amount: number): string {
  if (amount === 0) return "Zero";
  const num = Math.floor(amount);
  const decimal = Math.round((amount - num) * 100);
  const parts: string[] = [];
  let n = num;
  if (n >= 1_000_000) { const m = Math.floor(n / 1_000_000); parts.push(convertBelow1000(m) + " Million"); n %= 1_000_000; }
  if (n >= 1_000) { const t = Math.floor(n / 1_000); parts.push(convertBelow1000(t) + " Thousand"); n %= 1_000; }
  if (n > 0) { parts.push(convertBelow1000(n)); }
  const result = parts.join(" ");
  if (decimal > 0) {
    return `${result} Rufiyaa and ${decimal} Laari`;
  }
  return `${result} Rufiyaa Only`;
}
