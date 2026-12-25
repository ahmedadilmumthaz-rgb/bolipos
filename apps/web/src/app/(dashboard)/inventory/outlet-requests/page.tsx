"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Package, RefreshCcw, Send, Sparkles, Store, CheckCircle2, XCircle, Truck } from "lucide-react";

import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { useCurrentOutlet } from "@/components/OutletDropdown";
import {
  Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, FilterChip, Input, Label, Modal, Skeleton,
  Table, TableContainer, TableScroll, TBody, THead, Tr, Th, Td, statusVariant,
} from "@/components/ui";

interface Outlet { id: string; name: string; code?: string }
interface Product { id: string; name: string; sku?: string }

interface RequestItem { id: string; productId: string; quantity: number; product?: { name: string; sku?: string } }
interface StockRequest {
  id: string; requestNumber: string; status: string; notes?: string;
  requestingOutlet: { id: string; name: string }; supplyingOutlet: { id: string; name: string };
  items: RequestItem[]; createdAt: string; transferId?: string;
}

interface Opportunity {
  productId: string; name: string;
  fromOutletId: string; fromOutletName: string;
  toOutletId: string; toOutletName: string;
  qty: number; fromDays: number | null; toDays: number | null;
}

const STATUSES = ["", "draft", "submitted", "approved", "rejected", "fulfilled", "cancelled"];

