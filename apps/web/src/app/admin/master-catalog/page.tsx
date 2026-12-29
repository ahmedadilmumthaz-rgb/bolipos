"use client";

import { useEffect, useState } from "react";
import { Camera } from "lucide-react";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import Pagination from "@/components/Pagination";
import BarcodeScannerModal from "@/components/BarcodeScannerModal";
import { Button, Card, CardBody, CardTitle, Label, Input, Textarea, Select, Modal, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td, EmptyState } from "@/components/ui";

const PAGE_SIZE = 20;
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

const PRODUCT_TYPES = [
  { key: "standard", label: "Standard" },
  { key: "variant", label: "Variant" },
  { key: "serialized", label: "Serialized" },
  { key: "kit", label: "Kit/Assembly" },
  { key: "service", label: "Service" },
  { key: "raw_material", label: "Raw Material" },
  { key: "digital", label: "Digital/Voucher" },
];

const COLOR_OPTIONS = ["#6366f1", "#22c55e", "#f97316", "#ef4444", "#8b5cf6", "#ec4899", "#06b6d4", "#eab308", "#14b8a6", "#f59e0b"];

const STANDARD_UNITS = ["pcs", "g", "kg", "ml", "l", "oz", "lb", "cup", "tbsp", "tsp", "box", "pack", "bottle", "can", "glass", "plate", "dozen", "carton", "bag"];
const TAX_RATE_PRESETS = [0, 5, 8, 10, 12, 15];

interface MasterForm {
  barcode: string; name: string; brand: string; category: string; description: string; imageUrl: string;
  sku: string; type: string; unit: string;
  taxRate: string; sellingPrice: string; costPrice: string;
  trackStock: boolean; isTaxable: boolean;
  reorderLevel: string; targetStock: string; minimumOrderQty: string; orderMultiple: string;
  tags: string; fallbackColor: string;
}

const EMPTY_FORM: MasterForm = {
  barcode: "", name: "", brand: "", category: "", description: "", imageUrl: "",
  sku: "", type: "standard", unit: "",
  taxRate: "", sellingPrice: "", costPrice: "",
  trackStock: false, isTaxable: true,
  reorderLevel: "", targetStock: "", minimumOrderQty: "", orderMultiple: "",
  tags: "", fallbackColor: "",
};

const EMPTY_BULK = {
  brand: "", category: "", unit: "", type: "", taxRate: "",
  priceMode: "keep" as "keep" | "set" | "increase_pct" | "decrease_pct", priceValue: "",
  costMode: "keep" as "keep" | "set" | "increase_pct" | "decrease_pct", costValue: "",
  taxable: "keep" as "keep" | "true" | "false",
  trackStock: "keep" as "keep" | "true" | "false",
  tags: "", fallbackColor: "",
};

const numOrNull = (v: string) => (v === "" || v == null ? null : Number(v));

interface DuplicateRow {
  row: number; barcode: string; name: string; existingName: string; reason: "exists" | "file"; duplicateOfRow?: number;
}

