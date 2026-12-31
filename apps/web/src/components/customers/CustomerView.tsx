"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft, ChevronRight, Copy, Printer, Phone, Wallet, Clock, X,
  ReceiptText, History, User, CreditCard, Search, CheckCircle2, MessageSquare,
} from "lucide-react";
import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { formatCurrency } from "@/lib/currency";
import { Button, Badge, Input, Label, Modal, EmptyState, FilterChip } from "@/components/ui";

interface CustomerViewProps {
  customerId: string;
  onClose?: () => void;
  onUpdated?: () => void;
}

const formatDate = (d?: string | null) => d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" }) : "—";
const formatDateLong = (d?: string | null) => d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const formatDateTime = (d?: string | null) => d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const money = (n: number | null | undefined) => n == null ? "—" : formatCurrency(Number(n));

export default function CustomerView({ customerId, onClose, onUpdated }: CustomerViewProps) {
  const { toast } = useToast();
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"details" | "bills" | "credit" | "timeline">("details");
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [billSearch, setBillSearch] = useState("");
  const [billFilter, setBillFilter] = useState<"all" | "unpaid" | "paid">("all");
  const [tiers, setTiers] = useState<any[]>([]);
  const [groups, setGroups] = useState<any[]>([]);
  const [form, setForm] = useState<any>({
    name: "", phone: "", email: "", dateOfBirth: "", gstTin: "", address: "", creditLimit: 0, creditTermDays: 30, tags: "", groupId: "",
  });
  const [saving, setSaving] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState("cash");
  const [payNote, setPayNote] = useState("");
  const [payLoading, setPayLoading] = useState(false);
  const [tierSaving, setTierSaving] = useState(false);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [p, t, g] = await Promise.all([
        api.get<any>(`/customers/${customerId}/profile`),
        api.get<any[]>("/loyalty/tiers").catch(() => []),
        api.get<any[]>("/customer-groups").catch(() => []),
      ]);
      setProfile(p);
      setTiers(Array.isArray(t) ? t : []);
      setGroups(Array.isArray(g) ? g : []);
      const c = p.customer;
      setForm({
        name: c.name || "", phone: c.phone || "", email: c.email || "",
        dateOfBirth: c.dateOfBirth ? new Date(c.dateOfBirth).toISOString().slice(0, 10) : "",
        gstTin: c.gstTin || "", address: c.address || "",
        creditLimit: Number(c.creditLimit) || 0, creditTermDays: Number(c.creditTermDays ?? 30),
        tags: c.tags || "", groupId: c.groupId || "",
      });
      setError("");
    } catch (err: any) {
      setError(err?.message || "Failed to load customer");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [customerId]);

  const selectedBill = useMemo(() => {
    if (!profile || !selectedBillId) return null;
    return (profile.bills || []).find((b: any) => b.id === selectedBillId) || null;
  }, [profile, selectedBillId]);

  const filteredBills = useMemo(() => {
    if (!profile) return [];
    const q = billSearch.trim().toLowerCase();
    return (profile.bills || []).filter((b: any) => {
      if (q && !String(b.billNumber).toLowerCase().includes(q) && !String(b.id).toLowerCase().includes(q) && !String(b.outletName || "").toLowerCase().includes(q)) return false;
      if (billFilter === "unpaid" && b.outstandingAmount <= 0.005) return false;
      if (billFilter === "paid" && b.outstandingAmount > 0.005) return false;
      return true;
    });
  }, [profile, billSearch, billFilter]);

  const saveCustomer = async () => {
    if (!form.name.trim()) { toast("Customer name is required", "error"); return; }
    setSaving(true);
    try {
      await api.put(`/customers/${customerId}`, {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        dateOfBirth: form.dateOfBirth || null,
        gstTin: form.gstTin.trim() || null,
        address: form.address.trim() || null,
        creditLimit: Number(form.creditLimit) || 0,
        creditTermDays: Number(form.creditTermDays) || 30,
        tags: form.tags.trim() || null,
        groupId: form.groupId || null,
      });
      toast("Customer updated", "success");
      await load(true);
      onUpdated?.();
    } catch (err: any) {
      toast(err?.message || "Failed to save customer", "error");
    }
    setSaving(false);
  };

  const changeTier = async (tierId: string) => {
    setTierSaving(true);
    try {
      await api.put(`/loyalty/customers/${customerId}/tier`, { tierId: tierId || null });
      toast("Loyalty program updated", "success");
      await load(true);
      onUpdated?.();
    } catch (err: any) {
      toast(err?.message || "Failed to update loyalty program", "error");
    }
    setTierSaving(false);
  };

  const openPayment = (bill?: any) => {
    const due = bill ? bill.outstandingAmount : (profile?.customer?.outstandingBalance || profile?.summary?.totalOutstanding || 0);
    setPayAmount(Math.round(Math.max(0, Number(due) || 0) * 100) / 100);
    setPayMethod("cash");
    setPayNote(bill ? `Bill ${bill.billNumber}` : "");
    setPayOpen(true);
  };

  const submitPayment = async () => {
    if (payAmount <= 0) return;
    setPayLoading(true);
    try {
      await api.post(`/customers/${customerId}/receive-payment`, {
        amount: Number(payAmount), paymentMethod: payMethod, note: payNote.trim() || undefined,
      });
      toast("Payment received", "success");
      setPayOpen(false);
      await load(true);
      onUpdated?.();
    } catch (err: any) {
      toast(err?.message || "Payment failed", "error");
    }
    setPayLoading(false);
  };

  const copyEBill = async (bill: any) => {
    const base = typeof window !== "undefined" ? window.location.origin : "";
    const path = bill.receiptSlug ? `/public/receipt/${bill.receiptSlug}` : `/public/receipt/${bill.saleId}`;
    try {
      await navigator.clipboard.writeText(`${base}${path}`);
      toast("E-Bill URL copied", "success");
    } catch {
      toast("Unable to copy URL", "error");
    }
  };

  const openPrintWindow = (html: string) => {
    const w = window.open("", "_blank", "width=980,height=760");
    if (!w) { toast("Please allow pop-ups to print", "error"); return; }
    w.document.open();
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => { try { w.print(); } catch { /* ignore */ } }, 350);
  };

  const printBill = (bill: any) => {
    const c = profile.customer;
    const rows = (bill.items || []).map((i: any, idx: number) => `
      <tr>
        <td>${idx + 1}</td>
        <td><b>${i.name}</b><br/><span class="muted">${i.sku ? `SKU ${i.sku}` : ""}${i.barcode ? ` · ${i.barcode}` : ""}</span></td>
        <td style="text-align:right">${i.quantity} ${i.unitName}${i.unitScale > 1 ? `<br/><span class="muted">1 ${i.unitName} = ${i.unitScale} base</span>` : ""}</td>
        <td style="text-align:right">${money(i.totalTax)}</td>
        <td style="text-align:right">${money(i.unitCostPrice)}</td>
        <td style="text-align:right">${money(i.salesPrice)}</td>
        <td style="text-align:right">${money(i.totalCostPrice)}</td>
        <td style="text-align:right"><b>${money(i.totalPrice)}</b></td>
      </tr>`).join("");
    openPrintWindow(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Invoice ${bill.billNumber}</title><style>
      body{font-family:system-ui,Arial,sans-serif;padding:28px;color:#0f172a;font-size:12px}
      h1{font-size:20px;margin:0 0 4px}.muted{color:#64748b;font-size:10px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:16px 0;font-size:12px}
      table{width:100%;border-collapse:collapse;margin-top:12px}th,td{padding:8px 6px;border-bottom:1px solid #e2e8f0;text-align:left;vertical-align:top}
      th{font-size:10px;text-transform:uppercase;color:#64748b;border-bottom:2px solid #e2e8f0}.totals{margin-top:16px;margin-left:auto;width:280px}
      .totals div{display:flex;justify-content:space-between;padding:4px 0}.totals .grand{font-weight:800;font-size:15px;border-top:2px solid #0f172a;margin-top:4px;padding-top:6px}
    </style></head><body>
      <h1>${c.name}</h1><div class="muted">${c.phone || ""} ${c.email ? `· ${c.email}` : ""}</div>
      <div class="meta"><div><b>Bill:</b> ${bill.billNumber}</div><div><b>Outlet:</b> ${bill.outletName}</div>
      <div><b>Date:</b> ${formatDateTime(bill.createdAt)}</div><div><b>Status:</b> ${bill.paymentStatus}</div>
      ${bill.dueDate ? `<div><b>Due date:</b> ${formatDateLong(bill.dueDate)}</div>` : ""}</div>
      <table><thead><tr><th>#</th><th>Product</th><th style="text-align:right">Qty</th><th style="text-align:right">Tax</th><th style="text-align:right">Unit Cost</th><th style="text-align:right">Sales Price</th><th style="text-align:right">Total Cost</th><th style="text-align:right">Total</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="totals">
        <div><span>Subtotal</span><span>${money(bill.subtotal)}</span></div>
        ${bill.discount ? `<div><span>Discount</span><span>-${money(bill.discount)}</span></div>` : ""}
        <div><span>Tax</span><span>${money(bill.tax)}</span></div>
        <div class="grand"><span>Total</span><span>${money(bill.total)}</span></div>
        ${bill.paidAmount ? `<div><span>Paid</span><span>${money(bill.paidAmount)}</span></div><div><span>Outstanding</span><span>${money(bill.outstandingAmount)}</span></div>` : ""}
      </div>
      <p class="muted" style="margin-top:24px">Generated ${new Date().toLocaleString()}</p>
      <script>window.onload=()=>window.print()</script></body></html>`);
  };

  const printStatement = () => {
    if (!profile) return;
    const c = profile.customer;
    const bills = profile.bills || [];
    const rows = bills.map((b: any) => `<tr><td>${formatDate(b.createdAt)}</td><td>${b.billNumber}</td><td>${b.outletName}</td><td>${b.paymentStatus}</td><td style="text-align:right">${money(b.total)}</td><td style="text-align:right">${money(b.outstandingAmount)}</td></tr>`).join("");
    openPrintWindow(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Statement - ${c.name}</title><style>
      body{font-family:system-ui,Arial,sans-serif;padding:28px;color:#0f172a;font-size:12px}
      h1{font-size:20px;margin:0 0 4px}.muted{color:#64748b;font-size:11px}.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:16px 0}
      .summary div{background:#f8fafc;border-radius:8px;padding:10px}.summary b{display:block;margin-top:4px;font-size:15px}
      table{width:100%;border-collapse:collapse}th,td{padding:7px 6px;border-bottom:1px solid #e2e8f0;text-align:left}th{font-size:10px;text-transform:uppercase;color:#64748b}
    </style></head><body>
      <h1>Customer Statement</h1><div class="muted">${c.name} · ${c.phone || ""} ${c.email ? `· ${c.email}` : ""} · Generated ${new Date().toLocaleString()}</div>
      <div class="summary">
        <div>Total spent<b>${money(profile.summary.totalSpent)}</b></div>
        <div>Total outstanding<b>${money(profile.summary.accountOutstanding)}</b></div>
        <div>Credit limit<b>${money(profile.summary.creditLimit)}</b></div>
        <div>Credit term<b>${profile.summary.creditTermDays} days</b></div>
      </div>
      <table><thead><tr><th>Date</th><th>Bill</th><th>Outlet</th><th>Status</th><th style="text-align:right">Total</th><th style="text-align:right">Outstanding</th></tr></thead><tbody>${rows}</tbody></table>
      <script>window.onload=()=>window.print()</script></body></html>`);
  };

  if (loading && !profile) return <div className="p-6 text-sm text-slate-400">Loading customer…</div>;
  if (error && !profile) return <div className="p-6 text-sm text-red-600">{error}</div>;
  if (!profile) return null;

  const { customer, summary } = profile;
  const outstanding = Number(customer.outstandingBalance) || 0;

  // ── Bill detail view ────────────────────────────────────
  if (selectedBill) {
    const bill = selectedBill;
    const dueText = bill.dueDate
      ? bill.daysUntilDue == null ? "" : bill.daysUntilDue < 0 ? `Overdue by ${Math.abs(bill.daysUntilDue)} days` : `Due in ${bill.daysUntilDue} days`
      : "";
    return (
      <div className="space-y-4">
        <iframe style={{ display: "none" }} title="print-frame" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setSelectedBillId(null)} className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-700">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">{bill.billNumber}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => copyEBill(bill)}><Copy className="w-4 h-4" /> Copy E-Bill URL</Button>
            <Button size="sm" onClick={() => printBill(bill)}><Printer className="w-4 h-4" /> Standard Invoice</Button>
            {bill.outstandingAmount > 0.005 && <Button size="sm" variant="success" onClick={() => openPayment(bill)}><Wallet className="w-4 h-4" /> Settle bill</Button>}
            {onClose && <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center"><X className="w-4 h-4" /></button>}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 grid md:grid-cols-2 gap-6">
          <div className="space-y-2 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2">Details</p>
            <div className="flex justify-between gap-4"><span className="text-slate-400">Outlet</span><span className="font-medium">{bill.outletName}</span></div>
            <div className="flex justify-between gap-4"><span className="text-slate-400">Total Outstanding</span><span className="font-medium">{money(bill.outstandingAmount)}</span></div>
            <div className="flex justify-between gap-4"><span className="text-slate-400">Status</span>
              <div className="flex flex-col items-end gap-1">
                <Badge variant="success">{bill.type}</Badge>
                <Badge variant={bill.paymentStatus === "paid" ? "success" : bill.paymentStatus === "partial" ? "warning" : bill.paymentStatus === "void" ? "neutral" : "danger"}>
                  {bill.paymentStatus === "partial" ? "Partially Paid" : bill.paymentStatus === "paid" ? "Paid" : bill.paymentStatus === "void" ? "Void" : "Payment Due"}
                </Badge>
              </div>
            </div>
            {bill.dueDate && (
              <div className="flex justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-700">
                <span className="text-slate-400">Due Date</span>
                <div className="text-right">
                  <p className="font-medium">{formatDateLong(bill.dueDate)}</p>
                  {dueText && <p className="text-xs text-slate-400">{dueText}</p>}
                  {bill.paymentMethod === "credit" && <p className="text-xs text-slate-400">{summary.creditTermDays} day credit term</p>}
                </div>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <span className="text-slate-400">Margin (%)</span>
              <div className="text-right">
                <p className={bill.marginPct != null && bill.marginPct < 0 ? "text-red-600 font-medium" : "text-emerald-600 font-medium"}>
                  {bill.grossProfit != null ? money(bill.grossProfit) : "—"} {bill.marginPct != null ? `(${bill.marginPct.toFixed(2)}%)` : ""}
                </p>
                <p className="text-[11px] text-slate-400">(Line margin shown in table)</p>
              </div>
            </div>
            <div className="flex justify-between gap-4"><span className="text-slate-400">Tags</span><span className="text-sales">{bill.tags || "—"}</span></div>
          </div>
          <div className="space-y-2 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2">Timestamps</p>
            <div className="flex justify-between gap-4"><span className="text-slate-400">Bill Date</span><span className="font-medium">{formatDate(bill.createdAt)}</span></div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-400">Created</span>
              <div className="text-right"><p className="font-medium">{formatDateTime(bill.createdAt)}</p>{bill.createdBy && <p className="text-xs text-slate-400">By {bill.createdBy}</p>}</div>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-400">Settled</span>
              <div className="text-right"><p className="font-medium">{bill.settledAt ? formatDateTime(bill.settledAt) : "—"}</p>{bill.settledAt && bill.lastUpdatedBy && <p className="text-xs text-slate-400">By {bill.lastUpdatedBy}</p>}</div>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-400">Last Updated</span>
              <div className="text-right"><p className="font-medium">{formatDateTime(bill.lastUpdatedAt)}</p>{bill.lastUpdatedBy && <p className="text-xs text-slate-400">By {bill.lastUpdatedBy}</p>}</div>
            </div>
            {bill.appliedPayments?.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-700">
                <p className="text-xs text-slate-400 mb-1">Payments applied</p>
                {bill.appliedPayments.map((p: any) => (
                  <p key={p.id} className="text-xs text-slate-600 dark:text-slate-300">{formatDate(p.createdAt)} · {p.paymentMethod} · {money(p.amount)}{p.note ? ` · ${p.note}` : ""}</p>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
          <table className="w-full text-sm min-w-[860px]">
            <thead>
              <tr className="text-left text-xs text-slate-400 border-b border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40">
                <th className="p-3">#</th><th className="p-3">Product</th><th className="p-3 text-right">Qty</th>
                <th className="p-3 text-right">Total Tax</th><th className="p-3 text-right">Unit Cost Price</th>
                <th className="p-3 text-right">Sales Price</th><th className="p-3 text-right">Total Cost Price</th><th className="p-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {(bill.items || []).map((i: any, idx: number) => (
                <tr key={i.id} className="border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <td className="p-3 text-slate-400">{idx + 1}</td>
                  <td className="p-3">
                    <p className="font-medium text-slate-800 dark:text-slate-100">{i.name}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{[i.sku && `SKU ${i.sku}`, i.barcode].filter(Boolean).join(" · ")}</p>
                    {i.unitScale > 1 && <p className="text-[11px] text-slate-400 mt-0.5">1 {i.unitName} = {i.unitScale} base units</p>}
                  </td>
                  <td className="p-3 text-right">
                    <p className="font-medium">{i.quantity} {i.unitName}</p>
                    {i.unitScale > 1 && <p className="text-[11px] text-slate-400">{i.baseQuantity} base units</p>}
                  </td>
                  <td className="p-3 text-right">{money(i.totalTax)}</td>
                  <td className="p-3 text-right">{money(i.unitCostPrice)}</td>
                  <td className="p-3 text-right">{money(i.salesPrice)}</td>
                  <td className="p-3 text-right">{money(i.totalCostPrice)}</td>
                  <td className="p-3 text-right font-semibold">{money(i.totalPrice)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50/60 dark:bg-slate-800/40 font-medium">
                <td colSpan={7} className="p-3 text-right">Subtotal</td><td className="p-3 text-right">{money(bill.subtotal)}</td>
              </tr>
              {bill.discount ? <tr><td colSpan={7} className="p-3 text-right">Discount</td><td className="p-3 text-right">-{money(bill.discount)}</td></tr> : null}
              <tr><td colSpan={7} className="p-3 text-right">Tax</td><td className="p-3 text-right">{money(bill.tax)}</td></tr>
              <tr className="border-t border-slate-200 dark:border-slate-700 font-bold"><td colSpan={7} className="p-3 text-right">Total</td><td className="p-3 text-right">{money(bill.total)}</td></tr>
              {bill.paidAmount > 0 && <tr><td colSpan={7} className="p-3 text-right">Paid</td><td className="p-3 text-right">{money(bill.paidAmount)}</td></tr>}
              {bill.outstandingAmount > 0.005 && <tr className="text-amber-700 dark:text-amber-400"><td colSpan={7} className="p-3 text-right font-medium">Outstanding</td><td className="p-3 text-right font-semibold">{money(bill.outstandingAmount)}</td></tr>}
            </tfoot>
          </table>
        </div>

        <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} amount={payAmount} setAmount={setPayAmount} method={payMethod} setMethod={setPayMethod} note={payNote} setNote={setPayNote} loading={payLoading} onSubmit={submitPayment} outstanding={outstanding} />
      </div>
    );
  }

  const billState = (bill: any) => {
    if (bill.paymentStatus === "paid") return { text: `Paid${bill.settledAt ? ` ${formatDate(bill.settledAt)}` : ""}`, cls: "text-emerald-600" };
    if (bill.paymentStatus === "partial") return { text: `Partially paid · ${money(bill.outstandingAmount)} due${bill.dueDate ? ` · ${formatDateLong(bill.dueDate)}` : ""}`, cls: "text-amber-600" };
    if (bill.paymentStatus === "void") return { text: "Void / refunded", cls: "text-slate-400" };
    if (bill.dueDate) {
      const days = bill.daysUntilDue;
      if (days != null && days < 0) return { text: `Payment overdue ${formatDateLong(bill.dueDate)} · ${Math.abs(days)} days overdue · no payments yet`, cls: "text-red-600" };
      return { text: `Payment due ${formatDateLong(bill.dueDate)}${days != null ? ` · ${days} days left` : ""} · no payments yet`, cls: "text-amber-600" };
    }
    return { text: "Payment due", cls: "text-amber-600" };
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100 truncate">{customer.name}</h2>
          <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
            {customer.phone && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                <Phone className="w-3.5 h-3.5" /> {customer.phone}
              </span>
            )}
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium ${outstanding > 0 ? "text-amber-700 dark:text-amber-400" : "text-emerald-600"}`}>
              <span className={`w-2 h-2 rounded-full ${outstanding > 0 ? "bg-amber-500" : "bg-emerald-500"}`} /> Outstanding {money(outstanding)}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              <Clock className="w-3.5 h-3.5" /> {summary.lastActivityAt ? `${formatDateLong(summary.lastActivityAt)}${summary.lastActivityBy ? ` · ${summary.lastActivityBy}` : ""}` : "—"}
            </span>
          </div>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="w-9 h-9 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center shrink-0" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="flex gap-1 border-b border-slate-200 dark:border-slate-700">
        {[
          { key: "details", label: "Details", icon: <User className="w-4 h-4" /> },
          { key: "bills", label: "Bills", icon: <ReceiptText className="w-4 h-4" /> },
          { key: "credit", label: "Credit changes", icon: <CreditCard className="w-4 h-4" /> },
          { key: "timeline", label: "Timeline", icon: <History className="w-4 h-4" /> },
        ].map((t) => (
          <button key={t.key} type="button" onClick={() => { setTab(t.key as any); setSelectedBillId(null); }}
            className={`inline-flex items-center gap-1.5 px-4 py-3 text-sm font-medium border-b-2 -mb-px transition ${tab === t.key ? "border-slate-900 text-slate-900 dark:border-sales dark:text-sales" : "border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"}`}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {tab === "details" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4">
            <p className="font-semibold text-slate-800 dark:text-slate-100 mb-3">Account</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
              <div><p className="text-xs text-slate-400">Customer ID</p><p className="font-medium">{summary.customerCode}</p></div>
              <div><p className="text-xs text-slate-400">Total spent</p><p className="font-medium">{money(summary.totalSpent)}</p></div>
              <div><p className="text-xs text-slate-400">Total outstanding</p><p className={`font-medium ${outstanding > 0 ? "text-amber-700 dark:text-amber-400" : "text-emerald-600"}`}>{money(summary.totalOutstanding)}</p></div>
              <div><p className="text-xs text-slate-400">Credit limit</p><p className="font-medium">{money(summary.creditLimit)}</p></div>
              <div><p className="text-xs text-slate-400">Credit term</p><p className="font-medium">Due in {summary.creditTermDays} days</p></div>
              <div><p className="text-xs text-slate-400">Price level</p><p className="font-medium">{summary.priceLevel}</p></div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-100">Loyalty</p>
                <p className="text-xs text-slate-400 mt-2">Loyalty program</p>
                <div className="flex items-center gap-2 mt-1">
                  <select value={customer.tierId || ""} disabled={tierSaving} onChange={(e) => changeTier(e.target.value)}
                    className="h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                    <option value="">— No program</option>
                    {tiers.map((tier) => <option key={tier.id} value={tier.id}>{tier.name}{tier.discount ? ` (${tier.discount}%)` : ""}</option>)}
                  </select>
                  <span className="text-sm text-slate-500">{summary.loyaltyPoints} points</span>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4">
            <p className="font-semibold text-slate-800 dark:text-slate-100 mb-3">Customer</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><Label>Mobile (optional)</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div><Label>Email (optional)</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Not set" /></div>
              <div><Label>Date of birth (optional)</Label><Input type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} /></div>
              <div><Label>Tax number (optional)</Label><Input value={form.gstTin} onChange={(e) => setForm({ ...form, gstTin: e.target.value })} /></div>
              <div>
                <Label>Customer group</Label>
                <select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
                  <option value="">No group / Standard</option>
                  {groups.map((g) => <option key={g.id} value={g.id}>{g.name}{g.discountPct ? ` (${g.discountPct}% off)` : ""}</option>)}
                </select>
              </div>
              <div><Label>Credit limit</Label><Input type="number" value={form.creditLimit || ""} onChange={(e) => setForm({ ...form, creditLimit: Number(e.target.value) })} /></div>
              <div><Label>Credit term (days)</Label><Input type="number" value={form.creditTermDays || ""} onChange={(e) => setForm({ ...form, creditTermDays: Number(e.target.value) })} /></div>
              <div className="md:col-span-2"><Label>Address (optional)</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
              <div className="md:col-span-2"><Label>Tags (comma separated)</Label><Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="e.g. wholesale, VIP" /></div>
            </div>
            <div className="flex justify-end mt-4">
              <Button onClick={saveCustomer} loading={saving} disabled={saving}>Save changes</Button>
            </div>
          </div>
        </div>
      )}

      {tab === "bills" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input value={billSearch} onChange={(e) => setBillSearch(e.target.value)} placeholder="Search by bill number" className="pl-9" />
            </div>
            <div className="flex gap-1.5">
              {[
                { key: "all", label: "All" },
                { key: "unpaid", label: "Unpaid" },
                { key: "paid", label: "Paid" },
              ].map((f) => <FilterChip key={f.key} active={billFilter === f.key} onClick={() => setBillFilter(f.key as any)}>{f.label}</FilterChip>)}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div className="hidden md:grid grid-cols-12 gap-2 px-4 py-2.5 text-xs text-slate-400 border-b border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40">
              <span className="col-span-5">Bill</span><span className="col-span-1">Type</span><span className="col-span-4">State</span><span className="col-span-1 text-right">Total</span><span className="col-span-1 text-right">Created</span>
            </div>
            {filteredBills.length === 0 && <EmptyState icon={<ReceiptText className="w-8 h-8" />} title="No bills found" className="py-8" />}
            {filteredBills.map((bill: any) => {
              const st = billState(bill);
              return (
                <button key={bill.id} type="button" onClick={() => setSelectedBillId(bill.id)}
                  className="w-full text-left grid md:grid-cols-12 gap-2 md:gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-700/40 transition items-center">
                  <div className="md:col-span-5 min-w-0">
                    <p className="font-semibold text-sm text-slate-800 dark:text-slate-100">{bill.billNumber}</p>
                    <p className="text-xs text-slate-400">{bill.outletName} · {formatDate(bill.createdAt)}</p>
                  </div>
                  <div className="md:col-span-1"><Badge variant="success">Sale</Badge></div>
                  <div className={`md:col-span-4 text-xs font-medium ${st.cls}`}>{st.text}</div>
                  <div className="md:col-span-1 text-right font-semibold text-sm">{money(bill.total)}</div>
                  <div className="md:col-span-1 text-right text-xs text-slate-400 flex items-center justify-end gap-1">{formatDate(bill.createdAt)} <ChevronRight className="w-3.5 h-3.5" /></div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {tab === "credit" && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div className="px-4 py-2.5 text-xs text-slate-400 border-b border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40">Credit changes &amp; payments</div>
          {(profile.creditTransactions || []).length === 0 ? (
            <EmptyState icon={<CreditCard className="w-8 h-8" />} title="No credit changes yet" className="py-8" />
          ) : (
            (profile.creditTransactions || []).map((tx: any) => (
              <div key={tx.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800 last:border-0 text-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge variant={tx.type === "payment" ? "success" : "warning"}>{tx.type === "payment" ? "Payment" : "Charge"}</Badge>
                    <span className="font-mono text-xs text-slate-400">{tx.id.slice(0, 8).toUpperCase()}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 truncate">{tx.note || (tx.items || []).map((i: any) => `${i.name} ×${i.quantity}`).join(", ") || "—"}</p>
                </div>
                <div className="text-right">
                  <p className={`font-semibold ${tx.type === "payment" ? "text-emerald-600" : ""}`}>{tx.type === "payment" ? "-" : ""}{money(Math.abs(tx.total))}</p>
                  <p className="text-[11px] text-slate-400">{formatDate(tx.date)} · balance {money(tx.runningBalance)}</p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "timeline" && (
        <div className="relative pl-5 space-y-4 before:absolute before:left-1.5 before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-slate-700">
          {(profile.timeline || []).length === 0 && <EmptyState icon={<History className="w-8 h-8" />} title="No timeline events yet" className="py-8" />}
          {(profile.timeline || []).map((ev: any) => (
            <div key={ev.id} className="relative">
              <span className={`absolute -left-[18px] top-1.5 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-slate-800 ${ev.type === "payment" ? "bg-emerald-500" : ev.type === "sale" ? "bg-sales" : ev.type === "loyalty" ? "bg-amber-500" : "bg-slate-400"}`} />
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{ev.title}</p>
                  {ev.description && <p className="text-xs text-slate-500 mt-0.5">{ev.description}</p>}
                </div>
                <div className="text-right shrink-0">
                  {ev.amount != null && <p className={`text-sm font-semibold ${ev.amount < 0 ? "text-emerald-600" : ""}`}>{ev.amount < 0 ? "-" : ""}{money(Math.abs(ev.amount))}</p>}
                  <p className="text-[11px] text-slate-400">{formatDateTime(ev.createdAt)}{ev.userName ? ` · ${ev.userName}` : ""}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="sticky bottom-0 -mx-6 -mb-5 px-6 py-3 bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <Button variant="success" onClick={() => openPayment()} disabled={outstanding <= 0}><Wallet className="w-4 h-4" /> Settle bills</Button>
          <Button variant="secondary" onClick={printStatement}><Printer className="w-4 h-4" /> Statement</Button>
        </div>
        <div className="text-xs text-slate-400">
          {summary.unpaidBills > 0 ? `${summary.unpaidBills} unpaid bill${summary.unpaidBills === 1 ? "" : "s"}` : "No unpaid bills"}
          {summary.overdueBills > 0 ? ` · ${summary.overdueBills} overdue` : ""}
        </div>
      </div>

      <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} amount={payAmount} setAmount={setPayAmount} method={payMethod} setMethod={setPayMethod} note={payNote} setNote={setPayNote} loading={payLoading} onSubmit={submitPayment} outstanding={outstanding} />
    </div>
  );
}

function PaymentModal({
  open, onClose, amount, setAmount, method, setMethod, note, setNote, loading, onSubmit, outstanding,
}: {
  open: boolean; onClose: () => void; amount: number; setAmount: (n: number) => void;
  method: string; setMethod: (s: string) => void; note: string; setNote: (s: string) => void;
  loading: boolean; onSubmit: () => void; outstanding: number;
}) {
  return (
    <Modal open={open} onClose={() => { if (!loading) onClose(); }} title="Receive Payment" description={`Outstanding: ${money(outstanding)}`} size="md"
      footer={
        <div className="flex gap-2 w-full">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button variant="success" className="flex-1" onClick={onSubmit} loading={loading} disabled={loading || amount <= 0}>Confirm Payment</Button>
        </div>
      }>
      <div className="space-y-3">
        <div><Label>Amount</Label><Input type="number" step="0.01" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value))} autoFocus /></div>
        <div>
          <Label>Payment method</Label>
          <select value={method} onChange={(e) => setMethod(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm">
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="mobile">Mobile Wallet</option>
          </select>
        </div>
        <div><Label>Note (optional)</Label><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Partial payment / bill reference" /></div>
      </div>
    </Modal>
  );
}
