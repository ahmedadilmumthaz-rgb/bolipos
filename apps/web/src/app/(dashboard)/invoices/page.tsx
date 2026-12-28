"use client";

import { useEffect, useState, useRef } from "react";
import {FileText} from "lucide-react";

import {api, cachedGet, assetUrl} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {useAuth} from "@/store/auth";
import {numberToWords} from "@/lib/numberToWords";
import {DOCUMENT_CSS} from "@/lib/documentCss";
import {formatCurrency} from "@/lib/currency";
import {
  Button, Badge, Input, Select, Card, CardBody, EmptyState,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

interface Customer { id: string; name: string; }
interface Sale { id: string; total: number; createdAt: string; items: { productName: string; quantity: number; unitPrice: number; totalPrice: number }[]; }

export default function InvoicesPage() {
  const {toast} = useToast();
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [mode, setMode] = useState<"scratch" | "sales">("scratch");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState("");
  const [sales, setSales] = useState<Sale[]>([]);
  const [selectedSaleIds, setSelectedSaleIds] = useState<string[]>([]);
  const [items, setItems] = useState<{ productId: string; productName: string; quantity: number; unitPrice: number }[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [showProductDropdown, setShowProductDropdown] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const frameRef = useRef<HTMLIFrameElement>(null);
  const settings = useAuth((s) => s.tenant);

  const fetchInvoices = () => {
    const params = new URLSearchParams();
    api.get<any[]>(`/invoices?${params}`).then(setInvoices).catch(() => {});
  };

  useEffect(() => {
    Promise.all([
      api.get<any[]>("/invoices"),
      api.get<Customer[]>("/customers"),
      api.get<any[]>("/products"),
    ]).then(([inv, c, p]) => { setInvoices(inv); setCustomers(c); setProducts(p); }).finally(() => setLoading(false));
  }, []);

  const fetchCustomerSales = async (customerId: string) => {
    try {
      const txns = await api.get<any[]>(`/customers/${customerId}/credit-transactions`);
      setSales(txns.filter((t: any) => t.type === "charge"));
    } catch { setSales([]); }
  };

  const addItem = (p: any) => {
    setItems([...items, { productId: p.id, productName: p.name, quantity: 1, unitPrice: p.sellingPrice }]);
    setShowProductDropdown(false);
    setProductSearch("");
  };

  const removeItem = (i: number) => setItems(items.filter((_, idx) => idx !== i));

  const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  const filteredInvoices = invoices.filter((inv) => {
    const d = new Date(inv.createdAt);
    if (startDate && d < new Date(startDate)) return false;
    if (endDate) { const e = new Date(endDate); e.setHours(23, 59, 59, 999); if (d > e) return false; }
    return true;
  });

  const handleCreate = async () => {
    if (!selectedCustomer) return;
    setSubmitting(true);
    try {
      if (mode === "scratch") {
        await api.post("/invoices", { customerId: selectedCustomer, items: items.filter((i) => i.productName), dueDate: dueDate || undefined, notes: notes || undefined });
      } else {
        await api.post("/invoices/from-sales", { customerId: selectedCustomer, saleIds: selectedSaleIds, dueDate: dueDate || undefined, notes: notes || undefined });
      }
      setShowCreate(false);
      resetForm();
      const inv = await api.get<any[]>("/invoices"); setInvoices(inv);
      toast("Invoice created!", "success");
    } catch { toast("Failed to create invoice", "error"); }
    setSubmitting(false);
  };

  const resetForm = () => { setSelectedCustomer(""); setItems([]); setSelectedSaleIds([]); setDueDate(""); setNotes(""); };

  const printInvoice = async (id: string) => {
    const [inv, settings] = await Promise.all([
      api.get<any>(`/invoices/${id}`),
      cachedGet<any>("/settings").catch(() => ({})),
    ]);
    setPreview(inv);

    let qrDataUrl = "";
    if (settings.documentShowQR !== false) {
      try {
        const QRCode = await import("qrcode");
        qrDataUrl = await QRCode.default.toDataURL(`${window.location.origin}/public/invoice/${inv.id}`, { width: 80, margin: 1, color: { dark: "#0F172A" } });
      } catch {}
    }

    setTimeout(() => {
      if (!frameRef.current) return;
      const s = inv;
      const customer = s.customer;
      const bizName = settings.businessName || "BoliPOS";
      const gstReg = settings.gstRegNo || "";
      const taxLabel = (settings.taxName || "GST").trim() || "GST";
      const taxRegLine = gstReg ? `${taxLabel} Reg No: ${gstReg}` : "";
      const publicNotes = settings.publicNotes || "";
      const defaultTerms = settings.defaultTerms || "";
      const docFooter = settings.documentFooter || "";
      const showLogo = settings.documentShowLogo !== false;
      const showWatermark = settings.documentShowWatermark !== false && s.status === "draft";
      const showAmountWords = settings.documentShowAmountWords !== false;
      const showTaxMarkers = settings.documentShowTaxBreakdown !== false;
      const bizAddr = settings.businessAddress || "";
      const bizPhone = settings.businessPhone || "";
      const bizEmail = settings.businessEmail || "";
      const bizRegNo = settings.businessRegNo || "";
      const logoUrl = showLogo && settings.receiptLogo ? assetUrl(settings.receiptLogo) : null;
      const statusBadge = s.status === "paid" ? '<span style="display:inline-block;padding:2px 10px;border-radius:4px;font-size:10px;font-weight:600;background:#D1FAE5;color:#065F46">PAID</span>' : s.status === "sent" ? '<span style="display:inline-block;padding:2px 10px;border-radius:4px;font-size:10px;font-weight:600;background:#DBEAFE;color:#1E40AF">SENT</span>' : s.status;
      const itemsHtml = s.items.map((i: any, idx: number) => {
        const taxMarker = showTaxMarkers ? ' <span style="display:inline-block;padding:0 4px;font-size:8px;font-weight:700;color:var(--primary);border:1px solid var(--primary);border-radius:2px;vertical-align:middle;line-height:14px">T</span>' : "";
        return `<tr${idx % 2 === 1 ? ' style="background:#FAFBFC"' : ""}>
          <td style="padding:10px 12px;border-bottom:1px solid var(--border);color:var(--muted);font-size:12px">${idx + 1}</td>
          <td style="padding:10px 12px;border-bottom:1px solid var(--border)"><span style="font-weight:600">${i.productName}${taxMarker}</span></td>
          <td style="padding:10px 12px;border-bottom:1px solid var(--border);text-align:center;font-size:12px">${i.quantity}</td>
          <td style="padding:10px 12px;border-bottom:1px solid var(--border);text-align:right;font-size:12px">${formatCurrency(i.unitPrice)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid var(--border);text-align:right;font-weight:600;font-size:12px">${formatCurrency(i.totalPrice)}</td></tr>`;
      }).join("");
      const amountWords = showAmountWords ? `<p style="margin-top:6px;font-size:11px;color:var(--muted);font-style:italic">${numberToWords(s.total)}</p>` : "";
      const watermarkHtml = showWatermark ? '<div style="position:fixed;top:0;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:9999"><span style="font-size:120px;font-weight:900;color:rgba(79,70,229,0.06);transform:rotate(-30deg);letter-spacing:20px">DRAFT</span></div>' : "";
      const qrHtml = qrDataUrl ? `<div style="text-align:center;margin-top:12px"><div style="display:inline-block;border:1px solid var(--border);border-radius:8px;padding:8px;text-align:center"><img src="${qrDataUrl}" style="width:60px;height:60px;display:block;margin:0 auto 4px" alt="QR" /><span style="font-size:7px;color:var(--muted)">${window.location.origin}/public/invoice/${s.id}</span></div></div>` : "";
      const footerText = docFooter || "This is a computer generated invoice.";
      const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Invoice ${s.invoiceNumber}</title>
<style>${DOCUMENT_CSS}</style></head><body>
${watermarkHtml}
<div class="doc">
<div class="header"><div class="company">
<div class="logo-area">${logoUrl ? `<img src="${logoUrl}" class="logo-img" alt=""/>` : `<span class="logo-text">${bizName}</span>`}</div>
<p>${bizAddr ? bizAddr + "<br>" : ""}${bizPhone ? bizPhone + "<br>" : ""}${bizEmail ? bizEmail + "<br>" : ""}${taxRegLine}${bizRegNo ? `${taxRegLine ? " · " : ""}Reg: ${bizRegNo}` : ""}</p></div>
<div class="doc-title"><h1>TAX INVOICE</h1>
<div class="doc-meta"><span>Invoice No</span><strong>${s.invoiceNumber}</strong><span>Date</span><strong>${new Date(s.createdAt).toLocaleDateString()}</strong>${s.dueDate ? `<span>Due Date</span><strong>${new Date(s.dueDate).toLocaleDateString()}</strong>` : ""}<span>Status</span><strong>${statusBadge}</strong></div></div></div>
<div class="section"><div class="section-title">Bill To</div>
<div class="customer"><h3>${customer?.name || "Customer"}</h3><p>${customer?.phone || ""}${customer?.gstTin ? `<br>${taxLabel}: ${customer.gstTin}` : ""}</p></div></div>
<div class="section"><table><thead><tr><th style="width:32px">#</th><th>Item</th><th style="width:48px;text-align:center">Qty</th><th style="width:100px;text-align:right">Unit Price</th><th style="width:100px;text-align:right">Total</th></tr></thead><tbody>${itemsHtml}</tbody></table>
<div class="summary"><div class="card"><h4>Subtotal</h4><div class="line"><span>Amount</span><strong>${formatCurrency(s.subtotal)}</strong></div>${s.tax > 0 ? `<div class="line"><span>${taxLabel}${settings.taxInclusivePricing ? " (included)" : ""}</span><strong>${formatCurrency(s.tax)}</strong></div>` : ""}</div>
<div class="card total-card"><h5>TOTAL</h5><div class="grand-total">${formatCurrency(s.total)}</div>${amountWords}</div>
${publicNotes ? `<div class="card"><h4>Payment</h4><p style="font-size:12px;color:var(--muted);white-space:pre-line;line-height:1.5">${publicNotes.replace(/\n/g, "<br>")}</p></div>` : ""}</div></div>
<div class="note-section">${s.notes ? `<p style="margin-bottom:8px">${s.notes.replace(/\n/g, "<br>")}</p>` : ""}${defaultTerms ? `<p style="color:var(--muted)">${defaultTerms.replace(/\n/g, "<br>")}</p>` : ""}</div>
${qrHtml}
<div class="footer"><p>${footerText}</p></div></div></body></html>`;
      const doc = frameRef.current.contentDocument || frameRef.current.contentWindow!.document;
      doc.open(); doc.write(html); doc.close();
      setTimeout(() => { frameRef.current!.contentWindow!.focus(); frameRef.current!.contentWindow!.print(); }, 250);
    }, 100);
  };

  if (loading) return <p className="text-slate-500">Loading invoices...</p>;

  return (
    <div>
      <iframe ref={frameRef} style={{ position: "absolute", width: 0, height: 0, border: "none" }} title="print-frame" />
      <div className="page-header">
        <h2 className="page-title">Invoices</h2>
        <Button onClick={() => { setShowCreate(true); setMode("scratch"); resetForm(); }}>+ New Invoice</Button>
      </div>

      {/* Date Filter */}
      <div className="flex items-center gap-3 mb-4">
        <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-auto" />
        <span className="text-slate-400">to</span>
        <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-auto" />
        {(startDate || endDate) && (
          <button onClick={() => { setStartDate(""); setEndDate(""); }} className="text-xs text-slate-500 hover:text-slate-700">Clear</button>
        )}
      </div>

      {showCreate && (
        <Card className="mb-6">
          <CardBody>
            <div className="flex gap-2 mb-4">
              <Button variant={mode === "scratch" ? "primary" : "secondary"} size="sm" onClick={() => setMode("scratch")}>From Scratch</Button>
              <Button variant={mode === "sales" ? "primary" : "secondary"} size="sm" onClick={() => { setMode("sales"); setItems([]); }}>From Credit Sales</Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
              <Select value={selectedCustomer} onChange={(e) => { setSelectedCustomer(e.target.value); if (mode === "sales") fetchCustomerSales(e.target.value); }}>
                <option value="">Select Customer *</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              <Input placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>

            {mode === "sales" && selectedCustomer && (
              <div className="mb-4">
                <p className="text-sm font-medium text-slate-600 mb-2">Select credit sales to include:</p>
                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {sales.map((s) => (
                    <label key={s.id} className="flex items-center gap-3 px-3 py-2 bg-slate-50 dark:bg-slate-700/50 rounded-xl cursor-pointer">
                      <input type="checkbox" checked={selectedSaleIds.includes(s.id)}
                        onChange={(e) => setSelectedSaleIds(e.target.checked ? [...selectedSaleIds, s.id] : selectedSaleIds.filter((id) => id !== s.id))}
                        className="w-4 h-4 accent-sales" />
                      <span className="flex-1 text-sm">{new Date(s.createdAt).toLocaleDateString()} — {s.items?.length || 0} items</span>
                      <span className="font-medium text-sm">{formatCurrency(s.total)}</span>
                    </label>
                  ))}
                  {sales.length === 0 && <p className="text-sm text-slate-400 py-4 text-center">No credit sales found for this customer.</p>}
                </div>
              </div>
            )}

            {mode === "scratch" && (
              <div className="mb-4">
                <div className="relative mb-2">
                  <Input value={productSearch} onChange={(e) => setProductSearch(e.target.value)}
                    onFocus={() => setShowProductDropdown(true)} placeholder="Search products..." autoComplete="off" />
                  {showProductDropdown && (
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
              </div>
            )}
            <div className="flex gap-2">
              <Button onClick={handleCreate} loading={submitting} disabled={!selectedCustomer || (mode === "scratch" ? items.length === 0 : selectedSaleIds.length === 0)}>
                {submitting ? "Creating..." : "Create Invoice"}
              </Button>
              <Button variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
            </div>
          </CardBody>
        </Card>
      )}

      <TableContainer>
        <TableScroll>
          <Table>
            <THead><Tr><Th>Invoice #</Th><Th>Customer</Th><Th>Date</Th><Th>Due</Th><Th>Items</Th><Th>Total</Th><Th>Status</Th><Th>Actions</Th></Tr></THead>
            <TBody>
              {filteredInvoices.map((inv) => {
                const overdue = inv.status === "sent" && inv.dueDate && new Date(inv.dueDate) < new Date();
                return (
                <Tr key={inv.id} className={overdue ? "bg-red-50 dark:bg-red-950/30" : ""}>
                  <Td className="font-medium">{inv.invoiceNumber}</Td>
                  <Td>{inv.customer?.name || "—"}</Td>
                  <Td className="text-slate-500">{new Date(inv.createdAt).toLocaleDateString()}</Td>
                  <Td className="text-slate-500">{inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : "—"}</Td>
                  <Td className="text-slate-500">{inv.items?.length || 0}</Td>
                  <Td className="font-bold">{formatCurrency(inv.total)}</Td>
                  <Td>
                    <Badge variant={overdue ? "danger" : inv.status === "draft" ? "neutral" : inv.status === "sent" ? "info" : inv.status === "paid" ? "success" : "danger"}>
                      {overdue ? "Overdue" : inv.status}
                    </Badge>
                  </Td>
                  <Td className="space-x-2 whitespace-nowrap">
                    <Button variant="ghost" size="sm" className="text-sales hover:text-sales" onClick={() => printInvoice(inv.id)}>Print</Button>
                    {inv.status === "draft" && <Button variant="ghost" size="sm" className="text-blue-600 hover:text-blue-800" onClick={async () => { try { await api.put(`/invoices/${inv.id}/status`, { status: "sent" }); fetchInvoices(); toast("Invoice sent!", "success"); } catch { toast("Failed", "error"); }}}>Send</Button>}
                    {(inv.status === "sent" || overdue) && <Button variant="ghost" size="sm" className="text-green-600 hover:text-green-800" onClick={async () => { try { await api.put(`/invoices/${inv.id}/status`, { status: "paid" }); fetchInvoices(); toast("Marked as paid!", "success"); } catch { toast("Failed", "error"); }}}>Pay</Button>}
                  </Td>
                </Tr>
              )})}
              {filteredInvoices.length === 0 && (
                <Tr><Td colSpan={8}><EmptyState icon={<FileText className="w-8 h-8" />} title="No invoices yet" /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>
    </div>
  );
}

