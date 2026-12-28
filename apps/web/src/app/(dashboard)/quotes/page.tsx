"use client";

import { useEffect, useState, useRef } from "react";
import {ClipboardList} from "lucide-react";

import {api, cachedGet, assetUrl} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {numberToWords} from "@/lib/numberToWords";
import {DOCUMENT_CSS} from "@/lib/documentCss";
import {formatCurrency} from "@/lib/currency";
import {
  Button, Badge, Input, Select, Card, CardBody, EmptyState,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

interface Customer { id: string; name: string; }

export default function QuotesPage() {
  const {toast} = useToast();
  const [quotes, setQuotes] = useState<any[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [customerId, setCustomerId] = useState("");
  const [items, setItems] = useState<{ productId: string; productName: string; quantity: number; unitPrice: number }[]>([]);
  const [expiryDate, setExpiryDate] = useState("");
  const [notes, setNotes] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [qStartDate, setQStartDate] = useState("");
  const [qEndDate, setQEndDate] = useState("");
  const frameRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    Promise.all([
      api.get<any[]>("/quotes"),
      api.get<Customer[]>("/customers"),
      api.get<any[]>("/products"),
    ]).then(([q, c, p]) => { setQuotes(q); setCustomers(c); setProducts(p); }).finally(() => setLoading(false));
  }, []);

  const filteredQuotes = quotes.filter((q) => {
    const d = new Date(q.createdAt);
    if (qStartDate && d < new Date(qStartDate)) return false;
    if (qEndDate) { const e = new Date(qEndDate); e.setHours(23, 59, 59, 999); if (d > e) return false; }
    return true;
  });

  const addItem = (prod: any) => {
    setItems([...items, { productId: prod.id, productName: prod.name, quantity: 1, unitPrice: prod.sellingPrice }]);
    setShowDropdown(false); setProductSearch("");
  };

  const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);

  const handleSave = async () => {
    if (!customerId || items.length === 0) return;
    setSubmitting(true);
    try {
      const body = { customerId, items: items.filter((i) => i.productName), expiryDate: expiryDate || undefined, notes: notes || undefined };
      if (editing) {
        await api.put(`/quotes/${editing.id}`, body);
      } else {
        await api.post("/quotes", body);
      }
      setShowForm(false); setEditing(null); resetForm();
      const q = await api.get<any[]>("/quotes"); setQuotes(q);
      toast(editing ? "Quote updated!" : "Quote created!", "success");
    } catch { toast("Failed to save quote", "error"); }
    setSubmitting(false);
  };

  const resetForm = () => { setCustomerId(""); setItems([]); setExpiryDate(""); setNotes(""); };

  const openEdit = async (q: any) => {
    const full = await api.get<any>(`/quotes/${q.id}`);
    setEditing(full);
    setCustomerId(full.customerId);
    setItems(full.items.map((i: any) => ({ productId: i.productId, productName: i.productName, quantity: i.quantity, unitPrice: i.unitPrice })));
    setExpiryDate(full.expiryDate ? full.expiryDate.slice(0, 10) : "");
    setNotes(full.notes || "");
    setShowForm(true);
  };

  const printQuote = async (id: string) => {
    const [q, settings] = await Promise.all([
      api.get<any>(`/quotes/${id}`),
      cachedGet<any>("/settings").catch(() => ({})),
    ]);

    let qrDataUrl = "";
    if (settings.documentShowQR !== false) {
      try {
        const QRCode = await import("qrcode");
        qrDataUrl = await QRCode.default.toDataURL(`${window.location.origin}/public/quote/${q.id}`, { width: 80, margin: 1, color: { dark: "#0F172A" } });
      } catch {}
    }

    const customer = q.customer;
    const bizName = settings.businessName || "BoliPOS";
    const taxLabel = (settings.taxName || "GST").trim() || "GST";
    const taxRegLine = settings.gstRegNo ? `${taxLabel} Reg No: ${settings.gstRegNo}` : "";
    const defaultTerms = settings.defaultTerms || "";
    const docFooter = settings.documentFooter || "";
    const showLogo = settings.documentShowLogo !== false;
    const showWatermark = settings.documentShowWatermark !== false && q.status === "draft";
    const showAmountWords = settings.documentShowAmountWords !== false;
    const showTaxMarkers = settings.documentShowTaxBreakdown !== false;
    const bizAddr = settings.businessAddress || "";
    const bizPhone = settings.businessPhone || "";
    const bizEmail = settings.businessEmail || "";
    const bizRegNo = settings.businessRegNo || "";
    const logoUrl = showLogo && settings.receiptLogo ? assetUrl(settings.receiptLogo) : null;
    const itemsHtml = q.items.map((i: any, idx: number) => {
      const taxMarker = showTaxMarkers ? ' <span style="display:inline-block;padding:0 4px;font-size:8px;font-weight:700;color:var(--primary);border:1px solid var(--primary);border-radius:2px;vertical-align:middle;line-height:14px">T</span>' : "";
      return `<tr${idx % 2 === 1 ? ' style="background:#FAFBFC"' : ""}>
        <td style="padding:10px 12px;border-bottom:1px solid var(--border);color:var(--muted);font-size:12px">${idx + 1}</td>
        <td style="padding:10px 12px;border-bottom:1px solid var(--border)"><span style="font-weight:600">${i.productName}${taxMarker}</span></td>
        <td style="padding:10px 12px;border-bottom:1px solid var(--border);text-align:center;font-size:12px">${i.quantity}</td>
        <td style="padding:10px 12px;border-bottom:1px solid var(--border);text-align:right;font-size:12px">${formatCurrency(i.unitPrice)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid var(--border);text-align:right;font-weight:600;font-size:12px">${formatCurrency(i.totalPrice)}</td></tr>`;
    }).join("");
    const amountWords = showAmountWords ? `<p style="margin-top:6px;font-size:11px;color:var(--muted);font-style:italic">${numberToWords(q.total)}</p>` : "";
    const watermarkHtml = showWatermark ? '<div style="position:fixed;top:0;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:9999"><span style="font-size:120px;font-weight:900;color:rgba(79,70,229,0.06);transform:rotate(-30deg);letter-spacing:20px">DRAFT</span></div>' : "";
    const qrHtml = qrDataUrl ? `<div style="text-align:center;margin-top:12px"><div style="display:inline-block;border:1px solid var(--border);border-radius:8px;padding:8px;text-align:center"><img src="${qrDataUrl}" style="width:60px;height:60px;display:block;margin:0 auto 4px" alt="QR" /><span style="font-size:7px;color:var(--muted)">${window.location.origin}/public/quote/${q.id}</span></div></div>` : "";
    const footerText = docFooter || "This quotation is valid for the period stated above.";
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Quote ${q.quoteNumber}</title>
<style>${DOCUMENT_CSS}</style></head><body>
${watermarkHtml}
<div class="doc">
<div class="header"><div class="company">
<div class="logo-area">${logoUrl ? `<img src="${logoUrl}" class="logo-img" alt=""/>` : `<span class="logo-text">${bizName}</span>`}</div>
<p>${bizAddr ? bizAddr + "<br>" : ""}${bizPhone ? bizPhone + "<br>" : ""}${bizEmail ? bizEmail + "<br>" : ""}${taxRegLine}${bizRegNo ? `${taxRegLine ? " · " : ""}Reg: ${bizRegNo}` : ""}</p></div>
<div class="doc-title"><h1>QUOTATION</h1>
<div class="doc-meta"><span>Quote No</span><strong>${q.quoteNumber}</strong><span>Date</span><strong>${new Date(q.createdAt).toLocaleDateString()}</strong>${q.expiryDate ? `<span>Valid Until</span><strong>${new Date(q.expiryDate).toLocaleDateString()}</strong>` : ""}<span>Status</span><strong>${q.status.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase())}</strong></div></div></div>
<div class="section"><div class="section-title">Bill To</div>
<div class="customer"><h3>${customer?.name || "Customer"}</h3><p>${customer?.phone || ""}${customer?.gstTin ? `<br>${taxLabel}: ${customer.gstTin}` : ""}</p></div></div>
<div class="section"><table><thead><tr><th style="width:32px">#</th><th>Item</th><th style="width:48px;text-align:center">Qty</th><th style="width:100px;text-align:right">Unit Price</th><th style="width:100px;text-align:right">Total</th></tr></thead><tbody>${itemsHtml}</tbody></table>
<div class="summary"><div class="card"><h4>Subtotal</h4><div class="line"><span>Amount</span><strong>${formatCurrency(q.subtotal)}</strong></div>${q.tax > 0 ? `<div class="line"><span>${taxLabel}${settings.taxInclusivePricing ? " (included)" : ""}</span><strong>${formatCurrency(q.tax)}</strong></div>` : ""}</div>
<div class="card total-card"><h5>TOTAL</h5><div class="grand-total">${formatCurrency(q.total)}</div>${amountWords}</div>
${settings.publicNotes ? `<div class="card"><h4>Payment</h4><p style="font-size:12px;color:var(--muted);white-space:pre-line;line-height:1.5">${settings.publicNotes.replace(/\n/g, "<br>")}</p></div>` : ""}</div></div>
<div class="note-section">${q.notes ? `<p style="margin-bottom:8px">${q.notes.replace(/\n/g, "<br>")}</p>` : ""}${defaultTerms ? `<p style="color:var(--muted)">${defaultTerms.replace(/\n/g, "<br>")}</p>` : ""}</div>
${qrHtml}
<div class="footer"><p>${footerText}</p></div></div></body></html>`;
    const frame = frameRef.current;
    if (!frame) return;
    const doc = frame.contentDocument || frame.contentWindow!.document;
    doc.open(); doc.write(html); doc.close();
    setTimeout(() => { frame.contentWindow!.focus(); frame.contentWindow!.print(); }, 250);
  };

  if (loading) return <p className="text-slate-500">Loading quotes...</p>;

  return (
    <div>
      <iframe ref={frameRef} style={{ position: "absolute", width: 0, height: 0, border: "none" }} title="print-frame" />
      <div className="page-header">
        <h2 className="page-title">Quotations</h2>
        <Button onClick={() => { setShowForm(true); setEditing(null); resetForm(); }}>+ New Quote</Button>
      </div>

      {/* Date Filter */}
      <div className="flex items-center gap-3 mb-4">
        <Input type="date" value={qStartDate} onChange={(e) => setQStartDate(e.target.value)} className="w-auto" />
        <span className="text-slate-400">to</span>
        <Input type="date" value={qEndDate} onChange={(e) => setQEndDate(e.target.value)} className="w-auto" />
        {(qStartDate || qEndDate) && (
          <button onClick={() => { setQStartDate(""); setQEndDate(""); }} className="text-xs text-slate-500 hover:text-slate-700">Clear</button>
        )}
      </div>

      {showForm && (
        <Card className="mb-6">
          <CardBody>
            <h3 className="font-bold mb-4">{editing ? "Edit Quote" : "New Quote"}</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
              <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">Select Customer *</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <Input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} placeholder="Valid until" />
              <Input placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            <div className="relative mb-2">
              <Input value={productSearch} onChange={(e) => setProductSearch(e.target.value)}
                onFocus={() => setShowDropdown(true)} placeholder="Search products..." autoComplete="off" />
              {showDropdown && (
                <div className="absolute z-10 top-full mt-1 left-0 right-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-40 overflow-y-auto">
                  {products.filter((p) => p.isActive !== false && (!productSearch || p.name.toLowerCase().includes(productSearch.toLowerCase()) || p.sku?.toLowerCase().includes(productSearch))).map((p) => (
                    <button key={p.id} type="button" onClick={() => addItem(p)}
                      className="w-full text-left px-4 py-2 text-sm hover:bg-sales-light dark:hover:bg-sales/20 transition flex items-center gap-2">
                      <span className="flex-1 truncate">{p.name}</span>
                      <span className="text-xs text-slate-400">MVR {p.sellingPrice}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1 mb-4">
              {items.map((item, i) => (
                <div key={i} className="flex items-center gap-3 bg-slate-50 dark:bg-slate-700/50 rounded-xl px-3 py-2">
                  <span className="flex-1 text-sm truncate">{item.productName}</span>
                  <Input type="number" min={1} value={item.quantity} onChange={(e) => {
                    const next = [...items]; next[i] = { ...next[i], quantity: Number(e.target.value) }; setItems(next);
                  }} className="w-16 text-center py-1" />
                  <Input type="number" min={0} value={item.unitPrice} onChange={(e) => {
                    const next = [...items]; next[i] = { ...next[i], unitPrice: Number(e.target.value) }; setItems(next);
                  }} className="w-24 text-right py-1" />
                  <span className="text-sm font-medium w-20 text-right">{formatCurrency((item.quantity * item.unitPrice))}</span>
                  <button onClick={() => setItems(items.filter((_, idx) => idx !== i))} className="text-red-500 text-sm">✕</button>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between mb-4">
              <span className="font-bold">Subtotal: {formatCurrency(subtotal)}</span>
            </div>

            <div className="flex gap-2">
              <Button onClick={handleSave} loading={submitting} disabled={!customerId || items.length === 0}>
                {submitting ? "Saving..." : editing ? "Update Quote" : "Create Quote"}
              </Button>
              <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
            </div>
          </CardBody>
        </Card>
      )}

      <TableContainer>
        <TableScroll>
          <Table>
            <THead><Tr><Th>Quote #</Th><Th>Customer</Th><Th>Date</Th><Th>Expiry</Th><Th>Items</Th><Th>Total</Th><Th>Status</Th><Th>Actions</Th></Tr></THead>
            <TBody>
              {filteredQuotes.map((q) => (
                <Tr key={q.id}>
                  <Td className="font-medium">{q.quoteNumber}</Td>
                  <Td>{q.customer?.name || "—"}</Td>
                  <Td className="text-slate-500">{new Date(q.createdAt).toLocaleDateString()}</Td>
                  <Td className="text-slate-500">{q.expiryDate ? new Date(q.expiryDate).toLocaleDateString() : "—"}</Td>
                  <Td className="text-slate-500">{q.items?.length || 0}</Td>
                  <Td className="font-bold">{formatCurrency(q.total)}</Td>
                  <Td><Badge variant={q.status === "draft" ? "neutral" : q.status === "sent" ? "info" : q.status === "accepted" ? "success" : "danger"}>{q.status}</Badge></Td>
                  <Td className="space-x-2">
                    <Button variant="ghost" size="sm" className="text-sales hover:text-sales" onClick={() => printQuote(q.id)}>Print</Button>
                    {q.status === "draft" && <Button variant="ghost" size="sm" className="text-amber-600 hover:text-amber-800" onClick={() => openEdit(q)}>Edit</Button>}
                    <Button variant="ghost" size="sm" className="text-blue-600 hover:text-blue-800" onClick={async () => {
                      if (!confirm("Send this quote?")) return;
                      try { await api.put(`/quotes/${q.id}/status`, { status: "sent" }); const updated = await api.get<any[]>("/quotes"); setQuotes(updated); toast("Quote sent!", "success"); } catch { toast("Failed", "error"); }
                    }}>Send</Button>
                    {q.status === "sent" && <Button variant="ghost" size="sm" className="text-green-600 hover:text-green-800" onClick={async () => {
                      try { await api.put(`/quotes/${q.id}/status`, { status: "accepted" }); const updated = await api.get<any[]>("/quotes"); setQuotes(updated); toast("Quote accepted!", "success"); } catch { toast("Failed", "error"); }
                    }}>Accept</Button>}
                    {q.status === "accepted" && <Button variant="ghost" size="sm" className="text-sales hover:text-sales" onClick={async () => {
                      try { await api.post(`/invoices/from-quote/${q.id}`, {}); toast("Invoice created!", "success"); } catch { toast("Failed to create invoice", "error"); }
                    }}>Convert</Button>}
                  </Td>
                </Tr>
              ))}
              {filteredQuotes.length === 0 && (
                <Tr><Td colSpan={8}><EmptyState icon={<ClipboardList className="w-8 h-8" />} title="No quotes yet" /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>
    </div>
  );
}

