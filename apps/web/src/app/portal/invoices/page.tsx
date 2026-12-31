"use client";

import { useEffect, useState } from "react";
import { portalApi, portalUpload } from "@/store/portal-auth";
import { assetUrl } from "@/lib/api";
import { Card, CardBody, Button, Badge, Input, Label, Textarea, EmptyState } from "@/components/ui";

interface Invoice {
  id: string;
  invoiceNumber: string;
  invoiceDate?: string | null;
  currency?: string;
  subtotal?: number;
  gstAmount?: number;
  amount: number;
  status: string;
  rejectionReason?: string | null;
  notes?: string | null;
  fileUrl?: string | null;
  paidAmount?: number;
  outstandingAmount?: number;
  paymentStatus?: string;
  createdAt: string;
  purchaseOrder?: { poNumber: string; total: number; outlet?: { name: string } };
}

const STATUS_MAP: Record<string, { label: string; variant: any }> = {
  submitted: { label: "Submitted", variant: "info" },
  approved: { label: "Approved", variant: "success" },
  paid: { label: "Paid (legacy)", variant: "success" },
  rejected: { label: "Rejected", variant: "danger" },
};

interface POOption { id: string; poNumber: string; total?: number }

export default function PortalInvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [pos, setPos] = useState<POOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [poId, setPoId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [currency, setCurrency] = useState("MVR");
  const [subtotal, setSubtotal] = useState("");
  const [gstAmount, setGstAmount] = useState("");
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [fileUrl, setFileUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [i, o] = await Promise.all([
        portalApi.get<Invoice[]>("/portal/invoices"),
        portalApi.get<any[]>("/portal/orders"),
      ]);
      setInvoices(i);
      setPos(o.map((x: any) => ({ id: x.id, poNumber: x.poNumber, total: x.amount ?? x.total })));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load invoices");
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const uploadFile = async (file: File) => {
    setUploading(true);
    try {
      const res = await portalUpload<{ fileUrl: string }>("/portal/upload", file);
      setFileUrl(res.fileUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    }
    setUploading(false);
  };

  const createInvoice = async () => {
    if (!poId || !invoiceNumber.trim() || !Number(amount)) {
      setError("Purchase order, invoice number and amount are required");
      return;
    }
    setSaving(true);
    try {
      await portalApi.post("/portal/invoices", {
        purchaseOrderId: poId,
        invoiceNumber: invoiceNumber.trim(),
        invoiceDate: invoiceDate || undefined,
        currency,
        subtotal: subtotal !== "" ? Number(subtotal) : undefined,
        gstAmount: gstAmount !== "" ? Number(gstAmount) : undefined,
        amount: Number(amount),
        notes: notes || undefined,
        fileUrl: fileUrl || undefined,
      });
      setShowNew(false);
      setPoId(""); setInvoiceNumber(""); setInvoiceDate(""); setSubtotal(""); setGstAmount(""); setAmount(""); setNotes(""); setFileUrl("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit invoice");
    }
    setSaving(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Invoices</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">Submit invoices linked to your purchase orders and track approval and payment.</p>
        </div>
        <Button onClick={() => setShowNew(true)}>Submit invoice</Button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>}

      {loading ? (
        <div className="text-slate-400 text-sm">Loading invoices…</div>
      ) : invoices.length === 0 ? (
        <EmptyState title="No invoices" description="Submit an invoice against one of your orders." />
      ) : (
        <div className="grid gap-3">
          {invoices.map((inv) => {
            const st = STATUS_MAP[inv.status] || { label: inv.status, variant: "neutral" };
            const payStatus = inv.paymentStatus || "unpaid";
            return (
              <Card key={inv.id} padding="md">
                <CardBody className="p-0 flex flex-wrap items-center gap-x-5 gap-y-2">
                  <div className="min-w-36">
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">{inv.invoiceNumber}</div>
                    <div className="text-xs text-slate-400 mt-1">
                      {inv.invoiceDate ? new Date(inv.invoiceDate).toLocaleDateString() : new Date(inv.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="min-w-24 font-mono text-sm text-slate-600 dark:text-slate-300">{inv.purchaseOrder?.poNumber || "—"}</div>
                  <div className="min-w-28 text-right font-semibold text-slate-800 dark:text-slate-100">
                    {inv.amount.toLocaleString()} {inv.currency || "MVR"}
                    {inv.gstAmount ? <p className="text-[11px] font-normal text-slate-400">incl. GST {inv.gstAmount.toLocaleString()}</p> : null}
                  </div>
                  <div className="min-w-24"><Badge variant={st.variant}>{st.label}</Badge></div>
                  <div className="min-w-28">
                    <Badge variant={payStatus === "paid" ? "success" : payStatus === "partial" ? "warning" : payStatus === "overpaid" ? "danger" : "neutral"}>{payStatus}</Badge>
                    {inv.paidAmount ? <p className="text-[11px] text-slate-400 mt-0.5">{inv.paidAmount.toLocaleString()} paid · {inv.outstandingAmount?.toLocaleString()} due</p> : null}
                  </div>
                  {inv.rejectionReason && <div className="text-xs text-red-600">Rejected: {inv.rejectionReason}</div>}
                  {inv.fileUrl && (
                    <a href={assetUrl(inv.fileUrl)} target="_blank" rel="noreferrer" className="text-sm font-medium text-green-700 dark:text-green-500 hover:underline">Invoice file</a>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {showNew && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-lg rounded-2xl max-h-[90vh] overflow-y-auto">
            <CardBody className="p-6 space-y-4">
              <div className="flex items-start justify-between">
                <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">Submit an invoice</h3>
                <button onClick={() => setShowNew(false)} className="text-slate-400 hover:text-slate-600 text-xl leading-none">×</button>
              </div>
              <div>
                <Label className="text-sm font-medium">Purchase order</Label>
                <select value={poId} onChange={(e) => setPoId(e.target.value)} className="w-full h-11 px-4 rounded-xl border border-slate-200 bg-white text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
                  <option value="">Select an order…</option>
                  {pos.map((p) => <option key={p.id} value={p.id}>{p.poNumber}{p.total ? ` · ${p.total.toLocaleString()}` : ""}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="text-sm">Invoice number</Label><Input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} placeholder="INV-2026-001" /></div>
                <div><Label className="text-sm">Invoice date</Label><Input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} /></div>
                <div><Label className="text-sm">Currency</Label><Input value={currency} onChange={(e) => setCurrency(e.target.value)} /></div>
                <div><Label className="text-sm">Invoice total *</Label><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" min="0" /></div>
                <div><Label className="text-sm">Subtotal (excl. tax)</Label><Input type="number" value={subtotal} onChange={(e) => setSubtotal(e.target.value)} placeholder="Optional" /></div>
                <div><Label className="text-sm">GST / tax amount</Label><Input type="number" value={gstAmount} onChange={(e) => setGstAmount(e.target.value)} placeholder="0.00" /></div>
              </div>
              <div>
                <Label className="text-sm">Invoice PDF / image attachment</Label>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer text-sm">
                    {uploading ? "Uploading..." : fileUrl ? "Replace file" : "Upload invoice file"}
                    <input type="file" accept="image/*,application/pdf" className="hidden" disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadFile(f); }} />
                  </label>
                  {fileUrl && <a href={assetUrl(fileUrl)} target="_blank" rel="noreferrer" className="text-sm text-green-700 underline">Preview</a>}
                </div>
              </div>
              <div><Label className="text-sm">Notes</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Optional notes for the buyer" /></div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setShowNew(false)}>Cancel</Button>
                <Button disabled={saving} onClick={createInvoice}>{saving ? "Saving…" : "Submit invoice"}</Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
