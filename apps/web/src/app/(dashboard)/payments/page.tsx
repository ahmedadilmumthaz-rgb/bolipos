"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { CreditCard, Eye, FileSpreadsheet, FileText, Paperclip } from "lucide-react";

import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {useSocketEvent} from "@/lib/socket";
import {formatCurrency} from "@/lib/currency";
import {
  Button, Badge, Input, Modal, EmptyState,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

interface SaleItem {
  id: string;
  productName: string;
  quantity: number;
  refundedQuantity: number;
  unitPrice: number;
  totalPrice: number;
}

interface Sale {
  id: string;
  receiptSlug?: string | null;
  total: number;
  paymentMethod: string;
  paymentReference?: string | null;
  status: string;
  createdAt: string;
  customer?: { name: string };
  items: SaleItem[];
  verificationStatus?: string | null;
  proofImage?: string | null;
  verifiedBy?: string | null;
  note?: string | null;
}

export default function PaymentsPage() {
  const {toast} = useToast();
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [actionSale, setActionSale] = useState<Sale | null>(null);
  const [actionType, setActionType] = useState<"refund" | "void" | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [refundQtys, setRefundQtys] = useState<Record<string, number>>({});
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const frameRef = useRef<HTMLIFrameElement>(null);

  const fetchSales = () => {
    setLoading(true);
    api.get<Sale[]>("/sales").then(setSales).finally(() => setLoading(false));
  };

  useEffect(() => { fetchSales(); }, []);

  useSocketEvent("sale:created", useCallback(() => {
    fetchSales();
  }, []));

  const filtered = sales.filter((s) => {
    if (filter && s.paymentMethod !== filter) return false;
    if (statusFilter && s.status !== statusFilter) return false;
    if (startDate && new Date(s.createdAt) < new Date(startDate)) return false;
    if (endDate) {
      const end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
      if (new Date(s.createdAt) > end) return false;
    }
    return true;
  });

  const paymentMethods = [...new Set(sales.map((s) => s.paymentMethod))];
  const statuses = [...new Set(sales.map((s) => s.status))];

  const handleAction = async () => {
    if (!actionSale) return;
    setActionLoading(true);
    try {
      if (actionType === "refund") {
        const items = Object.entries(refundQtys).filter(([, qty]) => qty > 0).map(([saleItemId, quantity]) => ({ saleItemId, quantity }));
        const body: any = { reason: actionReason || undefined };
        if (items.length > 0 && items.length < actionSale.items.length) {
          body.items = items;
        }
        await api.post(`/sales/${actionSale.id}/refund`, body);
      } else {
        await api.post(`/sales/${actionSale.id}/void`, { reason: actionReason || undefined });
      }
      setActionSale(null);
      setActionType(null);
      setActionReason("");
      fetchSales();
    } catch {
      toast("Action failed — check connection", "error");
    }
    setActionLoading(false);
  };

  const exportPdf = () => {
    const rows = filtered.map((s) => `
      <tr><td style="padding:10px 12px;border-bottom:1px solid var(--border)">${s.id.slice(0, 8).toUpperCase()}</td>
        <td style="padding:10px 12px;border-bottom:1px solid var(--border)">${s.customer?.name || "Walk-in"}</td>
        <td style="padding:10px 12px;border-bottom:1px solid var(--border);text-align:center">${s.items?.length || 0}</td>
        <td style="padding:10px 12px;border-bottom:1px solid var(--border);text-align:right">${formatCurrency(s.total)}</td>
        <td style="padding:10px 12px;border-bottom:1px solid var(--border);text-transform:capitalize">${s.paymentMethod.replace("_", " ")}</td>
        <td style="padding:10px 12px;border-bottom:1px solid var(--border)">${s.status}</td>
        <td style="padding:10px 12px;border-bottom:1px solid var(--border)">${new Date(s.createdAt).toLocaleDateString()}</td></tr>`).join("");
    const dateRange = startDate || endDate ? `${startDate || "earliest"} to ${endDate || "today"}` : "All time";
    const total = filtered.reduce((s, r) => s + r.total, 0);
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Payments Report</title>
<style>
:root{--primary:#4F46E5;--text:#0F172A;--muted:#64748B;--border:#E2E8F0;--bg:#F8FAFC}
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'Inter',sans-serif;background:var(--bg);color:var(--text);padding:30px}
.report{max-width:1100px;margin:auto;background:#fff;border-radius:16px;padding:40px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
h2{font-size:28px;font-weight:800;color:var(--primary);text-align:center;margin-bottom:4px}
.sub{text-align:center;color:var(--muted);margin-bottom:24px}
table{width:100%;border-collapse:collapse}
thead{background:#F8FAFC}th{text-align:left;padding:12px;font-size:11px;font-weight:600;color:var(--muted);text-transform:uppercase}
td{padding:10px 12px;border-bottom:1px solid var(--border);font-size:13px}
.total{font-weight:700;border-top:2px solid var(--primary);font-size:15px;color:var(--primary)}
.footer{text-align:center;margin-top:24px;color:var(--muted);font-size:12px}
@media print{@page{size:A4 landscape;margin:8mm}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}body{background:white;padding:0;font-size:8px}.report{box-shadow:none;border-radius:0;max-width:100%;padding:12px}h2{font-size:18px;margin-bottom:2px}.sub{font-size:9px;margin-bottom:8px}th{padding:4px 6px;font-size:8px}td{padding:3px 6px;font-size:8px}.total{font-size:10px}}
</style></head><body>
<div class="report"><h2>Payments Report</h2><p class="sub">${dateRange} · ${filtered.length} transactions</p>
<table><thead><tr><th>ID</th><th>Customer</th><th style="text-align:center">Items</th><th style="text-align:right">Total</th><th>Method</th><th>Status</th><th>Date</th></tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr class="total"><td colspan="3">Total</td><td style="text-align:right">${formatCurrency(total)}</td><td colspan="3"></td></tr></tfoot></table>
<p class="footer">Generated on ${new Date().toLocaleString()}</p></div></body></html>`;
    const frame = frameRef.current;
    if (!frame) return;
    const doc = frame.contentDocument || frame.contentWindow!.document;
    doc.open(); doc.write(html); doc.close();
    setTimeout(() => { frame.contentWindow!.focus(); frame.contentWindow!.print(); }, 250);
  };

  const exportExcel = () => {
    const header = "ID,Customer,Items,Total,Method,Status,Date\n";
    const rows = filtered.map((s) =>
      `"${s.id.slice(0, 8).toUpperCase()}","${s.customer?.name || "Walk-in"}",${s.items?.length || 0},${s.total.toFixed(2)},"${s.paymentMethod}","${s.status}","${new Date(s.createdAt).toLocaleDateString()}"`
    ).join("\n");
    const total = filtered.reduce((s, r) => s + r.total, 0);
    const csv = "\uFEFF" + header + rows + `\n,,,${total.toFixed(2)},,,\n`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `payments-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <p className="text-slate-500">Loading payments...</p>;

  return (
    <div>
      <iframe ref={frameRef} style={{ position: "absolute", width: 0, height: 0, border: "none" }} title="print-frame" />

      <div className="page-header">
        <h2 className="page-title">Payments</h2>
        <div className="flex gap-2">
          <Button variant="outline" className="border-sales text-sales hover:bg-sales-light" onClick={exportPdf} disabled={filtered.length === 0}><FileText className="w-4 h-4 inline-block" /> PDF</Button>
          <Button variant="outline" className="border-green-600 text-green-600 hover:bg-green-50" onClick={exportExcel} disabled={filtered.length === 0}><FileSpreadsheet className="w-4 h-4 inline-block" /> Excel</Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-500">From</label>
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-auto" />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-500">To</label>
          <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-auto" />
        </div>
        {(startDate || endDate) && (
          <button onClick={() => { setStartDate(""); setEndDate(""); }} className="text-xs text-slate-500 hover:text-slate-700">Clear</button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        <Button
          size="sm"
          variant={!filter ? "primary" : "secondary"}
          onClick={() => setFilter("")}
        >
          All
        </Button>
        {paymentMethods.map((pm) => (
          <Button
            key={pm}
            size="sm"
            variant={filter === pm ? "primary" : "secondary"}
            onClick={() => setFilter(pm)}
          >
            {pm.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
          </Button>
        ))}
        <span className="w-px bg-slate-200 mx-1" />
        {statuses.map((st) => (
          <Button key={st} size="sm" variant={statusFilter === st ? "primary" : "secondary"} onClick={() => setStatusFilter(st === statusFilter ? "" : st)}>
            {st === "pending_verification" ? "Pending Verification" : st.charAt(0).toUpperCase() + st.slice(1)}
          </Button>
        ))}
      </div>

      <TableContainer>
        <TableScroll>
          <Table>
            <THead>
              <Tr>
                <Th>Customer</Th>
                <Th>Items</Th>
                <Th>Total</Th>
                <Th>Method</Th>
                <Th>Status</Th>
                <Th>Date</Th>
                <Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {filtered.map((s) => (
                <Tr key={s.id}>
                  <Td className="font-medium">{s.customer?.name || "Walk-in"}</Td>
                  <Td className="text-slate-500">{s.items?.length || 0} items</Td>
                  <Td className="font-bold">{formatCurrency(s.total)}</Td>
                  <Td>
                    <Badge variant="primary" className="capitalize">{s.paymentMethod}</Badge>
                    {s.paymentMethod === "bank_transfer" && s.paymentReference && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono break-all">Ref: {s.paymentReference}</p>
                    )}
                  </Td>
                  <Td>
                    <Badge variant={s.status === "completed" ? "success" : s.status === "refunded" ? "warning" : s.status === "voided" ? "neutral" : s.status === "pending_verification" ? "pending" : "pending"} className="capitalize">
                      {s.status.replace(/_/g, " ")}
                    </Badge>
                  </Td>
                  <Td className="text-slate-500">{new Date(s.createdAt).toLocaleDateString()}</Td>
                  <Td>
                    {s.status === "completed" && (
                      <div className="flex gap-2">
                        <Button size="xs" variant="success-soft" onClick={() => { setActionSale(s); setActionType("refund"); setActionReason(""); }}>Refund</Button>
                        <Button size="xs" variant="secondary" onClick={() => { setActionSale(s); setActionType("void"); setActionReason(""); }}>Void</Button>
                      </div>
                    )}
                    {s.status === "pending_verification" && (
                      <div className="flex flex-col gap-1">
                        <div className="flex gap-1">
                          <Button size="xs" variant="success-soft" onClick={async () => {
                            try { await api.post(`/sales/${s.id}/verify`, {}); fetchSales(); toast("Payment verified!", "success"); }
                            catch { toast("Verification failed", "error"); }
                          }}>✓ Verify</Button>
                          <Button size="xs" variant="danger-soft" onClick={async () => {
                            const reason = prompt("Rejection reason (optional):");
                            try { await api.post(`/sales/${s.id}/reject`, { reason: reason || undefined }); fetchSales(); toast("Payment rejected", "success"); }
                            catch { toast("Rejection failed", "error"); }
                          }}>✕ Reject</Button>
                        </div>
                        {(!s.proofImage) && (
                          <label className="text-xs text-sales hover:text-sales cursor-pointer font-medium">
                            <Paperclip className="w-4 h-4 inline-block" /> Upload Proof
                            <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                              const file = e.target.files?.[0]; if (!file) return;
                              const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
                              const token = localStorage.getItem("token");
                              const fd = new FormData(); fd.append("file", file);
                              try {
                                await fetch(`${API_BASE}/sales/${s.id}/upload-proof`, { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: fd });
                                fetchSales(); toast("Proof uploaded!", "success");
                              } catch { toast("Upload failed", "error"); }
                              e.target.value = "";
                            }} />
                          </label>
                        )}
                        {s.proofImage && (
                          <button onClick={() => setActionSale(s)}
                            className="text-xs text-sales hover:text-sales font-medium text-left"><Eye className="w-4 h-4 inline-block" /> View Proof</button>
                        )}
                      </div>
                    )}
                  </Td>
                </Tr>
              ))}
              {filtered.length === 0 && (
                <Tr><Td colSpan={7}><EmptyState icon={<CreditCard className="w-8 h-8" />} title="No payments found" /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      {/* Proof Image Modal (when no actionType) */}
      <Modal
        open={!!actionSale && !actionType}
        onClose={() => setActionSale(null)}
        title="Payment Proof"
        footer={<Button variant="secondary" onClick={() => setActionSale(null)}>Close</Button>}
      >
        {actionSale && (
          <>
            <p className="text-sm text-slate-500 mb-4">
              Sale #{actionSale.id.slice(0, 8).toUpperCase()} — {formatCurrency(actionSale.total)}
              {actionSale.paymentMethod === "bank_transfer" && actionSale.paymentReference && (
                <span className="block text-xs text-slate-500 mt-1">Transfer reference: <span className="font-mono">{actionSale.paymentReference}</span></span>
              )}
            </p>
            {actionSale.proofImage ? (
              <img src={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}${actionSale.proofImage}`} alt="Payment proof" className="w-full rounded-xl border" />
            ) : (
              <p className="text-sm text-slate-400 text-center py-8">No proof uploaded</p>
            )}
            {actionSale.note?.startsWith("Rejected:") && <p className="text-sm text-red-600 mt-3 bg-red-50 dark:bg-red-950/40 rounded-lg px-3 py-2">Note: {actionSale.note}</p>}
          </>
        )}
      </Modal>

      {/* Refund / Void modal */}
      <Modal
        open={!!actionSale && !!actionType}
        onClose={() => { setActionSale(null); setActionType(null); }}
        title={actionType ? `${actionType} Sale` : ""}
        size={actionType === "refund" ? "lg" : "md"}
        footer={
          <>
            <Button variant="secondary" onClick={() => { setActionSale(null); setActionType(null); }}>Cancel</Button>
            <Button onClick={handleAction} loading={actionLoading} variant={actionType === "refund" ? "warning" : "danger"}>
              {actionLoading ? "Processing..." : `Confirm ${actionType}`}
            </Button>
          </>
        }
      >
        {actionSale && (
          <>
            <p className="text-sm text-slate-500 mb-4">
              Sale #{actionSale.id.slice(0, 8).toUpperCase()} — {formatCurrency(actionSale.total)}
            </p>

            {actionType === "refund" && actionSale.items && (
              <div className="mb-4">
                <p className="text-sm font-medium text-slate-600 mb-2">Select items to refund (0 = skip):</p>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {actionSale.items.map((item) => {
                    const maxRefund = item.quantity - (item.refundedQuantity || 0);
                    return (
                      <div key={item.id} className="flex items-center gap-3 bg-slate-50 dark:bg-slate-700/50 rounded-xl px-3 py-2">
                        <span className="flex-1 text-sm truncate">{item.productName}</span>
                        <span className="text-xs text-slate-400">x{item.quantity}{item.refundedQuantity > 0 ? ` (${item.refundedQuantity} refunded)` : ""}</span>
                        <span className="text-xs text-slate-500 w-16 text-right">{formatCurrency(item.totalPrice)}</span>
                        <Input type="number" min={0} max={maxRefund}
                          value={refundQtys[item.id] ?? ""}
                          onChange={(e) => setRefundQtys((prev) => ({ ...prev, [item.id]: Math.min(maxRefund, Math.max(0, Number(e.target.value) || 0)) }))}
                          className="w-16 text-center py-1.5"
                          placeholder="0"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mb-4">
              <label className="text-sm text-slate-500">Reason (optional)</label>
              <Input
                type="text"
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="e.g. Customer returned item"
                className="mt-1"
              />
            </div>
            {actionType === "void" && (
              <p className="text-sm text-kitchen mb-4">
                This will reverse the sale, restore inventory, and create a reversing journal entry.
              </p>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}
