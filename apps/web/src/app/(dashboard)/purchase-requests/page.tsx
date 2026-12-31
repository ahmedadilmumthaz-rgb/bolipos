"use client";

import { useEffect, useState } from "react";
import { FileText, Printer, RefreshCw, MessageCircle, Plus, Upload, Scale } from "lucide-react";
import Link from "next/link";
import { api, assetUrl, uploadFile } from "@/lib/api";
import { useToast } from "@/components/Toast";
import ShareTextModal from "@/components/ShareTextModal";
import {
  Button, Card, CardBody, Badge, statusVariant, Input, Select, Textarea, Label,
  Modal, Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td, EmptyState, FilterChip,
} from "@/components/ui";

interface PRItem {
  id?: string; productId?: string | null; productName: string; currentStock?: number;
  reorderLevel?: number; targetStock?: number; suggestedQty?: number; orderedQty?: number; lastSupplierId?: string;
  unitName?: string; purchaseUnit?: string; conversionFactor?: number; notes?: string;
}
interface PurchaseRequest {
  id: string; prNumber: string; status: string; supplierId?: string; supplierIds?: string;
  deliveryAddress?: string; boatName?: string; island?: string; islandCode?: string; contactNumber?: string;
  packageLabel?: string; packageInstructions?: string; attachments?: string; notes?: string; createdAt: string;
  supplier?: { id: string; name: string } | null;
  items: PRItem[];
  rfqs?: { id: string; rfqNumber: string; status: string }[];
}
interface ProductOption { id: string; name: string; sku?: string; barcode?: string; unit?: { id?: string; name?: string } | null }

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export default function PurchaseRequestsPage() {
  const { toast } = useToast();
  const [prs, setPrs] = useState<PurchaseRequest[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string; boatName?: string; island?: string; islandCode?: string; contactNumber?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [editing, setEditing] = useState<PurchaseRequest | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [showConvert, setShowConvert] = useState<PurchaseRequest | null>(null);
  const [convertItems, setConvertItems] = useState<{ productId?: string; productName: string; quantity: number; unitCost: number; purchaseUnit?: string; conversionFactor?: number }[]>([]);
  const [convertNotes, setConvertNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [shareText, setShareText] = useState<string | null>(null);
  const [rfqPr, setRfqPr] = useState<PurchaseRequest | null>(null);
  const [rfqForm, setRfqForm] = useState<{ title: string; dueDate: string; notes: string; supplierIds: string[] }>({ title: "", dueDate: "", notes: "", supplierIds: [] });
  const [rfqSaving, setRfqSaving] = useState(false);
  const [openProductDropdown, setOpenProductDropdown] = useState<Record<number, boolean>>({});

  const emptyForm = () => ({
    supplierId: "", supplierIds: [] as string[], deliveryAddress: "", boatName: "", island: "", islandCode: "", contactNumber: "",
    packageLabel: "", packageInstructions: "", notes: "", attachments: [] as { filename: string; fileUrl: string }[],
    items: [] as PRItem[],
  });
  const [form, setForm] = useState(emptyForm());

  const fetchData = () => {
    setLoading(true);
    Promise.all([
      api.get<PurchaseRequest[]>("/purchase-requests"),
      api.get<ProductOption[]>("/products/pos").catch(() => []),
      api.get<any[]>("/suppliers").catch(() => []),
    ]).then(([p, pr, s]) => { setPrs(Array.isArray(p) ? p : []); setProducts(Array.isArray(pr) ? pr : []); setSuppliers(Array.isArray(s) ? s : []); })
      .catch(() => {}).finally(() => setLoading(false));
  };
  useEffect(() => { fetchData(); }, []);

  const parseInstructions = (val: string | undefined | null): string[] => {
    if (!val) return [];
    try { const j = JSON.parse(val); return Array.isArray(j) ? j : []; } catch { return val.split(",").map((s) => s.trim()).filter(Boolean); }
  };
  const parseAttachments = (val: string | undefined | null): { filename: string; fileUrl: string }[] => {
    if (!val) return [];
    try { const j = JSON.parse(val); return Array.isArray(j) ? j : []; } catch { return []; }
  };

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm());
    setShowEditor(true);
  };
  const openEdit = (pr: PurchaseRequest) => {
    setEditing(pr);
    let ids: string[] = [];
    try { const parsed = JSON.parse(pr.supplierIds || "[]"); if (Array.isArray(parsed)) ids = parsed; } catch { /* ignore */ }
    if (ids.length === 0 && pr.supplierId) ids = [pr.supplierId];
    setForm({
      supplierId: pr.supplierId || "", supplierIds: ids,
      deliveryAddress: pr.deliveryAddress || "", boatName: pr.boatName || "", island: pr.island || "",
      islandCode: pr.islandCode || "", contactNumber: pr.contactNumber || "",
      packageLabel: pr.packageLabel || "", packageInstructions: parseInstructions(pr.packageInstructions).join(", "),
      notes: pr.notes || "", attachments: parseAttachments(pr.attachments),
      items: (pr.items || []).map((i) => ({ ...i, orderedQty: i.orderedQty ?? i.suggestedQty ?? 1 })),
    });
    setShowEditor(true);
  };

  const updateItem = (idx: number, patch: Partial<PRItem>) => setForm((f) => ({ ...f, items: f.items.map((it, i) => i === idx ? { ...it, ...patch } : it) }));
  const addItem = () => setForm((f) => ({ ...f, items: [...f.items, { productName: "", orderedQty: 1, purchaseUnit: "", unitName: "", conversionFactor: 1, notes: "" }] }));
  const selectProduct = (idx: number, p: ProductOption) => {
    updateItem(idx, { productId: p.id, productName: p.name, purchaseUnit: p.unit?.name, unitName: p.unit?.name, conversionFactor: 1 });
    setOpenProductDropdown((prev) => ({ ...prev, [idx]: false }));
  };

  const handleSave = async () => {
    if (!form.supplierId) { toast("Primary supplier is required", "error"); return; }
    if (form.items.length === 0) { toast("Add at least one item", "error"); return; }
    if (form.items.some((i) => !i.productId && !i.productName?.trim())) { toast("Every item needs a product or a free-text name", "error"); return; }
    setSaving(true);
    try {
      const payload = {
        supplierId: form.supplierId,
        supplierIds: form.supplierIds.length ? form.supplierIds : [form.supplierId],
        deliveryAddress: form.deliveryAddress || undefined,
        boatName: form.boatName || undefined,
        island: form.island || undefined,
        islandCode: form.islandCode || undefined,
        contactNumber: form.contactNumber || undefined,
        packageLabel: form.packageLabel || undefined,
        packageInstructions: form.packageInstructions || undefined,
        notes: form.notes || undefined,
        attachments: form.attachments,
        items: form.items.map((i) => ({
          ...(i.productId ? { productId: i.productId } : {}),
          productName: i.productName.trim(),
          orderedQty: Number(i.orderedQty) || 1,
          suggestedQty: Number(i.orderedQty) || 1,
          purchaseUnit: i.purchaseUnit || undefined,
          unitName: i.unitName || i.purchaseUnit || undefined,
          conversionFactor: Number(i.conversionFactor) || 1,
          notes: i.notes || undefined,
        })),
      };
      if (editing) await api.put(`/purchase-requests/${editing.id}`, payload);
      else await api.post("/purchase-requests", payload);
      toast(editing ? "Purchase request updated" : "Purchase request created", "success");
      setEditing(null);
      setShowEditor(false);
      fetchData();
    } catch (err: any) { toast(err?.message || "Failed to save", "error"); }
    setSaving(false);
  };

  const uploadAttachment = async (file: File) => {
    try {
      const res = await uploadFile<{ url: string; originalName: string }>("/purchasing/upload?type=purchasing", file);
      setForm((f) => ({ ...f, attachments: [...f.attachments, { filename: res.originalName, fileUrl: res.url }] }));
      toast("Attachment uploaded", "success");
    } catch (err: any) { toast(err?.message || "Upload failed", "error"); }
  };

  const handleMarkSent = async (id: string) => {
    try { await api.post(`/purchase-requests/${id}/mark-sent`, {}); toast("Marked as sent", "success"); fetchData(); } catch { toast("Failed", "error"); }
  };
  const handleRevertDraft = async (id: string) => {
    try { await api.post(`/purchase-requests/${id}/revert-draft`, {}); toast("Reverted to draft", "success"); fetchData(); } catch { toast("Failed", "error"); }
  };
  const handleAutoGenerate = async () => {
    try { const r = await api.post<{ created: number }>("/purchase-requests/auto-generate", {}); toast(`${r.created} PR(s) generated`, "success"); fetchData(); } catch { toast("Failed to generate", "error"); }
  };

  const openRfq = (pr: PurchaseRequest) => {
    let ids: string[] = [];
    try { const parsed = JSON.parse(pr.supplierIds || "[]"); if (Array.isArray(parsed)) ids = parsed; } catch { /* ignore */ }
    if (ids.length === 0 && pr.supplierId) ids = [pr.supplierId];
    setRfqPr(pr);
    setRfqForm({ title: `RFQ — ${pr.prNumber}`, dueDate: "", notes: pr.notes || "", supplierIds: ids });
  };
  const submitRfq = async () => {
    if (!rfqPr) return;
    if (rfqForm.supplierIds.length === 0) { toast("Select at least one supplier", "error"); return; }
    setRfqSaving(true);
    try {
      const rfq = await api.post<any>(`/rfqs/from-pr/${rfqPr.id}`, { title: rfqForm.title, dueDate: rfqForm.dueDate || undefined, notes: rfqForm.notes || undefined, supplierIds: rfqForm.supplierIds });
      toast(`RFQ ${rfq.rfqNumber} created — send it from RFQs & Quotes`, "success");
      setRfqPr(null);
      fetchData();
    } catch (err: any) { toast(err?.message || "Failed to create RFQ", "error"); }
    setRfqSaving(false);
  };

  const openConvert = (pr: PurchaseRequest) => {
    setShowConvert(pr);
    setConvertItems((pr.items || []).map((i) => ({
      productId: i.productId || undefined, productName: i.productName,
      quantity: i.orderedQty ?? i.suggestedQty ?? 1, unitCost: 0,
      purchaseUnit: i.purchaseUnit || i.unitName || undefined, conversionFactor: i.conversionFactor || 1,
    })));
    setConvertNotes("");
  };
  const handleConvert = async () => {
    if (!showConvert) return;
    if (convertItems.some((i) => i.unitCost <= 0)) { toast("All items need a price", "error"); return; }
    setSaving(true);
    try {
      const po = await api.post<any>(`/purchase-requests/${showConvert.id}/convert-to-po`, { items: convertItems, notes: convertNotes || undefined });
      toast(`PO ${po.poNumber} created`, "success");
      setShowConvert(null);
      fetchData();
    } catch (err: any) { toast(err?.message || "Failed to convert", "error"); }
    setSaving(false);
  };

  const sharePR = (pr: PurchaseRequest) => {
    const lines: string[] = [];
    lines.push(`Purchase Request ${pr.prNumber}`);
    lines.push(`Supplier: ${pr.supplier?.name || "—"}`);
    lines.push(`Date: ${new Date(pr.createdAt).toLocaleDateString()}`);
    lines.push("", "Items:");
    for (const i of pr.items) lines.push(`- ${i.productName} x${i.orderedQty || i.suggestedQty || 1}${i.purchaseUnit ? ` ${i.purchaseUnit}` : ""}`);
    if (pr.deliveryAddress || pr.boatName || pr.island) lines.push("", `Delivery: ${[pr.deliveryAddress, pr.boatName, pr.island, pr.islandCode, pr.contactNumber].filter(Boolean).join(", ")}`);
    if (pr.notes) lines.push("", `Notes: ${pr.notes}`);
    setShareText(lines.join("\n"));
  };

  const printPR = (pr: PurchaseRequest) => {
    const itemsHtml = pr.items.map((i) => `<tr><td style="padding:8px;border-bottom:1px solid #e2e8f0">${i.productName}</td><td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:center">${i.orderedQty || i.suggestedQty || 1} ${i.purchaseUnit || ""}</td><td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right">—</td></tr>`).join("");
    const instructions = parseInstructions(pr.packageInstructions).join(", ");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${pr.prNumber}</title><style>body{font-family:system-ui,sans-serif;padding:30px;color:#0f172a}h1{font-size:22px;margin-bottom:4px}.meta{color:#64748b;font-size:13px;margin-bottom:20px}table{width:100%;border-collapse:collapse;margin:16px 0}th{text-align:left;padding:8px;font-size:11px;color:#64748b;text-transform:uppercase;border-bottom:2px solid #e2e8f0}td{padding:8px;border-bottom:1px solid #e2e8f0;font-size:13px}@media print{body{padding:0}}</style></head><body><h1>Purchase Request</h1><div class="meta"><p>${pr.prNumber} — ${pr.supplier?.name || "No supplier"}</p><p>${new Date(pr.createdAt).toLocaleDateString()}</p></div>${pr.deliveryAddress || pr.boatName || pr.island ? `<p><b>Delivery:</b> ${[pr.deliveryAddress, pr.boatName, pr.island, pr.islandCode, pr.contactNumber].filter(Boolean).join(", ")}</p>` : ""}<table><thead><tr><th>Item</th><th style="text-align:center">Qty</th><th style="text-align:right">Price</th></tr></thead><tbody>${itemsHtml}</tbody></table>${instructions ? `<p><b>Instructions:</b> ${instructions}</p>` : ""}${pr.notes ? `<p><b>Notes:</b> ${pr.notes}</p>` : ""}<script>window.print()<\/script></body></html>`;
    const f = document.createElement("iframe"); f.style.display = "none"; document.body.appendChild(f);
    const doc = f.contentDocument || f.contentWindow!.document;
    doc.open(); doc.write(html); doc.close();
    setTimeout(() => { f.remove(); }, 1500);
  };

  if (loading) return <p className="text-slate-500 dark:text-slate-400">Loading...</p>;
  const filtered = statusFilter ? prs.filter((p) => p.status === statusFilter) : prs;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Purchase Requests</h2>
          <p className="text-sm text-slate-500 mt-1 dark:text-slate-400">Create internal requests with existing or free-text items, then generate RFQs for suppliers.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={handleAutoGenerate}><RefreshCw className="w-4 h-4" /> Auto Generate</Button>
          <Button size="sm" variant="secondary" asChild><Link href="/rfqs"><Scale className="w-4 h-4" /> RFQs &amp; Quotes</Link></Button>
          <Button size="sm" onClick={openNew}><Plus className="w-4 h-4" /> New Purchase Request</Button>
        </div>
      </div>

      <div className="flex gap-2 mb-4 flex-wrap">
        {["", "draft", "sent_to_supplier", "converted_to_po", "cancelled"].map((s) => (
          <FilterChip key={s} active={statusFilter === s} onClick={() => setStatusFilter(s)}>
            {s === "converted_to_po" ? "Converted to PO" : s ? s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "All"}
          </FilterChip>
        ))}
      </div>

      {showEditor && (
        <Card className="mb-6">
          <CardBody>
            <h3 className="text-lg font-bold mb-4">{editing ? `Edit — ${editing.prNumber}` : "New Purchase Request"}</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
              <div>
                <Label>Primary supplier *</Label>
                <Select value={form.supplierId} onChange={(e) => {
                  const sup = suppliers.find((s) => s.id === e.target.value);
                  setForm((f) => ({
                    ...f,
                    supplierId: e.target.value,
                    supplierIds: f.supplierIds.includes(e.target.value) || f.supplierIds.length === 0 ? [...new Set([...f.supplierIds, e.target.value])] : f.supplierIds,
                    boatName: sup?.boatName || f.boatName,
                    island: sup?.island || f.island,
                    islandCode: sup?.islandCode || f.islandCode,
                    contactNumber: sup?.contactNumber || f.contactNumber,
                  }));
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
              <div><Label>Package Label</Label><Input value={form.packageLabel} onChange={(e) => setForm({ ...form, packageLabel: e.target.value })} placeholder="e.g. Handle with care" /></div>
              <div className="md:col-span-2"><Label>Package Instructions (comma-separated)</Label><Input value={form.packageInstructions} onChange={(e) => setForm({ ...form, packageInstructions: e.target.value })} placeholder="FRAGILE, KEEP DRY, THIS SIDE UP" /></div>
            </div>
            <div className="mb-4">
              <Label>Additional preferred suppliers for quotation</Label>
              <div className="flex flex-wrap gap-2 mt-1.5">
                {suppliers.map((s) => (
                  <label key={s.id} className="inline-flex items-center gap-1.5 text-sm px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input type="checkbox" checked={form.supplierIds.includes(s.id)} onChange={(e) => setForm((f) => ({ ...f, supplierIds: e.target.checked ? [...new Set([...f.supplierIds, s.id])] : f.supplierIds.filter((x) => x !== s.id) }))} className="w-3.5 h-3.5 accent-sales" />
                    {s.name}
                  </label>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between mb-2">
              <h4 className="font-semibold">Items</h4>
              <Button type="button" size="sm" variant="secondary" onClick={addItem}>+ Add item</Button>
            </div>
            <div className="space-y-2 mb-4">
              {form.items.map((item, i) => (
                <div key={i} className="grid grid-cols-12 gap-2 items-end bg-slate-50 dark:bg-slate-700/40 rounded-xl p-2.5">
                  <div className="col-span-4 relative">
                    <Label className="text-xs">Product or free-text item *</Label>
                    <Input value={item.productId ? item.productName : (item.productName || "")} placeholder="Search product or type new item name"
                      onChange={(e) => { updateItem(i, { productId: undefined, productName: e.target.value }); setOpenProductDropdown((prev) => ({ ...prev, [i]: true })); }}
                      onFocus={() => setOpenProductDropdown((prev) => ({ ...prev, [i]: true }))} />
                    {openProductDropdown[i] && (
                      <div className="absolute z-20 top-full mt-1 left-0 right-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-40 overflow-y-auto">
                        {products.filter((p) => !item.productName || p.name.toLowerCase().includes(item.productName.toLowerCase()) || (p.sku || "").toLowerCase().includes(item.productName.toLowerCase())).slice(0, 20).map((p) => (
                          <button key={p.id} type="button" className="w-full text-left px-3 py-2 text-sm hover:bg-sales-light dark:hover:bg-sales/20 flex justify-between" onClick={() => selectProduct(i, p)}>
                            <span className="truncate">{p.name}</span><span className="text-xs text-slate-400">{p.sku || p.barcode || ""}</span>
                          </button>
                        ))}
                        {item.productName && <p className="px-3 py-1.5 text-xs text-slate-400">Free-text item — saved without linking a product.</p>}
                      </div>
                    )}
                  </div>
                  <div className="col-span-2"><Label className="text-xs">Qty *</Label><Input type="number" step="0.0001" value={item.orderedQty ?? item.suggestedQty ?? 1} onChange={(e) => updateItem(i, { orderedQty: Number(e.target.value) })} /></div>
                  <div className="col-span-2"><Label className="text-xs">Purchase unit</Label><Input value={item.purchaseUnit || ""} onChange={(e) => updateItem(i, { purchaseUnit: e.target.value, unitName: e.target.value })} placeholder="carton, kg..." /></div>
                  <div className="col-span-2"><Label className="text-xs">Base units / unit</Label><Input type="number" step="0.0001" value={item.conversionFactor || 1} onChange={(e) => updateItem(i, { conversionFactor: Number(e.target.value) || 1 })} /></div>
                  <div className="col-span-1"><Label className="text-xs">Notes</Label><Input value={item.notes || ""} onChange={(e) => updateItem(i, { notes: e.target.value })} /></div>
                  <div className="col-span-1 text-right"><button type="button" className="text-red-500 pb-2.5" onClick={() => setForm((f) => ({ ...f, items: f.items.filter((_, idx) => idx !== i) }))}>✕</button></div>
                </div>
              ))}
              {form.items.length === 0 && <p className="text-sm text-slate-400">No items yet. Click “Add item”.</p>}
            </div>

            <div className="mb-4">
              <Label>Attachments</Label>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer text-sm">
                  <Upload className="w-4 h-4" /> Upload file
                  <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadAttachment(f); }} />
                </label>
                {form.attachments.map((a, i) => (
                  <span key={i} className="inline-flex items-center gap-2 text-xs bg-slate-100 dark:bg-slate-700 rounded-lg px-2 py-1">
                    <a href={assetUrl(a.fileUrl)} target="_blank" rel="noreferrer" className="text-sales underline">{a.filename}</a>
                    <button type="button" onClick={() => setForm((f) => ({ ...f, attachments: f.attachments.filter((_, ix) => ix !== i) }))}>✕</button>
                  </span>
                ))}
              </div>
            </div>
            <div className="mb-4"><Label>Notes</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} /></div>
            <div className="flex gap-2">
              <Button onClick={handleSave} loading={saving} disabled={saving}>Save</Button>
              <Button variant="secondary" onClick={() => { setShowEditor(false); setEditing(null); }}>Cancel</Button>
            </div>
          </CardBody>
        </Card>
      )}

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
                  <Td className="p-3 text-sm">{pr.supplier?.name || "—"}{pr.rfqs?.length ? <p className="text-[11px] text-sales">RFQ: {pr.rfqs.map((r) => r.rfqNumber).join(", ")}</p> : null}</Td>
                  <Td className="p-3 text-sm text-slate-500">{pr.items?.length || 0}<p className="text-[11px] text-slate-400 truncate max-w-[220px]">{(pr.items || []).map((i) => i.productName).join(", ")}</p></Td>
                  <Td className="p-3"><Badge variant={statusVariant(pr.status)}>{pr.status.replace(/_/g, " ")}</Badge></Td>
                  <Td className="p-3 text-sm text-slate-500">{new Date(pr.createdAt).toLocaleDateString()}</Td>
                  <Td className="p-3 space-x-1.5 whitespace-nowrap">
                    {pr.status === "draft" && <Button variant="ghost" size="xs" className="text-sales" onClick={() => openEdit(pr)}>Edit</Button>}
                    {pr.status === "draft" && <Button variant="ghost" size="xs" className="text-blue-600" onClick={() => handleMarkSent(pr.id)}>Send</Button>}
                    {pr.status === "sent_to_supplier" && <Button variant="ghost" size="xs" className="text-amber-600" onClick={() => handleRevertDraft(pr.id)}>Revert</Button>}
                    {(pr.status === "draft" || pr.status === "sent_to_supplier") && pr.supplierId && (
                      <Button variant="ghost" size="xs" className="text-purple-600" onClick={() => openRfq(pr)}><Scale className="w-3.5 h-3.5 inline" /> Create RFQ</Button>
                    )}
                    {(pr.status === "draft" || pr.status === "sent_to_supplier") && pr.supplierId && <Button variant="ghost" size="xs" className="text-green-600" onClick={() => openConvert(pr)}>Convert to PO</Button>}
                    <Button variant="ghost" size="xs" className="text-emerald-600" onClick={() => sharePR(pr)}><MessageCircle className="w-4 h-4" /></Button>
                    <Button variant="ghost" size="xs" className="text-slate-600" onClick={() => printPR(pr)}><Printer className="w-4 h-4" /></Button>
                    {pr.status === "draft" && <Button variant="ghost" size="xs" className="text-red-500" onClick={async () => {
                      if (!confirm("Delete this draft purchase request?")) return;
                      try { await api.delete(`/purchase-requests/${pr.id}`); toast("Request deleted", "success"); fetchData(); } catch (err: any) { toast(err?.message || "Failed to delete", "error"); }
                    }}>Delete</Button>}
                  </Td>
                </Tr>
              ))}
              {filtered.length === 0 && <Tr><Td colSpan={6}><EmptyState icon={<FileText className="w-8 h-8" />} title="No purchase requests" description='Click "New Purchase Request" or "Auto Generate" from low-stock products.' /></Td></Tr>}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <ShareTextModal open={shareText !== null} title="Share Purchase Request" text={shareText || ""} onClose={() => setShareText(null)} />

      {/* Create RFQ from PR */}
      <Modal open={!!rfqPr} onClose={() => setRfqPr(null)} title={rfqPr ? `Create RFQ from ${rfqPr.prNumber}` : ""} size="md" footer={
        <div className="flex gap-2 w-full">
          <Button className="flex-1" onClick={submitRfq} loading={rfqSaving} disabled={rfqSaving || rfqForm.supplierIds.length === 0}>Create RFQ</Button>
          <Button variant="secondary" onClick={() => setRfqPr(null)}>Cancel</Button>
        </div>
      }>
        {rfqPr && (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">Preserves item descriptions, quantities, units and delivery details. You can send and manage the RFQ in RFQs &amp; Quotes.</p>
            <div><Label>Title</Label><Input value={rfqForm.title} onChange={(e) => setRfqForm((f) => ({ ...f, title: e.target.value }))} /></div>
            <div><Label>Due date</Label><Input type="date" value={rfqForm.dueDate} onChange={(e) => setRfqForm((f) => ({ ...f, dueDate: e.target.value }))} /></div>
            <div>
              <Label>Suppliers *</Label>
              <div className="grid sm:grid-cols-2 gap-2 mt-1 max-h-40 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                {suppliers.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={rfqForm.supplierIds.includes(s.id)} onChange={(e) => setRfqForm((f) => ({ ...f, supplierIds: e.target.checked ? [...new Set([...f.supplierIds, s.id])] : f.supplierIds.filter((x) => x !== s.id) }))} className="accent-sales" />
                    {s.name}
                  </label>
                ))}
              </div>
            </div>
            <div><Label>Notes</Label><Textarea value={rfqForm.notes} onChange={(e) => setRfqForm((f) => ({ ...f, notes: e.target.value }))} rows={2} /></div>
          </div>
        )}
      </Modal>

      {/* Convert to PO */}
      <Modal open={!!showConvert} onClose={() => setShowConvert(null)} title={showConvert ? `Convert to PO — ${showConvert.prNumber}` : ""} size="md" footer={
        <div className="flex gap-2 w-full">
          <Button variant="secondary" className="flex-1" onClick={() => setShowConvert(null)}>Cancel</Button>
          <Button variant="success" className="flex-1" onClick={handleConvert} disabled={saving || convertItems.some((i) => i.unitCost <= 0)}>{saving ? "Converting..." : "Create Purchase Order"}</Button>
        </div>
      }>
        {showConvert && (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">Use this direct route when the supplier quoted outside RFQs. For integrated quotation comparison, use Create RFQ instead.</p>
            {convertItems.map((item, i) => (
              <div key={i} className="flex items-center gap-3 bg-slate-50 dark:bg-slate-700/40 rounded-xl p-3">
                <span className="flex-1 text-sm font-medium">{item.productName}</span>
                <span className="text-xs text-slate-400">Qty: {item.quantity}{item.purchaseUnit ? ` ${item.purchaseUnit}` : ""}</span>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs text-slate-400">MVR</span>
                  <Input type="number" step="0.01" value={item.unitCost || ""} onChange={(e) => setConvertItems((prev) => prev.map((x, ix) => ix === i ? { ...x, unitCost: Number(e.target.value) } : x))} className="w-28 pl-10 pr-3 text-right" placeholder="0.00" />
                </div>
              </div>
            ))}
            <div><Label>PO Notes</Label><Input value={convertNotes} onChange={(e) => setConvertNotes(e.target.value)} /></div>
          </div>
        )}
      </Modal>
    </div>
  );
}
