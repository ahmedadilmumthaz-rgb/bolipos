"use client";

import { useEffect, useState } from "react";
import { FileText, Receipt, BadgeCheck, Clock3, RotateCcw, RefreshCw } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { useToast } from "@/components/Toast";
import {
  Button, Card, CardBody, Badge, Input, Label, Modal, StatCard, Select,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td, EmptyState,
} from "@/components/ui";

interface CreditNote {
  id: string;
  creditNoteNumber: string;
  supplier: { id: string; name: string };
  supplierReturn: { returnNumber: string; reason: string } | null;
  amount: number;
  appliedAmount: number;
  remainingAmount: number;
  issuedDate: string;
  status: string;
  notes: string | null;
}

interface SupplierReturnDoc {
  id: string;
  returnNumber: string;
  subtotal: number;
  supplier: { id: string; name: string } | null;
}

interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: string;
  total: number;
}

const CN_STATUS: Record<string, string> = {
  pending: "bg-amber-100 text-amber-700",
  applied: "bg-green-100 text-green-700",
  expired: "bg-slate-200 text-slate-600",
};

export default function CreditNotesPage() {
  const { toast } = useToast();
  const [notes, setNotes] = useState<CreditNote[]>([]);
  const [returns, setReturns] = useState<SupplierReturnDoc[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [selectedReturn, setSelectedReturn] = useState("");
  const [cnAmount, setCnAmount] = useState(0);
  const [cnNotes, setCnNotes] = useState("");
  const [cnIssuedDate, setCnIssuedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [creating, setCreating] = useState(false);
  const [applyTarget, setApplyTarget] = useState<CreditNote | null>(null);
  const [applyPO, setApplyPO] = useState("");
  const [applyAmount, setApplyAmount] = useState(0);
  const [applying, setApplying] = useState(false);
  const [viewing, setViewing] = useState<CreditNote | null>(null);
  const [viewDetail, setViewDetail] = useState<any>(null);

  const fetchNotes = async () => {
    const data = await api.get<CreditNote[]>("/credit-notes");
    setNotes(data);
  };

  useEffect(() => {
    Promise.all([
      api.get<CreditNote[]>("/credit-notes").then(setNotes),
      api.get<SupplierReturnDoc[]>("/supplier-returns").then(setReturns),
      api.get<PurchaseOrder[]>("/purchase-orders").then(setOrders),
    ]).finally(() => setLoading(false));
  }, []);

  const openCreate = () => {
    setSelectedReturn("");
    setCnAmount(0);
    setCnNotes("");
    setCnIssuedDate(new Date().toISOString().slice(0, 10));
    setShowCreate(true);
  };

  const handleCreate = async () => {
    if (!selectedReturn || cnAmount <= 0) return;
    setCreating(true);
    try {
      const created = await api.post<CreditNote>("/credit-notes", {
        supplierReturnId: selectedReturn, amount: cnAmount,
        issuedDate: cnIssuedDate, notes: cnNotes || undefined,
      });
      toast(`Credit note ${created.creditNoteNumber} created!`, "success");
      setShowCreate(false);
      await fetchNotes();
    } catch { toast("Failed to create credit note", "error"); }
    setCreating(false);
  };

  const handleApply = async () => {
    if (!applyTarget || !applyPO || applyAmount <= 0) return;
    setApplying(true);
    try {
      await api.post(`/credit-notes/${applyTarget.id}/apply`, { purchaseOrderId: applyPO, amount: applyAmount });
      toast("Credit applied!", "success");
      setApplyTarget(null);
      setApplyPO("");
      setApplyAmount(0);
      await fetchNotes();
    } catch { toast("Failed to apply credit", "error"); }
    setApplying(false);
  };

  const handleExpire = async (note: CreditNote) => {
    if (!confirm(`Expire credit note ${note.creditNoteNumber}?`)) return;
    try {
      await api.post(`/credit-notes/${note.id}/expire`, {});
      toast("Credit note expired", "success");
      await fetchNotes();
    } catch { toast("Failed to expire credit note", "error"); }
  };

  const openDetail = async (note: CreditNote) => {
    setViewing(note);
    const detail = await api.get<any>(`/credit-notes/${note.id}`);
    setViewDetail(detail);
  };

  if (loading) return <p className="text-slate-500">Loading credit notes...</p>;

  const available = notes.filter((n) => n.status === "pending").reduce((s, n) => s + n.remainingAmount, 0);
  const applied = notes.filter((n) => n.status === "applied").reduce((s, n) => s + n.appliedAmount, 0);
  const outstanding = notes.filter((n) => n.status === "pending").reduce((s, n) => s + n.amount, 0);
  const expired = notes.filter((n) => n.status === "expired").reduce((s, n) => s + n.remainingAmount, 0);
  const spendableOrders = orders.filter((o) => ["pending_approval", "approved", "sent", "partial", "received"].includes(o.status));

  const filtered = statusFilter ? notes.filter((n) => n.status === statusFilter) : notes;

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Supplier Credit Notes</h2>
        <Button onClick={openCreate} disabled={returns.length === 0}>+ Create from Return</Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard label="Available Credits" value={formatCurrency(available)} variant="success" icon={<BadgeCheck className="w-5 h-5" />} />
        <StatCard label="Credits Applied" value={formatCurrency(applied)} variant="info" icon={<Receipt className="w-5 h-5" />} />
        <StatCard label="Outstanding Credits" value={formatCurrency(outstanding)} variant="warning" icon={<Clock3 className="w-5 h-5" />} />
        <StatCard label="Expired Credits" value={formatCurrency(expired)} variant="danger" icon={<RotateCcw className="w-5 h-5" />} />
      </div>

      <div className="flex gap-2 mb-6">
        {["", "pending", "applied", "expired"].map((s) => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition ${statusFilter === s ? "bg-sales text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"}`}>
            {s ? s.charAt(0).toUpperCase() + s.slice(1) : "All"}
          </button>
        ))}
      </div>

      <Card>
        <CardBody>
          <TableContainer>
            <TableScroll>
              <Table>
                <THead>
                  <Tr>
                    <Th>Credit Note</Th>
                    <Th>Supplier</Th>
                    <Th>From Return</Th>
                    <Th className="text-right">Amount</Th>
                    <Th className="text-right">Applied</Th>
                    <Th className="text-right">Remaining</Th>
                    <Th>Issued</Th>
                    <Th>Status</Th>
                    <Th>Actions</Th>
                  </Tr>
                </THead>
                <TBody>
                  {filtered.map((n) => (
                    <Tr key={n.id}>
                      <Td className="font-medium">{n.creditNoteNumber}</Td>
                      <Td>{n.supplier.name}</Td>
                      <Td className="text-slate-500">{n.supplierReturn?.returnNumber || "—"}</Td>
                      <Td className="text-right font-medium">{formatCurrency(n.amount)}</Td>
                      <Td className="text-right text-slate-500">{formatCurrency(n.appliedAmount)}</Td>
                      <Td className="text-right text-slate-500">{formatCurrency(n.remainingAmount)}</Td>
                      <Td className="text-slate-500">{new Date(n.issuedDate).toLocaleDateString()}</Td>
                      <Td>
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${CN_STATUS[n.status] || "bg-slate-100 text-slate-600"}`}>
                          {n.status}
                        </span>
                      </Td>
                      <Td className="space-x-2">
                        <Button variant="ghost" size="sm" className="text-sales hover:text-sales" onClick={() => openDetail(n)}>View</Button>
                        {n.status === "pending" && n.remainingAmount > 0 && (
                          <Button variant="ghost" size="sm" className="text-green-600 hover:text-green-800"
                            onClick={() => { setApplyTarget(n); setApplyPO(""); setApplyAmount(n.remainingAmount); }}>
                            Apply Credit
                          </Button>
                        )}
                        {n.status === "pending" && (
                          <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-800" onClick={() => handleExpire(n)}>Expire</Button>
                        )}
                      </Td>
                    </Tr>
                  ))}
                  {filtered.length === 0 && (
                    <Tr><Td colSpan={9}><EmptyState icon={<FileText className="w-8 h-8" />} title="No credit notes yet" description="Create one from a supplier return." /></Td></Tr>
                  )}
                </TBody>
              </Table>
            </TableScroll>
          </TableContainer>
        </CardBody>
      </Card>

      {/* Create Modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Create Credit Note" size="md"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button className="flex-1" onClick={handleCreate} disabled={creating || !selectedReturn || cnAmount <= 0}>
              {creating ? "Creating..." : "Create Credit Note"}
            </Button>
          </>
        }>
        <div className="space-y-4">
          <div>
            <Label className="text-sm">Supplier Return</Label>
            <Select value={selectedReturn} onChange={(e) => {
              setSelectedReturn(e.target.value);
              const r = returns.find((x) => x.id === e.target.value);
              setCnAmount(r?.subtotal || 0);
            }}>
              <option value="">Select return...</option>
              {returns.map((r) => (
                <option key={r.id} value={r.id}>{r.returnNumber} — {r.supplier?.name || "Unknown"} ({formatCurrency(r.subtotal)})</option>
              ))}
            </Select>
          </div>
          <div>
            <Label className="text-sm">Amount</Label>
            <Input type="number" min={0} step="any" value={cnAmount} onChange={(e) => setCnAmount(Number(e.target.value))} />
          </div>
          <div>
            <Label className="text-sm">Issued Date</Label>
            <Input type="date" value={cnIssuedDate} onChange={(e) => setCnIssuedDate(e.target.value)} />
          </div>
          <div>
            <Label className="text-sm">Notes</Label>
            <Input type="text" value={cnNotes} onChange={(e) => setCnNotes(e.target.value)} placeholder="Optional" />
          </div>
        </div>
      </Modal>

      {/* Apply Modal */}
      <Modal open={!!applyTarget} onClose={() => setApplyTarget(null)} title={`Apply Credit — ${applyTarget?.creditNoteNumber}`} size="md"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setApplyTarget(null)}>Cancel</Button>
            <Button variant="success" className="flex-1" onClick={handleApply} disabled={applying || !applyPO || applyAmount <= 0}>
              {applying ? "Applying..." : "Apply Credit"}
            </Button>
          </>
        }>
        {applyTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-500">Available: <span className="font-semibold text-slate-800">{formatCurrency(applyTarget.remainingAmount)}</span></p>
            <div>
              <Label className="text-sm">Purchase Order</Label>
              <Select value={applyPO} onChange={(e) => setApplyPO(e.target.value)}>
                <option value="">Select PO...</option>
                {spendableOrders.map((o) => (
                  <option key={o.id} value={o.id}>{o.poNumber} — {formatCurrency(o.total)}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label className="text-sm">Amount</Label>
              <Input type="number" min={0} step="any" max={applyTarget.remainingAmount}
                value={applyAmount} onChange={(e) => setApplyAmount(Math.min(applyTarget.remainingAmount, Math.max(0, Number(e.target.value))))} />
            </div>
          </div>
        )}
      </Modal>

      {/* Detail Modal */}
      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.creditNoteNumber} size="lg"
        footer={<><Button variant="secondary" onClick={() => setViewing(null)}>Close</Button></>}>
        {viewDetail && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-4">
              <div><span className="text-slate-500">Supplier:</span><p className="font-medium">{viewDetail.supplier.name}</p></div>
              <div><span className="text-slate-500">Status:</span><p><Badge variant={viewDetail.status === "applied" ? "success" : viewDetail.status === "expired" ? "neutral" : "warning"}>{viewDetail.status}</Badge></p></div>
              <div><span className="text-slate-500">Amount:</span><p className="font-medium">{formatCurrency(viewDetail.amount)}</p></div>
              <div><span className="text-slate-500">Applied:</span><p className="font-medium text-green-700">{formatCurrency(viewDetail.appliedAmount)}</p></div>
              <div><span className="text-slate-500">Remaining:</span><p className="font-medium">{formatCurrency(viewDetail.remainingAmount)}</p></div>
              <div><span className="text-slate-500">Issued:</span><p>{new Date(viewDetail.issuedDate).toLocaleDateString()}</p></div>
            </div>
            {viewDetail.supplierReturn && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-3">
                <p className="font-medium mb-1">{viewDetail.supplierReturn.returnNumber} — {viewDetail.supplierReturn.reason}</p>
                {viewDetail.supplierReturn.items.map((it: any, i: number) => (
                  <p key={i} className="text-slate-500">{it.product.name} × {it.quantity}</p>
                ))}
              </div>
            )}
            {viewDetail.notes && <p className="text-slate-500">Notes: {viewDetail.notes}</p>}
            <div>
              <p className="font-medium mb-2">Applications</p>
              {viewDetail.applications.length === 0 ? (
                <p className="text-slate-400">No applications yet.</p>
              ) : (
                <TableContainer>
                  <TableScroll>
                    <Table>
                      <THead><Tr><Th>PO</Th><Th className="text-right">Amount</Th><Th>Date</Th></Tr></THead>
                      <TBody>
                        {viewDetail.applications.map((a: any) => (
                          <Tr key={a.id}>
                            <Td>{a.purchaseOrder.poNumber}</Td>
                            <Td className="text-right">{formatCurrency(a.amountApplied)}</Td>
                            <Td className="text-slate-500">{new Date(a.createdAt).toLocaleDateString()}</Td>
                          </Tr>
                        ))}
                      </TBody>
                    </Table>
                  </TableScroll>
                </TableContainer>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}