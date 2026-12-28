import { assetUrl } from "./api";

interface ReceiptSettings {
  businessName?: string;
  receiptLogo?: string;
  receiptHeader?: string;
  receiptFooter?: string;
  receiptShowPrices?: boolean;
  receiptPaperSize?: string;
  receiptColor?: string;
  currency?: string;
  gstRegNo?: string;
  taxName?: string;
  taxInclusivePricing?: boolean;
  businessAddress?: string;
  businessPhone?: string;
  businessEmail?: string;
  businessRegNo?: string;
}

interface ReceiptData {
  title?: string;
  saleId?: string;
  customerName?: string;
  tableName?: string;
  items: { name: string; qty: number; totalPrice: number; modifiers?: string }[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paymentMethod: string;
  date?: string;
}

export function generateModernReceiptHtml(settings: ReceiptSettings, data: ReceiptData): string {
  const isThermal = settings.receiptPaperSize === "80mm" || settings.receiptPaperSize === "58mm";
  if (isThermal) return generateThermalReceipt(settings, data);
  return generateA4Receipt(settings, data);
}

function taxLabelOf(settings: ReceiptSettings): string {
  return (settings.taxName || "GST").trim() || "GST";
}

function taxLineLabel(settings: ReceiptSettings): string {
  return `${taxLabelOf(settings)}${settings.taxInclusivePricing ? " (included)" : ""}`;
}

/** Tax registration line shown on every receipt when configured. */
function taxRegistrationLine(settings: ReceiptSettings): string {
  const reg = settings.gstRegNo?.trim();
  return reg ? `${taxLabelOf(settings)} Reg No: ${reg}` : "";
}

function generateA4Receipt(settings: ReceiptSettings, data: ReceiptData): string {
  const currency = settings.currency || "MVR";
  const bizName = settings.businessName || "Receipt";
  const bizAddr = settings.businessAddress || "";
  const bizPhone = settings.businessPhone || "";
  const bizEmail = settings.businessEmail || "";
  const taxRegLine = taxRegistrationLine(settings);
  const bizRegNo = settings.businessRegNo || "";
  const logoUrl = settings.receiptLogo ? assetUrl(settings.receiptLogo) : null;
  const date = data.date || new Date().toLocaleString();
  const itemsHtml = data.items.map((item, idx) => `
    <tr${idx % 2 === 1 ? ' style="background:#FAFBFC"' : ""}>
      <td style="padding:10px 12px;border-bottom:1px solid var(--border);color:var(--muted);font-size:12px">${idx + 1}</td>
      <td style="padding:10px 12px;border-bottom:1px solid var(--border)"><span style="font-weight:600">${item.name}</span>${item.modifiers ? ` <span style="color:var(--muted);font-size:11px">(${item.modifiers})</span>` : ""}</td>
      <td style="padding:10px 12px;border-bottom:1px solid var(--border);text-align:center">${item.qty}</td>
      <td style="padding:10px 12px;border-bottom:1px solid var(--border);text-align:right;font-weight:600">${currency} ${item.totalPrice.toFixed(2)}</td>
    </tr>`).join("");
  const paidHtml = data.paymentMethod ? `<p style="color:var(--muted);font-size:12px;margin-top:4px">Paid via ${data.paymentMethod.replace(/_/g, " ")}</p>` : "";

  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Receipt</title>
<style>
:root{--primary:#4F46E5;--text:#0F172A;--muted:#64748B;--border:#E2E8F0;--bg:#F8FAFC}
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--text);padding:40px}
.doc{max-width:1100px;margin:auto;background:#fff;border-radius:16px;padding:50px;box-shadow:0 1px 3px rgba(0,0,0,.08);position:relative}
.header{display:flex;justify-content:space-between;gap:40px;border-bottom:1px solid var(--border);padding-bottom:24px}
.logo-area{display:flex;align-items:center;gap:12px}.logo-img{max-height:48px;max-width:160px;object-fit:contain}.logo-text{font-size:24px;font-weight:800;color:var(--primary)}
.company p{color:var(--muted);line-height:1.6;font-size:13px}
.doc-title{text-align:right}.doc-title h1{font-size:36px;font-weight:800;margin-bottom:12px}
.doc-meta{display:grid;grid-template-columns:auto auto;gap:8px 32px;font-size:13px}
.doc-meta span:first-child{color:var(--muted)}
.section{padding:20px 0;border-bottom:1px solid var(--border)}
.section-title{font-size:11px;text-transform:uppercase;letter-spacing:1px;color:var(--primary);margin-bottom:14px;font-weight:700}
.customer h3{font-size:16px;margin-bottom:6px}.customer p{color:var(--muted);line-height:1.6;font-size:13px}
table{width:100%;border-collapse:collapse}thead th{text-align:left;padding:10px 12px;font-size:11px;font-weight:600;color:var(--muted);text-transform:uppercase;background:#F8FAFC;border-bottom:2px solid var(--border)}
td{padding:10px 12px;border-bottom:1px solid var(--border);font-size:13px}
.summary{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:24px;max-width:500px;margin-left:auto}
.card{border:1px solid var(--border);border-radius:12px;padding:16px 20px}.card h4{font-size:11px;color:var(--muted);margin-bottom:12px;font-weight:600;text-transform:uppercase}
.line{display:flex;justify-content:space-between;margin-bottom:8px;font-size:13px}.line span:first-child{color:var(--muted)}
.total-card{text-align:center;background:linear-gradient(135deg,#EEF2FF,#E0E7FF)}.total-card h5{font-size:11px;color:var(--muted);font-weight:500;margin-bottom:8px}
.grand-total{font-size:36px;font-weight:800;color:var(--primary)}
.note-section p{color:var(--muted);font-size:13px;line-height:1.6;white-space:pre-line}
.footer{padding-top:16px;text-align:center;border-top:1px solid var(--border);margin-top:16px}
.footer p{color:var(--muted);font-size:12px}
@media(max-width:900px){.header,.summary{flex-direction:column}.doc-title{text-align:left}}
@media print{@page{size:A4 portrait;margin:6mm}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}body{background:white;padding:0;font-size:8px}.doc{box-shadow:none;border-radius:0;max-width:100%;padding:12px}.header{padding-bottom:10px;gap:16px}.logo-img{max-height:24px}.logo-text{font-size:14px}.company p{font-size:8px;line-height:1.3}.doc-title h1{font-size:18px;margin-bottom:6px}.doc-meta{font-size:9px;gap:4px 16px}.section{padding:6px 0}.section-title{font-size:8px;margin-bottom:4px}.customer h3{font-size:10px}.customer p{font-size:8px}th{padding:4px 6px;font-size:8px}td{padding:3px 6px;font-size:8px}.summary{margin-top:6px;gap:8px}.card{padding:6px 10px;border-radius:6px}.card h4{font-size:8px;margin-bottom:4px}.line{font-size:8px;margin-bottom:2px}.grand-total{font-size:18px}.note-section p{font-size:8px}.footer{padding-top:6px;margin-top:6px}.footer p{font-size:7px}}</style></head><body>
<div class="doc">
<div class="header"><div class="company">
<div class="logo-area">${logoUrl ? `<img src="${logoUrl}" class="logo-img" alt=""/>` : `<span class="logo-text">${bizName}</span>`}</div>
<p>${bizAddr ? bizAddr + "<br>" : ""}${bizPhone ? bizPhone + "<br>" : ""}${bizEmail ? bizEmail + "<br>" : ""}${taxRegLine}${bizRegNo ? `${taxRegLine ? " · " : ""}Reg: ${bizRegNo}` : ""}</p></div>
<div class="doc-title"><h1>RECEIPT</h1>
<div class="doc-meta"><span>Date</span><strong>${date}</strong>${data.saleId ? `<span>#</span><strong>${data.saleId.slice(0, 8).toUpperCase()}</strong>` : ""}</div></div></div>
${data.customerName ? `<div class="section"><div class="section-title">Customer</div><div class="customer"><h3>${data.customerName}</h3>${data.tableName ? `<p>Table: ${data.tableName}</p>` : ""}</div></div>` : ""}
<div class="section"><table><thead><tr><th style="width:32px">#</th><th>Item</th><th style="width:48px;text-align:center">Qty</th><th style="width:100px;text-align:right">Total</th></tr></thead><tbody>${itemsHtml}</tbody></table>
<div class="summary"><div class="card"><h4>Summary</h4><div class="line"><span>Subtotal</span><strong>${currency} ${data.subtotal.toFixed(2)}</strong></div>${data.discount > 0 ? `<div class="line"><span>Discount</span><strong style="color:#dc2626">-${currency} ${data.discount.toFixed(2)}</strong></div>` : ""}${data.tax > 0 ? `<div class="line"><span>${taxLineLabel(settings)}</span><strong>${currency} ${data.tax.toFixed(2)}</strong></div>` : ""}</div>
<div class="card total-card"><h5>TOTAL</h5><div class="grand-total">${currency} ${data.total.toFixed(2)}</div>${paidHtml}</div></div></div>
${settings.receiptFooter ? `<div class="footer"><p>${settings.receiptFooter}</p></div>` : `<div class="footer"><p>Thank you for your business!</p></div>`}
</div></body></html>`;
}

function generateThermalReceipt(settings: ReceiptSettings, data: ReceiptData): string {
  const color = settings.receiptColor || "#4F46E5";
  const currency = settings.currency || "MVR";
  const taxRegLine = taxRegistrationLine(settings);
  const bizRegNo = settings.businessRegNo || "";
  const narrow = settings.receiptPaperSize === "58mm";
  const maxW = narrow ? "240px" : "300px";
  const fs = narrow ? "10px" : "12px";
  const hfs = narrow ? "13px" : "16px";
  const logo = settings.receiptLogo ? assetUrl(settings.receiptLogo) : null;
  const date = data.date || new Date().toLocaleString();
  const itemsHtml = data.items.map((item) => `
    <tr>
      <td style="padding:3px 0;font-size:${fs}">${item.qty}x ${item.name}${item.modifiers ? ` <span style="color:#94a3b8;font-size:${narrow ? "9px" : "11px"}">(${item.modifiers})</span>` : ""}</td>
      <td style="padding:3px 0;font-size:${fs};text-align:right;white-space:nowrap">${currency} ${item.totalPrice.toFixed(2)}</td>
    </tr>`).join("");

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Receipt</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,-apple-system,sans-serif;margin:0;padding:${narrow ? "12px" : "16px"};color:#0F172A;font-size:${fs}}
.receipt{max-width:${maxW};margin:0 auto}
.header{text-align:center;margin-bottom:8px}
.header img{max-width:100px;max-height:40px;object-fit:contain;margin-bottom:4px}
.header .name{font-size:${hfs};font-weight:700;color:${color};margin-bottom:2px}
.header .info{font-size:${narrow ? "9px" : "11px"};color:#64748B}
hr{border:none;border-top:1px dashed #CBD5E1;margin:6px 0}
table{width:100%;border-collapse:collapse}
th{text-align:left;padding:3px 0;font-size:${narrow ? "9px" : "11px"};color:#64748B;border-bottom:1px dashed #CBD5E1}
td{padding:3px 0;vertical-align:top}
.totals{margin-top:4px;text-align:right}
.totals .line{display:flex;justify-content:space-between;padding:2px 0;font-size:${fs}}
.totals .line span:first-child{color:#64748B}
.totals .grand{border-top:1px dashed #CBD5E1;margin-top:4px;padding-top:4px;font-size:${hfs};font-weight:700;color:${color}}
.footer{text-align:center;margin-top:8px;font-size:${narrow ? "9px" : "11px"};color:#64748B}
@page{margin:0;size:${settings.receiptPaperSize || "80mm"} auto}
@media print{*{print-color-adjust:exact;-webkit-print-color-adjust:exact}body{padding:${narrow ? "8px" : "12px"}}}
</style></head><body>
<div class="receipt">
<div class="header">
${logo ? `<img src="${logo}" alt=""/>` : ""}
<div class="name">${settings.businessName || "Receipt"}</div>
${settings.receiptHeader ? `<div class="info" style="font-weight:600">${settings.receiptHeader}</div>` : ""}
${taxRegLine ? `<div class="info" style="font-weight:600">${taxRegLine}</div>` : ""}
${bizRegNo ? `<div class="info">Reg No: ${bizRegNo}</div>` : ""}
<div class="info">${date}</div>
${data.saleId ? `<div class="info">#${data.saleId.slice(0, 8).toUpperCase()}</div>` : ""}
${data.customerName ? `<div class="info">${data.customerName}</div>` : ""}
${data.tableName ? `<div class="info">Table: ${data.tableName}</div>` : ""}
</div>
<hr>
<table><thead><tr><th>Item</th><th style="text-align:right">Amount</th></tr></thead>
<tbody>${itemsHtml}</tbody></table>
<hr>
<div class="totals">
<div class="line"><span>Subtotal</span><span>${currency} ${data.subtotal.toFixed(2)}</span></div>
${data.discount > 0 ? `<div class="line"><span>Discount</span><span style="color:#DC2626">-${currency} ${data.discount.toFixed(2)}</span></div>` : ""}
${data.tax > 0 ? `<div class="line"><span>${taxLineLabel(settings)}</span><span>${currency} ${data.tax.toFixed(2)}</span></div>` : ""}
<div class="grand"><span>Total</span><span>${currency} ${data.total.toFixed(2)}</span></div>
</div>
${data.paymentMethod ? `<div style="text-align:center;font-size:${fs};color:#64748B;margin-top:4px">Paid via ${data.paymentMethod.replace(/_/g, " ")}</div>` : ""}
<hr>
${settings.receiptFooter ? `<div class="footer">${settings.receiptFooter}</div>` : ""}
<div class="footer">Thank you!</div>
</div></body></html>`;
}