export default function AdminMasterCatalogPage() {
  const {toast} = useToast();
  const [products, setProducts] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<MasterForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [scannerFor, setScannerFor] = useState<null | "search" | "form">(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [showBulkEdit, setShowBulkEdit] = useState(false);
  const [bulkForm, setBulkForm] = useState(EMPTY_BULK);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const [importLoading, setImportLoading] = useState(false);
  const [importPreview, setImportPreview] = useState<{ duplicates: DuplicateRow[]; total: number; valid: number; errors: { row: number; message: string }[] } | null>(null);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importApplying, setImportApplying] = useState<"merge" | "skip" | null>(null);
  const [importResult, setImportResult] = useState<{ created: number; updated?: number; skipped?: number; errors: { row: number; message: string }[]; total: number } | null>(null);

  const fetchProducts = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    params.set("skip", String((page - 1) * PAGE_SIZE));
    params.set("take", String(PAGE_SIZE));
    api.get<any>(`/platform/master-products?${params}`).then((r) => { setProducts(r.data); setTotal(r.total); }).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchProducts(); }, [search, page]);
  useEffect(() => { setPage(1); setSelectedIds(new Set()); }, [search]);
  const totalPages = Math.ceil(total / PAGE_SIZE);
  const safePage = totalPages > 0 ? Math.min(page, totalPages) : 1;
  const pageAllSelected = products.length > 0 && products.every((p) => selectedIds.has(p.id));

  const openNew = () => { setEditing(null); setForm(EMPTY_FORM); setShowForm(true); };
  const openEdit = (p: any) => {
    setEditing(p);
    setForm({
      barcode: p.barcode || "", name: p.name || "", brand: p.brand || "", category: p.category || "",
      description: p.description || "", imageUrl: p.imageUrl || "", sku: p.sku || "",
      type: p.type || "standard", unit: p.unit || "",
      taxRate: p.taxRate != null ? String(p.taxRate) : "",
      sellingPrice: p.sellingPrice != null ? String(p.sellingPrice) : "",
      costPrice: p.costPrice != null ? String(p.costPrice) : "",
      trackStock: !!p.trackStock, isTaxable: p.isTaxable !== false,
      reorderLevel: p.reorderLevel != null ? String(p.reorderLevel) : "",
      targetStock: p.targetStock != null ? String(p.targetStock) : "",
      minimumOrderQty: p.minimumOrderQty != null ? String(p.minimumOrderQty) : "",
      orderMultiple: p.orderMultiple != null ? String(p.orderMultiple) : "",
      tags: p.tags || "", fallbackColor: p.fallbackColor || "",
    });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.barcode.trim() || !form.name.trim()) { toast("Barcode and name required", "error"); return; }
    setSaving(true);
    try {
      const payload = {
        barcode: form.barcode.trim(),
        name: form.name.trim(),
        brand: form.brand.trim() || null,
        category: form.category.trim() || null,
        description: form.description.trim() || null,
        imageUrl: form.imageUrl.trim() || null,
        sku: form.sku.trim() || null,
        type: form.type || "standard",
        unit: form.unit.trim() || null,
        taxRate: numOrNull(form.taxRate),
        sellingPrice: numOrNull(form.sellingPrice),
        costPrice: numOrNull(form.costPrice),
        trackStock: form.trackStock,
        isTaxable: form.isTaxable,
        reorderLevel: numOrNull(form.reorderLevel),
        targetStock: numOrNull(form.targetStock),
        minimumOrderQty: numOrNull(form.minimumOrderQty),
        orderMultiple: numOrNull(form.orderMultiple),
        tags: form.tags.trim() || null,
        fallbackColor: form.fallbackColor || null,
      };
      if (editing) { await api.put(`/platform/master-products/${editing.id}`, payload); toast("Updated!", "success"); }
      else { await api.post("/platform/master-products", payload); toast("Created! Tenants can now find it in the Global Catalog.", "success"); }
      setShowForm(false); fetchProducts();
    } catch (err: any) { toast(err?.message || "Failed to save", "error"); }
    setSaving(false);
  };

  const handleDelete = async (p: any) => {
    if (!confirm(`Delete "${p.name}"?`)) return;
    try { await api.delete(`/platform/master-products/${p.id}`); setSelectedIds((prev) => { const n = new Set(prev); n.delete(p.id); return n; }); toast("Deleted!", "success"); fetchProducts(); } catch (err: any) { toast(err?.message || "Failed", "error"); }
  };

  // ── Bulk operations ─────────────────────────────────────

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  };

  const selectAllMatching = async () => {
    try {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      const ids = await api.get<string[]>(`/platform/master-products/ids?${params}`);
      setSelectedIds(new Set(ids));
    } catch { toast("Failed to select all products", "error"); }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Permanently delete ${selectedIds.size} global product(s)? Tenants will no longer be able to look them up by barcode.`)) return;
    setBulkDeleting(true);
    try {
      const res = await api.post<{ count: number }>("/platform/master-products/bulk-delete", { ids: [...selectedIds] });
      toast(`Deleted ${res.count} global product(s)!`, "success");
      setSelectedIds(new Set());
      fetchProducts();
    } catch (err: any) { toast(err?.message || "Bulk delete failed", "error"); }
    setBulkDeleting(false);
  };

  const applyBulkEdit = async () => {
    if (selectedIds.size === 0) return;
    const fields: Record<string, any> = {};
    if (bulkForm.brand.trim()) fields.brand = bulkForm.brand.trim();
    if (bulkForm.category.trim()) fields.category = bulkForm.category.trim();
    if (bulkForm.unit.trim()) fields.unit = bulkForm.unit.trim();
    if (bulkForm.type) fields.type = bulkForm.type;
    if (bulkForm.taxRate !== "") fields.taxRate = Number(bulkForm.taxRate);
    if (bulkForm.priceMode === "set" && bulkForm.priceValue !== "") fields.sellingPrice = Number(bulkForm.priceValue);
    if ((bulkForm.priceMode === "increase_pct" || bulkForm.priceMode === "decrease_pct") && bulkForm.priceValue !== "") {
      fields.sellingPriceAdjustPercent = (bulkForm.priceMode === "increase_pct" ? 1 : -1) * Number(bulkForm.priceValue);
    }
    if (bulkForm.costMode === "set" && bulkForm.costValue !== "") fields.costPrice = Number(bulkForm.costValue);
    if ((bulkForm.costMode === "increase_pct" || bulkForm.costMode === "decrease_pct") && bulkForm.costValue !== "") {
      fields.costPriceAdjustPercent = (bulkForm.costMode === "increase_pct" ? 1 : -1) * Number(bulkForm.costValue);
    }
    if (bulkForm.taxable !== "keep") fields.isTaxable = bulkForm.taxable === "true";
    if (bulkForm.trackStock !== "keep") fields.trackStock = bulkForm.trackStock === "true";
    if (bulkForm.tags.trim()) fields.tags = bulkForm.tags.trim();
    if (bulkForm.fallbackColor) fields.fallbackColor = bulkForm.fallbackColor;
    if (Object.keys(fields).length === 0) { toast("Choose at least one field to update", "error"); return; }

    setBulkSaving(true);
    try {
      const res = await api.post<{ count: number }>("/platform/master-products/bulk-update", { ids: [...selectedIds], fields });
      toast(`${res.count} global product(s) updated!`, "success");
      setShowBulkEdit(false);
      setBulkForm(EMPTY_BULK);
      setSelectedIds(new Set());
      fetchProducts();
    } catch (err: any) { toast(err?.message || "Bulk update failed", "error"); }
    setBulkSaving(false);
  };

  // ── CSV import / export ─────────────────────────────────

  const uploadImport = async (file: File, action?: "merge" | "skip") => {
    const token = localStorage.getItem("token");
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE}/platform/master-products/import${action ? `?duplicateAction=${action}` : ""}`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(Array.isArray(data?.message) ? data.message[0] : data?.message || "Import failed");
    return data;
  };

  const applyImport = async (file: File, action: "merge" | "skip") => {
    setImportApplying(action);
    setImportLoading(true);
    try {
      const result = await uploadImport(file, action);
      setImportResult(result);
      setImportPreview(null);
      setImportFile(null);
      if ((result.created || 0) + (result.updated || 0) > 0) fetchProducts();
    } catch (err: any) { toast(err?.message || "Import failed", "error"); }
    setImportApplying(null);
    setImportLoading(false);
  };

  const handleImportFile = async (file: File) => {
    setImportResult(null);
    setImportPreview(null);
    setImportLoading(true);
    try {
      const preview = await uploadImport(file);
      if (preview.duplicates?.length > 0) {
        setImportFile(file);
        setImportPreview(preview);
      } else {
        await applyImport(file, "skip");
      }
    } catch (err: any) { toast(err?.message || "Import failed", "error"); }
    setImportLoading(false);
  };

  const exportCsv = async () => {
    try {
      const token = localStorage.getItem("token");
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      const res = await fetch(`${API_BASE}/platform/master-products/export?${params}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "master-catalog-export.csv"; a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) { toast(err?.message || "Export failed", "error"); }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold dark:text-slate-100">Master Catalog</h1>
          <p className="text-sm text-slate-500 mt-1 dark:text-slate-400">Shared product database — every item added here appears in the tenants&apos; Global Catalog and can pre-fill their Add Product form by barcode lookup</p>
        </div>
        <Button onClick={openNew}>+ Add Product</Button>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex items-center gap-2 flex-1 min-w-[240px] max-w-xl">
          <Input type="text" placeholder="Search by name, barcode, SKU, brand, category, unit or tags..." value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1" />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setScannerFor("search")}
            title="Scan barcode with camera"
            className="shrink-0 h-10"
          >
            <Camera className="w-4 h-4" /> Scan
          </Button>
        </div>
        <span className="text-sm text-slate-400 dark:text-slate-500">{total} products</span>
        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <a
            href={`${API_BASE}/templates/master-catalog-import-template.csv`}
            download
            className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300"
          >
            Download Import Template
          </a>
          <label className={`inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer transition border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 ${importLoading ? "opacity-50 pointer-events-none" : ""}`}>
            {importLoading ? "Importing..." : "Import CSV"}
            <input type="file" accept=".csv" className="hidden" disabled={importLoading} onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) await handleImportFile(file);
            }} />
          </label>
          <Button variant="secondary" size="sm" onClick={exportCsv}>Export CSV</Button>
        </div>
      </div>

      <Card className="mb-4">
        <CardBody className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400">
          <strong className="text-slate-600 dark:text-slate-300">Template columns:</strong> Barcode*, Name*, SKU, Brand, Category, Unit, Type, Description, ImageURL, TaxRate, SellingPrice, CostPrice, Taxable, TrackStock, ReorderLevel, TargetStock, MinimumOrderQty, OrderMultiple, Tags, FallbackColor. Type accepts standard, variant, serialized, kit, service, raw_material or digital; booleans accept true/false or yes/no.
        </CardBody>
      </Card>

      {showForm && (
        <Card className="mb-6">
          <CardBody>
            <CardTitle className="mb-4 p-0">{editing ? "Edit" : "Add"} Global Product</CardTitle>

            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Basics</p>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
              <div>
                <Label>Barcode *</Label>
                <div className="flex gap-2">
                  <Input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder="Type or scan" />
                  <Button type="button" variant="secondary" size="sm" onClick={() => setScannerFor("form")} title="Scan barcode with camera" className="shrink-0">
                    <Camera className="w-4 h-4" />
                  </Button>
                </div>
              </div>
              <div className="md:col-span-2"><Label>Name *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><Label>SKU</Label><Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></div>
              <div><Label>Brand</Label><Input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></div>
              <div><Label>Category</Label><Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
              <div>
                <Label>Unit</Label>
                <Input list="master-unit-options" placeholder="pcs, kg, box..." value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
                <datalist id="master-unit-options">
                  {STANDARD_UNITS.map((u) => <option key={u} value={u} />)}
                </datalist>
              </div>
              <div>
                <Label>Type</Label>
                <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  {PRODUCT_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                </Select>
              </div>
              <div className="md:col-span-4"><Label>Image URL</Label><Input value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} /></div>
              <div className="md:col-span-4"><Label>Description</Label><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} /></div>
            </div>

            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Pricing &amp; Tax</p>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
              <div><Label>Selling Price</Label><Input type="number" min={0} step="0.01" value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} /></div>
              <div><Label>Cost Price</Label><Input type="number" min={0} step="0.01" value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: e.target.value })} /></div>
              <div>
                <Label>Tax Rate (%)</Label>
                <Input list="master-tax-rate-options" type="number" min={0} step="0.01" placeholder="Store default" value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: e.target.value })} />
                <datalist id="master-tax-rate-options">
                  {TAX_RATE_PRESETS.map((r) => <option key={r} value={r} />)}
                </datalist>
                <p className="text-[11px] text-slate-400 mt-1">Suggested rate — tenant lookup links a matching tax group or sets a product-level tax rate.</p>
              </div>
              <div className="flex items-end gap-6 pb-2">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isTaxable} onChange={(e) => setForm({ ...form, isTaxable: e.target.checked })} className="w-4 h-4 accent-sales" /> Taxable</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.trackStock} onChange={(e) => setForm({ ...form, trackStock: e.target.checked })} className="w-4 h-4 accent-sales" /> Track Stock</label>
              </div>
            </div>

            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Stock &amp; Presentation</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div><Label>Reorder Level</Label><Input type="number" min={0} value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} /></div>
              <div><Label>Target Stock</Label><Input type="number" min={0} value={form.targetStock} onChange={(e) => setForm({ ...form, targetStock: e.target.value })} /></div>
              <div><Label>Min Order Qty</Label><Input type="number" min={0} value={form.minimumOrderQty} onChange={(e) => setForm({ ...form, minimumOrderQty: e.target.value })} /></div>
              <div><Label>Order Multiple</Label><Input type="number" min={0} value={form.orderMultiple} onChange={(e) => setForm({ ...form, orderMultiple: e.target.value })} /></div>
              <div className="md:col-span-2"><Label>Tags (comma separated)</Label><Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} /></div>
              <div className="md:col-span-2">
                <Label>Fallback Color</Label>
                <div className="flex gap-1.5 flex-wrap pt-1">
                  {COLOR_OPTIONS.map((c) => (
                    <button key={c} type="button" onClick={() => setForm({ ...form, fallbackColor: form.fallbackColor === c ? "" : c })}
                      className={`w-7 h-7 rounded-lg transition-all ${form.fallbackColor === c ? "ring-2 ring-offset-2 ring-slate-800 scale-110" : ""}`} style={{ backgroundColor: c }} />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex gap-2 mt-5">
              <Button onClick={handleSave} loading={saving}>{saving ? "Saving..." : "Save to Global Catalog"}</Button>
              <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
            </div>
          </CardBody>
        </Card>
      )}

      <TableContainer>
        {selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-5 py-3 bg-sales-light dark:bg-sales/20 border-b border-sales/20 dark:border-sales/30">
            <span className="text-sm text-sales dark:text-sales font-medium">{selectedIds.size} selected</span>
            {selectedIds.size < total && (
              <Button size="xs" variant="secondary" onClick={selectAllMatching}>Select all {total} products</Button>
            )}
            <Button size="xs" variant="secondary" onClick={() => { setBulkForm(EMPTY_BULK); setShowBulkEdit(true); }}>Bulk Edit</Button>
            <Button size="xs" variant="danger-soft" onClick={handleBulkDelete} loading={bulkDeleting} disabled={bulkDeleting}>Delete Selected</Button>
            <Button size="xs" variant="secondary" className="ml-auto" onClick={() => setSelectedIds(new Set())}>Clear</Button>
          </div>
        )}
        <TableScroll>
          <Table>
            <THead className="normal-case tracking-normal text-sm">
              <Tr>
                <Th className="p-4 w-10">
                  <input type="checkbox" className="w-4 h-4 accent-sales" title="Select page"
                    checked={pageAllSelected}
                    onChange={() => {
                      const next = new Set(selectedIds);
                      if (pageAllSelected) products.forEach((p) => next.delete(p.id));
                      else products.forEach((p) => next.add(p.id));
                      setSelectedIds(next);
                    }} />
                </Th>
                <Th className="p-4">Barcode</Th>
                <Th className="p-4">Name</Th>
                <Th className="p-4">Brand</Th>
                <Th className="p-4">Category</Th>
                <Th className="p-4">Unit</Th>
                <Th className="p-4">Type</Th>
                <Th className="p-4">Price</Th>
                <Th className="p-4">Tax %</Th>
                <Th className="p-4">Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {products.map((p) => (
                <Tr key={p.id} className={selectedIds.has(p.id) ? "bg-sales-light dark:bg-sales/15" : ""}>
                  <Td className="p-4">
                    <input type="checkbox" className="w-4 h-4 accent-sales" checked={selectedIds.has(p.id)} onChange={() => toggleSelect(p.id)} />
                  </Td>
                  <Td className="p-4 font-mono text-xs">{p.barcode}</Td>
                  <Td className="p-4 font-medium">{p.name}</Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400">{p.brand || "—"}</Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400">{p.category || "—"}</Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400">{p.unit || "—"}</Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400 capitalize">{(p.type || "standard").replace("_", " ")}</Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400">{p.sellingPrice != null ? `MVR ${Number(p.sellingPrice).toFixed(2)}` : "—"}</Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400">{p.taxRate != null ? `${p.taxRate}%` : "—"}</Td>
                  <Td className="p-4 space-x-2">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(p)}>Edit</Button>
                    <Button variant="danger-soft" size="sm" onClick={() => handleDelete(p)}>Delete</Button>
                  </Td>
                </Tr>
              ))}
              {products.length === 0 && (
                <Tr>
                  <Td colSpan={10} className="text-center">
                    <EmptyState title="No products found." className="py-8" />
                  </Td>
                </Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} totalItems={total} />

      <BarcodeScannerModal
        open={!!scannerFor}
        title={scannerFor === "form" ? "Scan Barcode for Global Product" : "Scan Barcode to Search Master Catalog"}
        onClose={() => setScannerFor(null)}
        onDetected={(rawCode) => {
          const code = rawCode.trim();
          const target = scannerFor;
          setScannerFor(null);
          if (target === "form") {
            setForm((prev) => ({ ...prev, barcode: code }));
          } else {
            setSearch(code);
          }
        }}
      />

      {/* Bulk Edit Modal */}
      <Modal
        open={showBulkEdit}
        onClose={() => { if (!bulkSaving) setShowBulkEdit(false); }}
        title={`Bulk Edit ${selectedIds.size} Product(s)`}
        size="lg"
        footer={
          <div className="flex gap-2 w-full">
            <Button className="flex-1" onClick={applyBulkEdit} loading={bulkSaving} disabled={bulkSaving}>{bulkSaving ? "Updating..." : `Apply to ${selectedIds.size} product(s)`}</Button>
            <Button variant="secondary" onClick={() => setShowBulkEdit(false)} disabled={bulkSaving}>Cancel</Button>
          </div>
        }
      >
        <p className="text-xs text-slate-500 mb-4">Leave a field blank to keep each product&apos;s current value. Only filled fields are applied to all selected products.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div><Label>Brand</Label><Input value={bulkForm.brand} onChange={(e) => setBulkForm({ ...bulkForm, brand: e.target.value })} placeholder="Keep current" /></div>
          <div><Label>Category</Label><Input value={bulkForm.category} onChange={(e) => setBulkForm({ ...bulkForm, category: e.target.value })} placeholder="Keep current" /></div>
          <div>
            <Label>Unit</Label>
            <Input list="master-unit-options-bulk" value={bulkForm.unit} onChange={(e) => setBulkForm({ ...bulkForm, unit: e.target.value })} placeholder="Keep current" />
            <datalist id="master-unit-options-bulk">
              {STANDARD_UNITS.map((u) => <option key={u} value={u} />)}
            </datalist>
          </div>
          <div>
            <Label>Type</Label>
            <Select value={bulkForm.type} onChange={(e) => setBulkForm({ ...bulkForm, type: e.target.value })}>
              <option value="">Keep current</option>
              {PRODUCT_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </Select>
          </div>
          <div><Label>Tax Rate (%)</Label><Input type="number" step="0.01" min={0} value={bulkForm.taxRate} onChange={(e) => setBulkForm({ ...bulkForm, taxRate: e.target.value })} placeholder="Keep current" /></div>
          <div>
            <Label>Taxable</Label>
            <Select value={bulkForm.taxable} onChange={(e) => setBulkForm({ ...bulkForm, taxable: e.target.value as typeof bulkForm.taxable })}>
              <option value="keep">Keep current</option>
              <option value="true">Taxable</option>
              <option value="false">Non-taxable</option>
            </Select>
          </div>
          <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2 items-end border-t pt-3">
            <div>
              <Label>Selling Price</Label>
              <Select value={bulkForm.priceMode} onChange={(e) => setBulkForm({ ...bulkForm, priceMode: e.target.value as typeof bulkForm.priceMode })}>
                <option value="keep">Keep current</option>
                <option value="set">Set to value</option>
                <option value="increase_pct">Increase by %</option>
                <option value="decrease_pct">Decrease by %</option>
              </Select>
            </div>
            <div><Label>{bulkForm.priceMode.includes("pct") ? "Percentage (%)" : "Value (MVR)"}</Label><Input type="number" step="0.01" min={0} disabled={bulkForm.priceMode === "keep"} value={bulkForm.priceValue} onChange={(e) => setBulkForm({ ...bulkForm, priceValue: e.target.value })} placeholder={bulkForm.priceMode === "keep" ? "—" : "0"} /></div>
          </div>
          <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2 items-end border-t pt-3">
            <div>
              <Label>Cost Price</Label>
              <Select value={bulkForm.costMode} onChange={(e) => setBulkForm({ ...bulkForm, costMode: e.target.value as typeof bulkForm.costMode })}>
                <option value="keep">Keep current</option>
                <option value="set">Set to value</option>
                <option value="increase_pct">Increase by %</option>
                <option value="decrease_pct">Decrease by %</option>
              </Select>
            </div>
            <div><Label>{bulkForm.costMode.includes("pct") ? "Percentage (%)" : "Value (MVR)"}</Label><Input type="number" step="0.01" min={0} disabled={bulkForm.costMode === "keep"} value={bulkForm.costValue} onChange={(e) => setBulkForm({ ...bulkForm, costValue: e.target.value })} placeholder={bulkForm.costMode === "keep" ? "—" : "0"} /></div>
          </div>
          <div>
            <Label>Track Stock</Label>
            <Select value={bulkForm.trackStock} onChange={(e) => setBulkForm({ ...bulkForm, trackStock: e.target.value as typeof bulkForm.trackStock })}>
              <option value="keep">Keep current</option>
              <option value="true">Track stock</option>
              <option value="false">Do not track</option>
            </Select>
          </div>
          <div><Label>Tags (comma separated)</Label><Input value={bulkForm.tags} onChange={(e) => setBulkForm({ ...bulkForm, tags: e.target.value })} placeholder="Keep current" /></div>
          <div className="md:col-span-2">
            <Label>Fallback Color</Label>
            <div className="flex gap-1.5 flex-wrap pt-1">
              {COLOR_OPTIONS.map((c) => (
                <button key={c} type="button" onClick={() => setBulkForm({ ...bulkForm, fallbackColor: bulkForm.fallbackColor === c ? "" : c })}
                  className={`w-7 h-7 rounded-lg transition-all ${bulkForm.fallbackColor === c ? "ring-2 ring-offset-2 ring-slate-800 scale-110" : ""}`} style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* Duplicate Barcode Import Prompt */}
      <Modal
        open={!!importPreview}
        onClose={() => { if (!importApplying) { setImportPreview(null); setImportFile(null); } }}
        title="Duplicate barcodes found"
        size="md"
        footer={
          <div className="flex flex-col sm:flex-row gap-2 w-full">
            <Button className="flex-1" onClick={() => importFile && applyImport(importFile, "merge")} loading={importApplying === "merge"} disabled={!!importApplying}>Merge duplicates</Button>
            <Button variant="secondary" className="flex-1" onClick={() => importFile && applyImport(importFile, "skip")} loading={importApplying === "skip"} disabled={!!importApplying}>Skip duplicates</Button>
            <Button variant="ghost" onClick={() => { setImportPreview(null); setImportFile(null); }} disabled={!!importApplying}>Cancel</Button>
          </div>
        }
      >
        {importPreview && (
          <>
            <p className="text-sm text-slate-600 dark:text-slate-300 mb-2">
              {importPreview.duplicates.length} row(s) use a barcode that already exists in the master catalog or is repeated in the file ({importPreview.total} rows total).
            </p>
            <p className="text-xs text-slate-500 mb-3">
              <strong>Merge</strong> updates the existing catalog product with the CSV values. <strong>Skip</strong> leaves existing products unchanged and ignores these rows.
            </p>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700 border rounded-xl px-3">
              {importPreview.duplicates.map((d, i) => (
                <div key={i} className="py-2 text-xs">
                  <span className="font-mono font-semibold">{d.barcode}</span> — Row {d.row}: {d.name}{" "}
                  <span className="text-amber-600 dark:text-amber-400">
                    {d.reason === "exists" ? `matches existing "${d.existingName}"` : `duplicate of row ${d.duplicateOfRow} "${d.existingName}"`}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </Modal>

      {/* Import Result Modal */}
      <Modal
        open={!!importResult}
        onClose={() => setImportResult(null)}
        title="Master Catalog Import Results"
        size="sm"
        footer={<Button variant="secondary" onClick={() => setImportResult(null)}>Close</Button>}
      >
        {importResult && (
          <>
            <p className="text-sm text-slate-500 mb-4">{importResult.total} rows processed.</p>
            <div className="space-y-1 mb-3 text-sm">
              {importResult.created > 0 && <p className="text-green-600 font-medium">{importResult.created} created</p>}
              {(importResult.updated || 0) > 0 && <p className="text-blue-600 font-medium">{importResult.updated} merged/updated</p>}
              {(importResult.skipped || 0) > 0 && <p className="text-amber-600 font-medium">{importResult.skipped} skipped (duplicate barcode)</p>}
            </div>
            {importResult.errors.length > 0 && (
              <div className="max-h-48 overflow-y-auto space-y-1 mb-3">
                <p className="text-sm text-red-600 font-medium">Errors ({importResult.errors.length}):</p>
                {importResult.errors.map((e, i) => (
                  <p key={i} className="text-xs text-red-500">Row {e.row}: {e.message}</p>
                ))}
              </div>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}
