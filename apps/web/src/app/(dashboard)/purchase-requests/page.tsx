"use client";

import { useEffect, useState } from "react";
import { FileText, Printer, RefreshCw, MessageCircle } from "lucide-react";

import Link from "next/link";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import ShareTextModal from "@/components/ShareTextModal";
import {
  Button, Card, CardBody, Badge, statusVariant, Input, Select, Textarea, Label,
  Modal, Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td, EmptyState, FilterChip,
} from "@/components/ui";

interface PRItem {
  id?: string; productId: string; productName: string; currentStock: number;
  reorderLevel?: number; targetStock?: number; suggestedQty: number; orderedQty?: number; lastSupplierId?: string;
}

interface PurchaseRequest {
  id: string; prNumber: string; status: string; supplierId?: string;
  deliveryAddress?: string; boatName?: string; island?: string; islandCode?: string; contactNumber?: string;
  packageLabel?: string; packageInstructions?: string; notes?: string; createdAt: string;
  supplier?: { id: string; name: string } | null;
  items: PRItem[];
}

const statusStyles: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700",
  sent_to_supplier: "bg-blue-100 text-blue-700",
  converted_to_po: "bg-green-100 text-green-700",
  cancelled: "bg-red-100 text-red-700",
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export default function PurchaseRequestsPage() {
  const {toast} = useToast();
  const [prs, setPrs] = useState<PurchaseRequest[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string; sku?: string; stock: number }[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string; boatName?: string; island?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [editing, setEditing] = useState<PurchaseRequest | null>(null);
  const [showConvert, setShowConvert] = useState<PurchaseRequest | null>(null);
  const [convertItems, setConvertItems] = useState<{ productId: string; productName: string; quantity: number; unitCost: number }[]>([]);
  const [convertNotes, setConvertNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [shareText, setShareText] = useState<string | null>(null);

  // Edit form state
  const [form, setForm] = useState({
    supplierId: "", deliveryAddress: "", boatName: "", island: "", islandCode: "", contactNumber: "",
    packageLabel: "", packageInstructions: "", notes: "", items: [] as PRItem[],
  });

  const fetchData = () => {
    Promise.all([
      api.get<PurchaseRequest[]>("/purchase-requests"),
      api.get<{ id: string; name: string; sku?: string; stock: number }[]>("/products").catch(() => []),
      api.get<{ id: string; name: string; boatName?: string; island?: string }[]>("/suppliers").catch(() => []),
    ]).then(([p, pr, s]) => { setPrs(p); setProducts(pr); setSuppliers(s); }).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchData(); }, []);

  const filtered = statusFilter ? prs.filter((p) => p.status === statusFilter) : prs;

  const openEdit = (pr: PurchaseRequest) => {
    setEditing(pr);
    setForm({
      supplierId: pr.supplierId || "",
      deliveryAddress: pr.deliveryAddress || "", boatName: pr.boatName || "", island: pr.island || "",
      islandCode: pr.islandCode || "", contactNumber: pr.contactNumber || "",
      packageLabel: pr.packageLabel || "", packageInstructions: pr.packageInstructions || "",
      notes: pr.notes || "", items: pr.items || [],
    });
  };

  const handleSave = async () => {
    if (!form.supplierId) { toast("Supplier is required", "error"); return; }
    setSaving(true);
    try {
      await api.put(`/purchase-requests/${editing!.id}`, form);
      toast("Saved!", "success");
      setEditing(null);
      fetchData();
    } catch { toast("Failed to save", "error"); }
    setSaving(false);
  };

  const handleMarkSent = async (id: string) => {
    try { await api.post(`/purchase-requests/${id}/mark-sent`, {}); toast("Marked as sent!", "success"); fetchData(); } catch { toast("Failed", "error"); }
  };

  const handleRevertDraft = async (id: string) => {
    try { await api.post(`/purchase-requests/${id}/revert-draft`, {}); toast("Reverted to draft", "success"); fetchData(); } catch { toast("Failed", "error"); }
  };

  const handleAutoGenerate = async () => {
    try { const r = await api.post<{ created: number }>("/purchase-requests/auto-generate", {}); toast(`${r.created} PR(s) generated!`, "success"); fetchData(); } catch { toast("Failed to generate", "error"); }
  };

  const openConvert = (pr: PurchaseRequest) => {
    setShowConvert(pr);
    setConvertItems(pr.items.map((i) => ({ productId: i.productId, productName: i.productName, quantity: i.orderedQty || i.suggestedQty, unitCost: 0 })));
    setConvertNotes("");
  };

  const handleConvert = async () => {
    if (!showConvert) return;
    if (convertItems.some((i) => i.unitCost <= 0)) { toast("All items need a price", "error"); return; }
    setSaving(true);
    try {
      const po = await api.post<any>(`/purchase-requests/${showConvert.id}/convert-to-po`, { items: convertItems, notes: convertNotes });
      toast("PO created!", "success");
      setShowConvert(null);
      fetchData();
    } catch { toast("Failed to convert", "error"); }
    setSaving(false);
  };

  const parseInstructions = (val: string | undefined | null): string[] => {
    if (!val) return [];
    try { return JSON.parse(val); } catch { return val.split(",").map((s) => s.trim()).filter(Boolean); }
  };

  const sharePR = (pr: PurchaseRequest) => {
    const lines: string[] = [];
    lines.push(`Purchase Request ${pr.prNumber}`);
    lines.push(`Supplier: ${pr.supplier?.name || "—"}`);
    lines.push(`Date: ${new Date(pr.createdAt).toLocaleDateString()}`);
    lines.push("");
    lines.push("Items:");
    for (const i of pr.items) {
      lines.push(`- ${i.productName} x${i.orderedQty || i.suggestedQty}`);
    }
    if (pr.deliveryAddress || pr.boatName || pr.island) {
      lines.push("");
      lines.push(`Delivery: ${[pr.deliveryAddress, pr.boatName, pr.island, pr.islandCode, pr.contactNumber].filter(Boolean).join(", ")}`);
    }
    if (pr.notes) { lines.push(""); lines.push(`Notes: ${pr.notes}`); }
    setShareText(lines.join("\n"));
  };

  const printPR = (pr: PurchaseRequest) => {
    const itemsHtml = pr.items.map((i) => `<tr><td style="padding:8px;border-bottom:1px solid #e2e8f0">${i.productName}</td><td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:center">${i.orderedQty || i.suggestedQty}</td><td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right">—</td></tr>`).join("");
    const instructions = parseInstructions(pr.packageInstructions).map((s: string) => `<span style="display:inline-block;background:#f1f5f9;padding:2px 8px;border-radius:4px;margin:2px;font-size:11px">${s}</span>`).join("");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${pr.prNumber}</title><style>
      *{margin:0;padding:0;box-sizing:border-box}
      body{font-family:system-ui,sans-serif;padding:30px;color:#0f172a}
      h1{font-size:22px;margin-bottom:4px}.meta{color:#64748b;font-size:13px;margin-bottom:20px}
      table{width:100%;border-collapse:collapse;margin:16px 0}
      th{text-align:left;padding:8px;font-size:11px;color:#64748b;text-transform:uppercase;border-bottom:2px solid #e2e8f0}
      td{padding:8px;border-bottom:1px solid #e2e8f0;font-size:13px}
      .section{margin:20px 0 8px;font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:1px;font-weight:600}
      .instructions{margin:16px 0}
      @media print{@page{margin:10mm}body{padding:0}}
    </style></head><body>
      <h1>Purchase Request</h1>
      <div class="meta">
        <p>${pr.prNumber} — ${pr.supplier?.name || "No supplier"}</p>
        <p>${new Date(pr.createdAt).toLocaleDateString()}</p>
      </div>
      ${pr.deliveryAddress || pr.boatName || pr.island ? `<p class="section">Delivery</p><p style="font-size:13px">${[pr.deliveryAddress, pr.boatName, pr.island, pr.islandCode, pr.contactNumber].filter(Boolean).join(", ")}</p>` : ""}
      <table><thead><tr><th>Item</th><th style="text-align:center">Qty</th><th style="text-align:right">Price</th></tr></thead><tbody>${itemsHtml}</tbody></table>
      ${pr.packageLabel ? `<p class="section">Package Label</p><p style="font-size:13px">${pr.packageLabel}</p>` : ""}
      ${instructions ? `<div class="section">Instructions</div><div class="instructions">${instructions}</div>` : ""}
      ${pr.notes ? `<p class="section">Notes</p><p style="font-size:13px">${pr.notes}</p>` : ""}
      <p style="margin-top:40px;text-align:center;font-size:10px;color:#94a3b8;border-top:1px solid #e2e8f0;padding-top:12px">Generated for supplier quotation</p>
      <script>window.print()<\/script>
    </body></html>`;
    const f = document.createElement("iframe"); f.style.display = "none"; document.body.appendChild(f);
    const doc = f.contentDocument || f.contentWindow!.document;
    doc.open(); doc.write(html); doc.close();
  };

  if (loading) return <p className="text-slate-500 dark:text-slate-400">Loading...</p>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Purchase Requests</h2>
          <p className="text-sm text-slate-500 mt-1 dark:text-slate-400">Auto-generate from low stock, send to suppliers, convert to purchase orders</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" onClick={handleAutoGenerate}><RefreshCw className="w-4 h-4 inline-block" /> Auto Generate</Button>
          <Button asChild variant="secondary" size="sm">
            <Link href="/purchasing">Purchase Orders</Link>
          </Button>
        </div>
      </div>

      {/* Status Tabs */}
      <div className="flex gap-2 mb-4 flex-wrap">
        {["", "draft", "sent_to_supplier", "converted_to_po", "cancelled"].map((s) => (
          <FilterChip key={s} active={statusFilter === s} onClick={() => setStatusFilter(s)}>
            {s === "converted_to_po" ? "Converted to PO" : s ? s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "All"}
          </FilterChip>
        ))}
      </div>

      {/* Edit Panel */}
      {editing && (
        <Card className="mb-6">
          <CardBody>
            <h3 className="text-lg font-bold mb-4">Edit — {editing.prNumber}</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <Label>Supplier</Label>
                <Select value={form.supplierId} onChange={(e) => {
                  const sup = suppliers.find((s) => s.id === e.target.value);
                  setForm({ ...form, supplierId: e.target.value, boatName: sup?.boatName || form.boatName, island: sup?.island || form.island });
                }}>
                  <option value="">Select supplier</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </div>
              <div><Label>Delivery Address</Label><Input value={form.deliveryAddress} onChange={(e) => setForm({ ...form, deliveryAddress: e.target.value })} /></div>
              <div><Label>Boat Name</Label><Input value={form.boatName} onChange={(e) => setForm({ ...form, boatName: e.target.value })} /></div>
              <div><Label>Island</Label><Input value={form.island} onChange={(e) => setForm({ ...form, island: e.target.value })} /></div>
              <div><Label>Island Code</Label><Input value={form.islandCode} onChange={(e) => setForm({ ...form, islandCode: e.target.value })} /></div>
              <div><Label>Contact Number</Label><Input value={form.contactNumber} onChange={(e) => setForm({ ...form, contactNumber: e.target.value })} /></div>
            </div>
            <div className="mb-4">
              <Label>Package Label</Label>
              <Input value={form.packageLabel} onChange={(e) => setForm({ ...form, packageLabel: e.target.value })} placeholder="e.g. Handle with care" />
            </div>
            <div className="mb-4">
              <Label>Package Instructions (comma-separated)</Label>
              <Input value={form.packageInstructions} onChange={(e) => setForm({ ...form, packageInstructions: e.target.value })} placeholder="e.g. FRAGILE, KEEP DRY, THIS SIDE UP" />
            </div>
            <h4 className="font-semibold mb-2">Items</h4>
            <div className="space-y-2 mb-4">
              {form.items.map((item, i) => (
                <div key={i} className="flex items-center gap-3 bg-slate-50 rounded-xl p-3 dark:bg-slate-700/40">
                  <span className="flex-1 text-sm font-medium">{item.productName}</span>
                  <span className="text-xs text-slate-400 dark:text-slate-500">Stock: {item.currentStock}{item.reorderLevel ? `/Reorder: ${item.reorderLevel}` : ""}</span>
                  <span className="text-xs text-slate-400 dark:text-slate-500">Suggested: {item.suggestedQty}</span>
                  <Input type="number" value={item.orderedQty ?? item.suggestedQty} onChange={(e) => {
                    const newItems = [...form.items]; newItems[i] = { ...newItems[i], orderedQty: Number(e.target.value) }; setForm({ ...form, items: newItems });
                  }} className="w-20 px-3 py-1.5 rounded-lg text-right" />
                  <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, items: form.items.filter((_, idx) => idx !== i) })} className="text-red-500 hover:text-red-700">✕</Button>
                </div>
              ))}
            </div>
            <div className="mb-4">
              <Label>Notes</Label>
              <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} />
            </div>
            <div className="flex gap-2">
              <Button onClick={handleSave} disabled={saving}>Save</Button>
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Table */}
      <TableContainer>
        <TableScroll>
          <Table>
            <THead>
              <Tr>
                <Th className="p-3">PR #</Th>
                <Th className="p-3">Supplier</Th>
                <Th className="p-3">Items</Th>
                <Th className="p-3">Status</Th>
                <Th className="p-3">Date</Th>
                <Th className="p-3">Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {filtered.map((pr) => (
                <Tr key={pr.id}>
                  <Td className="p-3 font-medium">{pr.prNumber}</Td>
                  <Td className="p-3 text-sm">{pr.supplier?.name || "—"}</Td>
                  <Td className="p-3 text-sm text-slate-500 dark:text-slate-400">{pr.items?.length || 0}</Td>
                  <Td className="p-3"><Badge variant={statusVariant(pr.status)}>{pr.status.replace(/_/g, " ")}</Badge></Td>
                  <Td className="p-3 text-sm text-slate-500 dark:text-slate-400">{new Date(pr.createdAt).toLocaleDateString()}</Td>
                  <Td className="p-3 space-x-2 whitespace-nowrap">
                    {pr.status === "draft" && <Button variant="ghost" size="xs" className="text-sales hover:text-sales" onClick={() => openEdit(pr)}>Edit</Button>}
                    {pr.status === "draft" && <Button variant="ghost" size="xs" className="text-blue-600 hover:text-blue-800" onClick={() => handleMarkSent(pr.id)}>Send</Button>}
                    {pr.status === "sent_to_supplier" && <Button variant="ghost" size="xs" className="text-amber-600 hover:text-amber-800" onClick={() => handleRevertDraft(pr.id)}>Revert</Button>}
                    {(pr.status === "draft" || pr.status === "sent_to_supplier") && pr.supplierId && <Button variant="ghost" size="xs" className="text-green-600 hover:text-green-800" onClick={() => openConvert(pr)}>Convert to PO</Button>}
                    <Button variant="ghost" size="xs" className="text-emerald-600 hover:text-emerald-800" onClick={() => sharePR(pr)} title="Share via WhatsApp / copy"><MessageCircle className="w-4 h-4 inline-block" /></Button>
                    <Button variant="ghost" size="xs" className="text-slate-600 hover:text-slate-800" onClick={() => printPR(pr)} title="Download/Print"><Printer className="w-4 h-4 inline-block" /></Button>
                    {pr.status === "draft" && <Button variant="ghost" size="xs" className="text-red-500 hover:text-red-700" onClick={async () => {
                      try { await api.delete(`/purchase-requests/${pr.id}`); toast("Request deleted", "success"); fetchData(); } catch { toast("Failed to delete", "error"); }
                    }} title="Delete draft">Delete</Button>}
                  </Td>
                </Tr>
              ))}
              {filtered.length === 0 && (
                <Tr><Td colSpan={6}><EmptyState icon={<FileText className="w-8 h-8" />} title="No purchase requests" description='Click "Auto Generate" to create from low-stock products.' /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <ShareTextModal
        open={shareText !== null}
        title="Share Purchase Request"
        text={shareText || ""}
        onClose={() => setShareText(null)}
      />

      {/* Convert to PO Modal */}
      {showConvert && (
        <Modal
          open
          onClose={() => setShowConvert(null)}
          title={`Convert to PO — ${showConvert.prNumber}`}
          description={`Enter the quoted prices received from ${showConvert.supplier?.name}.`}
          size="md"
          className="max-w-lg"
          footer={
            <>
              <Button variant="secondary" className="flex-1" onClick={() => setShowConvert(null)}>Cancel</Button>
              <Button variant="success" className="flex-1" onClick={handleConvert} disabled={saving || convertItems.some((i) => i.unitCost <= 0)}>{saving ? "Converting..." : "Create Purchase Order"}</Button>
            </>
          }
        >
          <div className="space-y-3 mb-4">
            {convertItems.map((item, i) => (
              <div key={i} className="flex items-center gap-3 bg-slate-50 rounded-xl p-3 dark:bg-slate-700/40">
                <span className="flex-1 text-sm font-medium">{item.productName}</span>
                <span className="text-xs text-slate-400 dark:text-slate-500">Qty: {item.quantity}</span>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs text-slate-400 dark:text-slate-500">MVR</span>
                  <Input type="number" step="0.01" value={item.unitCost || ""} onChange={(e) => {
                    const next = [...convertItems]; next[i] = { ...next[i], unitCost: Number(e.target.value) }; setConvertItems(next);
                  }} className="w-28 pl-10 pr-3 text-right focus:ring-green-600" placeholder="0.00" />
                </div>
              </div>
            ))}
          </div>
          <div className="mb-4">
            <Label>PO Notes (optional)</Label>
            <Input value={convertNotes} onChange={(e) => setConvertNotes(e.target.value)} className="focus:ring-green-600" />
          </div>
        </Modal>
      )}
    </div>
  );
}
