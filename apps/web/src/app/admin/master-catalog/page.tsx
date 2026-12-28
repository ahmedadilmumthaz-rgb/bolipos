"use client";

import { useEffect, useState } from "react";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import Pagination from "@/components/Pagination";
import { Button, Card, CardBody, CardTitle, Label, Input, Textarea, Select, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td, EmptyState } from "@/components/ui";

const PAGE_SIZE = 20;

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

const numOrNull = (v: string) => (v === "" || v == null ? null : Number(v));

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

  const fetchProducts = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    params.set("skip", String((page - 1) * PAGE_SIZE));
    params.set("take", String(PAGE_SIZE));
    api.get<any>(`/platform/master-products?${params}`).then((r) => { setProducts(r.data); setTotal(r.total); }).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchProducts(); }, [search, page]);
  useEffect(() => { setPage(1); }, [search]);
  const totalPages = Math.ceil(total / PAGE_SIZE);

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
      else { await api.post("/platform/master-products", payload); toast("Created!", "success"); }
      setShowForm(false); fetchProducts();
    } catch (err: any) { toast(err?.message || "Failed to save", "error"); }
    setSaving(false);
  };

  const handleDelete = async (p: any) => {
    if (!confirm(`Delete "${p.name}"?`)) return;
    try { await api.delete(`/platform/master-products/${p.id}`); toast("Deleted!", "success"); fetchProducts(); } catch { toast("Failed", "error"); }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold dark:text-slate-100">Master Catalog</h1>
          <p className="text-sm text-slate-500 mt-1 dark:text-slate-400">Shared product database — tenants pre-fill their Add Product form by barcode lookup</p>
        </div>
        <Button onClick={openNew}>+ Add Product</Button>
      </div>

      <div className="flex items-center gap-3 mb-4">
        <Input type="text" placeholder="Search by name, barcode, or brand..." value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 max-w-md" />
        <span className="text-sm text-slate-400 dark:text-slate-500">{total} products</span>
      </div>

      {showForm && (
        <Card className="mb-6">
          <CardBody>
            <CardTitle className="mb-4 p-0">{editing ? "Edit" : "Add"} Global Product</CardTitle>

            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Basics</p>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
              <div><Label>Barcode *</Label><Input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} /></div>
              <div className="md:col-span-2"><Label>Name *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><Label>SKU</Label><Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></div>
              <div><Label>Brand</Label><Input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></div>
              <div><Label>Category</Label><Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
              <div><Label>Unit</Label><Input placeholder="pcs, kg, box..." value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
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
              <div><Label>Tax Rate (%)</Label><Input type="number" min={0} step="0.01" placeholder="Store default" value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: e.target.value })} /></div>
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
        <TableScroll>
          <Table>
            <THead className="normal-case tracking-normal text-sm">
              <Tr>
                <Th className="p-4">Barcode</Th>
                <Th className="p-4">Name</Th>
                <Th className="p-4">Brand</Th>
                <Th className="p-4">Category</Th>
                <Th className="p-4">Unit</Th>
                <Th className="p-4">Price</Th>
                <Th className="p-4">Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {products.map((p) => (
                <Tr key={p.id}>
                  <Td className="p-4 font-mono text-xs">{p.barcode}</Td>
                  <Td className="p-4 font-medium">{p.name}</Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400">{p.brand || "—"}</Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400">{p.category || "—"}</Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400">{p.unit || "—"}</Td>
                  <Td className="p-4 text-slate-500 dark:text-slate-400">{p.sellingPrice != null ? `MVR ${Number(p.sellingPrice).toFixed(2)}` : "—"}</Td>
                  <Td className="p-4 space-x-2">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(p)}>Edit</Button>
                    <Button variant="danger-soft" size="sm" onClick={() => handleDelete(p)}>Delete</Button>
                  </Td>
                </Tr>
              ))}
              {products.length === 0 && (
                <Tr>
                  <Td colSpan={7} className="text-center">
                    <EmptyState title="No products found." className="py-8" />
                  </Td>
                </Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} totalItems={total} />
    </div>
  );
}
