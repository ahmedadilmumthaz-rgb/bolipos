"use client";

import { useEffect, useState } from "react";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import Pagination from "@/components/Pagination";
import {
  Button,
  Card,
  CardBody,
  CardTitle,
  Input,
  Label,
  Textarea,
  TableContainer,
  TableScroll,
  Table,
  THead,
  TBody,
  Tr,
  Th,
  Td,
} from "@/components/ui";

interface GlobalProduct {
  id: string;
  barcode: string;
  name: string;
  brand: string | null;
  category: string | null;
  imageUrl: string | null;
  description: string | null;
}

const PAGE_SIZE = 20;

export default function GlobalCatalogPage() {
  const {toast} = useToast();
  const [products, setProducts] = useState<GlobalProduct[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<GlobalProduct | null>(null);
  const [form, setForm] = useState({ barcode: "", name: "", brand: "", category: "", imageUrl: "", description: "" });
  const [saving, setSaving] = useState(false);

  const fetchProducts = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    const skip = (page - 1) * PAGE_SIZE;
    params.set("skip", String(skip));
    params.set("take", String(PAGE_SIZE));
    api.get<{ data: GlobalProduct[]; total: number }>(`/global-products?${params}`).then((r) => { setProducts(r.data); setTotalCount(r.total); }).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchProducts(); }, [search, page]);

  const totalPages = Math.ceil(totalCount / PAGE_SIZE);
  const pageData = products;

  const openNew = () => {
    setEditing(null);
    setForm({ barcode: "", name: "", brand: "", category: "", imageUrl: "", description: "" });
    setShowForm(true);
  };

  const openEdit = (p: GlobalProduct) => {
    setEditing(p);
    setForm({ barcode: p.barcode, name: p.name, brand: p.brand || "", category: p.category || "", imageUrl: p.imageUrl || "", description: p.description || "" });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.barcode.trim() || !form.name.trim()) { toast("Barcode and name are required", "error"); return; }
    setSaving(true);
    try {
      const data = { barcode: form.barcode.trim(), name: form.name.trim(), brand: form.brand.trim() || null, category: form.category.trim() || null, imageUrl: form.imageUrl.trim() || null, description: form.description.trim() || null };
      if (editing) {
        await api.put(`/global-products/${editing.id}`, data);
        toast("Updated!", "success");
      } else {
        await api.post("/global-products", data);
        toast("Created!", "success");
      }
      setShowForm(false);
      fetchProducts();
    } catch (err: any) { toast(err?.message || "Failed to save", "error"); }
    setSaving(false);
  };

  const handleDelete = async (p: GlobalProduct) => {
    if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
    try {
      await api.delete(`/global-products/${p.id}`);
      toast("Deleted!", "success");
      fetchProducts();
    } catch { toast("Failed to delete", "error"); }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Global Product Catalog</h2>
          <p className="text-sm text-slate-500 mt-1 dark:text-slate-400">Shared product database — customers can auto-fill products by barcode</p>
        </div>
        <Button onClick={openNew}>+ Add Product</Button>
      </div>

      <div className="flex items-center gap-3 mb-4">
        <Input type="text" placeholder="Search by name, barcode, or brand..." value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="flex-1 max-w-md" />
        <span className="text-sm text-slate-400 dark:text-slate-500">{totalCount} products</span>
      </div>

      {showForm && (
        <Card className="mb-6">
          <CardBody>
            <CardTitle className="text-lg mb-4">{editing ? "Edit" : "Add"} Global Product</CardTitle>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>Barcode *</Label>
                <Input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
              </div>
              <div>
                <Label>Name *</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <Label>Brand</Label>
                <Input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
              </div>
              <div>
                <Label>Category</Label>
                <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
              </div>
              <div className="md:col-span-2">
                <Label>Image URL</Label>
                <Input value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} />
              </div>
              <div className="md:col-span-2">
                <Label>Description</Label>
                <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} />
              </div>
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={handleSave} disabled={saving}>
                {saving ? "Saving..." : "Save"}
              </Button>
              <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
            </div>
          </CardBody>
        </Card>
      )}

      <TableContainer className="responsive-table">
        <TableScroll>
          <Table className="w-full">
            <THead>
              <Tr className="border-b">
                <Th className="p-3 lg:p-5">Barcode</Th>
                <Th className="p-3 lg:p-5">Name</Th>
                <Th className="p-3 lg:p-5">Brand</Th>
                <Th className="p-3 lg:p-5">Category</Th>
                <Th className="p-3 lg:p-5">Image</Th>
                <Th className="p-3 lg:p-5">Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {pageData.map((p) => (
                <Tr key={p.id}>
                  <Td className="p-3 lg:p-5 font-mono text-xs">{p.barcode}</Td>
                  <Td className="p-3 lg:p-5 font-medium">{p.name}</Td>
                  <Td className="p-3 lg:p-5 text-slate-500 dark:text-slate-400 text-sm">{p.brand || "—"}</Td>
                  <Td className="p-3 lg:p-5 text-slate-500 dark:text-slate-400 text-sm">{p.category || "—"}</Td>
                  <Td className="p-3 lg:p-5">
                    {p.imageUrl ? <img src={p.imageUrl} alt="" className="w-10 h-10 rounded-lg object-cover border" /> : <span className="text-slate-300 text-xs dark:text-slate-600">—</span>}
                  </Td>
                  <Td className="p-3 lg:p-5 space-x-2">
                    <Button variant="ghost" size="xs" className="text-sales hover:text-sales dark:text-sales" onClick={() => openEdit(p)}>Edit</Button>
                    <Button variant="ghost" size="xs" className="text-red-500 hover:text-red-700 dark:text-red-400" onClick={() => handleDelete(p)}>Delete</Button>
                  </Td>
                </Tr>
              ))}
              {pageData.length === 0 && <Tr><Td colSpan={6} className="p-10 text-center text-slate-400 dark:text-slate-500">No global products found. Add one above.</Td></Tr>}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} totalItems={totalCount} />
    </div>
  );
}
