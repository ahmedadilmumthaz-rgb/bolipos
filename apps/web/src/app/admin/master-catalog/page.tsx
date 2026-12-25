"use client";

import { useEffect, useState } from "react";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import Pagination from "@/components/Pagination";
import { Button, Card, CardBody, CardTitle, Label, Input, Textarea, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td, EmptyState } from "@/components/ui";

const PAGE_SIZE = 20;

export default function AdminMasterCatalogPage() {
  const {toast} = useToast();
  const [products, setProducts] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({ barcode: "", name: "", brand: "", category: "", imageUrl: "", description: "" });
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
  const totalPages = Math.ceil(total / PAGE_SIZE);

  const openNew = () => { setEditing(null); setForm({ barcode: "", name: "", brand: "", category: "", imageUrl: "", description: "" }); setShowForm(true); };
  const openEdit = (p: any) => { setEditing(p); setForm({ barcode: p.barcode, name: p.name, brand: p.brand || "", category: p.category || "", imageUrl: p.imageUrl || "", description: p.description || "" }); setShowForm(true); };

  const handleSave = async () => {
    if (!form.barcode.trim() || !form.name.trim()) { toast("Barcode and name required", "error"); return; }
    setSaving(true);
    try {
      if (editing) { await api.put(`/platform/master-products/${editing.id}`, form); toast("Updated!", "success"); }
      else { await api.post("/platform/master-products", form); toast("Created!", "success"); }
      setShowForm(false); fetchProducts();
    } catch { toast("Failed to save", "error"); }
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
          <p className="text-sm text-slate-500 mt-1 dark:text-slate-400">Shared product database — all tenants can reference these products</p>
        </div>
        <Button onClick={openNew}>+ Add Product</Button>
      </div>

      <div className="flex items-center gap-3 mb-4">
        <Input type="text" placeholder="Search by name, barcode, or brand..." value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="flex-1 max-w-md" />
        <span className="text-sm text-slate-400 dark:text-slate-500">{total} products</span>
      </div>

      {showForm && (
        <Card className="mb-6">
          <CardBody>
            <CardTitle className="mb-4 p-0">{editing ? "Edit" : "Add"} Product</CardTitle>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><Label>Barcode *</Label><Input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} /></div>
              <div><Label>Name *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><Label>Brand</Label><Input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></div>
              <div><Label>Category</Label><Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
              <div className="md:col-span-2"><Label>Image URL</Label><Input value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} /></div>
              <div className="md:col-span-2"><Label>Description</Label><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} /></div>
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={handleSave} loading={saving}>{saving ? "Saving..." : "Save"}</Button>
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
                  <Td className="p-4 space-x-2">
                    <Button variant="ghost" size="sm" onClick={() => openEdit(p)}>Edit</Button>
                    <Button variant="danger-soft" size="sm" onClick={() => handleDelete(p)}>Delete</Button>
                  </Td>
                </Tr>
              ))}
              {products.length === 0 && (
                <Tr>
                  <Td colSpan={5} className="text-center">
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