export default function OutletRequestsPage() {
  const { toast } = useToast();
  const { current } = useCurrentOutlet();
  const [requests, setRequests] = useState<StockRequest[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [suggestions, setSuggestions] = useState<Opportunity[]>([]);
  const [suggestionInsights, setSuggestionInsights] = useState<{ id: string; title: string; body: string }[]>([]);

  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<{ supplyingOutletId: string; requestingOutletId: string; notes: string; items: { productId: string; quantity: number }[] }>({
    supplyingOutletId: "", requestingOutletId: "", notes: "", items: [{ productId: "", quantity: 1 }],
  });
  const [productSearch, setProductSearch] = useState<Record<number, string>>({});
  const [showDropdown, setShowDropdown] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    const url = statusFilter ? `/outlet-requests?status=${statusFilter}` : "/outlet-requests";
    api.get<StockRequest[]>(url).then(setRequests).catch(() => toast("Failed to load requests", "error")).finally(() => setLoading(false));
  }, [statusFilter]);

  const loadSuggestions = useCallback(() => {
    api.get<{ opportunities: Opportunity[]; insights: { id: string; title: string; body: string }[] }>("/outlet-requests/suggestions")
      .then((r) => { setSuggestions(r.opportunities || []); setSuggestionInsights(r.insights || []); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
    loadSuggestions();
    api.get<Outlet[]>("/outlets").then(setOutlets).catch(() => {});
    api.get<Product[]>("/products").then(setProducts).catch(() => {});
  }, [load, loadSuggestions]);

  const currentOutletId = current?.id ?? "";

  const doAction = async (id: string, action: "submit" | "approve" | "reject" | "fulfill" | "cancel") => {
    setBusy(true);
    try {
      const r = await api.post<StockRequest>(`/outlet-requests/${id}/${action}`, {});
      toast(`Request ${action}ed`, "success");
      load();
    } catch (e) {
      const msg = (e as { message?: string })?.message;
      toast(msg || `Failed to ${action}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async () => {
    if (!form.supplyingOutletId || !form.requestingOutletId) { toast("Select both outlets", "error"); return; }
    const items = form.items.filter((i) => i.productId && i.quantity > 0);
    if (items.length === 0) { toast("Add at least one item", "error"); return; }
    setBusy(true);
    try {
      if (editingId) {
        await api.put(`/outlet-requests/${editingId}`, { supplyingOutletId: form.supplyingOutletId, requestingOutletId: form.requestingOutletId, notes: form.notes, items });
        toast("Request updated", "success");
      } else {
        await api.post("/outlet-requests", { supplyingOutletId: form.supplyingOutletId, requestingOutletId: form.requestingOutletId, notes: form.notes, items });
        toast("Request created", "success");
      }
      setShowCreate(false);
      setEditingId(null);
      setForm({ supplyingOutletId: "", requestingOutletId: currentOutletId, notes: "", items: [{ productId: "", quantity: 1 }] });
      load();
    } catch (e) {
      toast((e as { message?: string })?.message || "Failed to save request", "error");
    } finally {
      setBusy(false);
    }
  };

  const openEdit = (r: StockRequest) => {
    setEditingId(r.id);
    setForm({
      supplyingOutletId: r.supplyingOutlet?.id || "",
      requestingOutletId: r.requestingOutlet?.id || "",
      notes: r.notes || "",
      items: r.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
    });
    setShowCreate(true);
  };

  const createFromSuggestion = async (o: Opportunity) => {
    setBusy(true);
    try {
      await api.post("/outlet-requests", {
        supplyingOutletId: o.fromOutletId,
        requestingOutletId: o.toOutletId,
        notes: `Suggested transfer: ${o.name} (${o.qty} units)`,
        items: [{ productId: o.productId, quantity: o.qty }],
      });
      load();
      loadSuggestions();
      toast("Request drafted from suggestion", "success");
    } catch (e) {
      toast((e as { message?: string })?.message || "Failed to create request", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Outlet Requests</h2>
          <p className="page-subtitle">Request stock between outlets and route approvals before transfers are generated.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => { load(); loadSuggestions(); }} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
          <Button onClick={() => { setForm({ ...form, requestingOutletId: currentOutletId }); setShowCreate(true); }}><Store className="w-4 h-4 mr-1" /> New Request</Button>
        </div>
      </div>

      {suggestionInsights.length > 0 && (
        <Card className="mb-6">
          <CardHeader><CardTitle><Sparkles className="w-4 h-4 inline mr-1 text-sales" /> AI transfer suggestions</CardTitle></CardHeader>
          <CardBody>
            {suggestionInsights.map((i) => (
              <p key={i.id} className="text-sm text-slate-600 dark:text-slate-300 mb-3">{i.body}</p>
            ))}
            {suggestions.length === 0 ? (
              <p className="text-sm text-slate-400">No cross-outlet surplus/deficit detected right now.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {suggestions.map((o, i) => (
                  <div key={`${o.productId}-${o.fromOutletId}-${o.toOutletId}-${i}`} className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-slate-700 p-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{o.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {o.fromOutletName} <ArrowLeftRight className="w-3 h-3 inline" /> {o.toOutletName} · {o.qty} units
                      </p>
                    </div>
                    <Button size="xs" variant="ghost" className="text-sales shrink-0" onClick={() => createFromSuggestion(o)} disabled={busy}>
                      Draft request
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      <div className="flex gap-2 mb-6">
        {STATUSES.map((s) => (
          <FilterChip key={s} active={statusFilter === s} onClick={() => setStatusFilter(s)}>
            {s ? s.charAt(0).toUpperCase() + s.slice(1) : "All"}
          </FilterChip>
        ))}
      </div>

      {loading ? (
        <Skeleton className="h-72 w-full" />
      ) : (
        <TableContainer>
          <TableScroll>
            <Table>
              <THead>
                <Tr>
                  <Th className="p-4">Request</Th>
                  <Th className="p-4">From</Th>
                  <Th className="p-4">To</Th>
                  <Th className="p-4">Items</Th>
                  <Th className="p-4">Status</Th>
                  <Th className="p-4">Date</Th>
                  <Th className="p-4">Actions</Th>
                </Tr>
              </THead>
              <TBody>
                {requests.map((r) => (
                  <Tr key={r.id}>
                    <Td className="p-4 font-medium">{r.requestNumber}</Td>
                    <Td className="p-4">{r.supplyingOutlet.name}</Td>
                    <Td className="p-4">{r.requestingOutlet.name}</Td>
                    <Td className="p-4">
                      <span className="text-sm">{r.items.length}</span>
                      <span className="text-xs text-slate-400 ml-1">({r.items.map((i) => i.product?.name || "—").join(", ")})</span>
                    </Td>
                    <Td className="p-4"><Badge variant={statusVariant(r.status)}>{r.status}</Badge></Td>
                    <Td className="p-4 text-slate-500 dark:text-slate-400">{new Date(r.createdAt).toLocaleDateString()}</Td>
                    <Td className="p-4 whitespace-nowrap space-x-2">
                      {r.status === "draft" && (
                        <>
                          <Button variant="ghost" size="xs" className="text-sales" onClick={() => openEdit(r)}>Edit</Button>
                          <Button variant="ghost" size="xs" className="text-sales" onClick={() => doAction(r.id, "submit")}><Send className="w-3.5 h-3.5 mr-1" /> Submit</Button>
                          <Button variant="ghost" size="xs" className="text-red-600" onClick={() => doAction(r.id, "cancel")}>Cancel</Button>
                        </>
                      )}
                      {r.status === "submitted" && (
                        <>
                          <Button variant="ghost" size="xs" className="text-green-600" onClick={() => doAction(r.id, "approve")}><CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Approve</Button>
                          <Button variant="ghost" size="xs" className="text-red-600" onClick={() => doAction(r.id, "reject")}><XCircle className="w-3.5 h-3.5 mr-1" /> Reject</Button>
                        </>
                      )}
                      {r.status === "approved" && (
                        <Button variant="ghost" size="xs" className="text-blue-600" onClick={() => doAction(r.id, "fulfill")}><Truck className="w-3.5 h-3.5 mr-1" /> Receive</Button>
                      )}
                    </Td>
                  </Tr>
                ))}
                {requests.length === 0 && (
                  <Tr><Td colSpan={7}><EmptyState icon={<Package className="w-8 h-8" />} title="No requests found" description="Create a request to move stock between outlets." /></Td></Tr>
                )}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>
      )}

      <Modal
        open={showCreate}
        onClose={() => { setShowCreate(false); setEditingId(null); }}
        title={editingId ? "Edit Outlet Request" : "New Outlet Request"}
        size="lg"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => { setShowCreate(false); setEditingId(null); }}>Cancel</Button>
            <Button variant="success" className="flex-1" onClick={handleCreate} disabled={busy}>{busy ? "Saving..." : editingId ? "Update Request" : "Create Request"}</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
            <Label>Requesting outlet (needs stock)</Label>
            <select
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              value={form.requestingOutletId}
              onChange={(e) => setForm({ ...form, requestingOutletId: e.target.value })}
            >
              <option value="">Select outlet…</option>
              {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
          <div>
            <Label>Supplying outlet (provides stock)</Label>
            <select
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              value={form.supplyingOutletId}
              onChange={(e) => setForm({ ...form, supplyingOutletId: e.target.value })}
            >
              <option value="">Select outlet…</option>
              {outlets.filter((o) => o.id !== form.requestingOutletId).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
        </div>

        <Label>Items</Label>
        <div className="space-y-2 mb-4">
          {form.items.map((item, i) => (
            <div key={i} className="flex gap-2 items-end">
              <div className="flex-1 relative">
                <Input
                  value={productSearch[i] ?? ""}
                  onChange={(e) => { setProductSearch((p) => ({ ...p, [i]: e.target.value })); setShowDropdown((d) => ({ ...d, [i]: true })); const items = [...form.items]; items[i] = { ...items[i], productId: "" }; setForm({ ...form, items }); }}
                  onFocus={() => setShowDropdown((d) => ({ ...d, [i]: true }))}
                  placeholder="Search product…" autoComplete="off"
                />
                {form.items[i].productId && !showDropdown[i] && (
                  <span className="absolute right-3 top-2.5 text-xs font-medium text-sales truncate max-w-[60%] text-right">
                    {products.find((p) => p.id === form.items[i].productId)?.name || ""}
                  </span>
                )}
                {showDropdown[i] && (
                  <div className="absolute z-10 top-full mt-1 left-0 right-0 bg-white border border-slate-200 rounded-xl shadow-lg max-h-40 overflow-y-auto dark:bg-slate-800 dark:border-slate-700">
                    {products.filter((p) => !(productSearch[i] || "") || p.name.toLowerCase().includes((productSearch[i] || "").toLowerCase())).map((p) => (
                      <button key={p.id} type="button" onClick={() => { const items = [...form.items]; items[i] = { ...items[i], productId: p.id }; setForm({ ...form, items }); setProductSearch((s) => ({ ...s, [i]: "" })); setShowDropdown((d) => ({ ...d, [i]: false })); }}
                        className="w-full text-left px-3 py-2 text-sm hover:bg-sales-light dark:hover:bg-sales/20 dark:text-slate-200">
                        <span className="flex-1 truncate">{p.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <Input type="number" placeholder="Qty" min={1} value={item.quantity || ""} onChange={(e) => { const items = [...form.items]; items[i] = { ...items[i], quantity: Number(e.target.value) }; setForm({ ...form, items }); }} className="w-20" />
              <Button type="button" variant="ghost" size="sm" className="text-red-500" onClick={() => setForm({ ...form, items: form.items.filter((_, idx) => idx !== i) })}>✕</Button>
            </div>
          ))}
          <Button type="button" variant="ghost" size="sm" className="text-sales" onClick={() => setForm({ ...form, items: [...form.items, { productId: "", quantity: 1 }] })}>+ Add Item</Button>
        </div>

        <Label>Notes</Label>
        <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional note…" />
      </Modal>
    </div>
  );
}
