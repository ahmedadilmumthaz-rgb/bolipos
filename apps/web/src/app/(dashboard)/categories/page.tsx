"use client";

import { useEffect, useState } from "react";
import {FolderOpen} from "lucide-react";

import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {
  Button, Card, CardBody, Input, Label, EmptyState,
  Table, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

interface Category {
  id: string;
  name: string;
  sortOrder: number;
  _count?: { products: number };
}

export default function CategoriesPage() {
  const {toast} = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: "", sortOrder: 0 });
  const [editing, setEditing] = useState<Category | null>(null);
  const [showForm, setShowForm] = useState(false);

  const fetchCategories = () => {
    api.get<Category[]>("/categories").then(setCategories).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchCategories(); }, []);

  const handleSave = async () => {
    if (!form.name.trim()) { toast("Name is required", "error"); return; }
    try {
      if (editing) {
        await api.put(`/categories/${editing.id}`, form);
        toast("Category updated", "success");
      } else {
        await api.post("/categories", form);
        toast("Category created", "success");
      }
      setShowForm(false);
      setEditing(null);
      setForm({ name: "", sortOrder: 0 });
      fetchCategories();
    } catch { toast("Failed to save category", "error"); }
  };

  const handleEdit = (cat: Category) => {
    setEditing(cat);
    setForm({ name: cat.name, sortOrder: cat.sortOrder });
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this category?")) return;
    try {
      await api.delete(`/categories/${id}`);
      toast("Category deleted", "success");
      fetchCategories();
    } catch { toast("Failed to delete category", "error"); }
  };

  if (loading) return <p className="text-slate-500">Loading...</p>;

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Categories</h2>
        <Button onClick={() => { setShowForm(true); setEditing(null); setForm({ name: "", sortOrder: 0 }); }}>
          + Add Category
        </Button>
      </div>

      {showForm && (
        <Card className="mb-6 max-w-lg">
          <CardBody>
            <h3 className="font-bold mb-4">{editing ? "Edit Category" : "New Category"}</h3>
            <div className="space-y-4">
              <div>
                <Label>Name</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1" />
              </div>
              <div>
                <Label>Sort Order</Label>
                <Input type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} className="mt-1" />
              </div>
              <div className="flex gap-3">
                <Button variant="secondary" className="flex-1" onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</Button>
                <Button className="flex-1" onClick={handleSave}>
                  {editing ? "Update" : "Create"}
                </Button>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      <TableContainer>
        <Table>
          <THead>
            <Tr>
              <Th>Name</Th>
              <Th>Products</Th>
              <Th>Sort Order</Th>
              <Th className="text-right">Actions</Th>
            </Tr>
          </THead>
          <TBody>
            {categories.map((cat) => (
              <Tr key={cat.id}>
                <Td className="font-medium">{cat.name}</Td>
                <Td className="text-slate-500">{cat._count?.products ?? 0}</Td>
                <Td className="text-slate-500">{cat.sortOrder}</Td>
                <Td className="text-right">
                  <Button variant="ghost" size="sm" className="text-sales hover:text-sales mr-4" onClick={() => handleEdit(cat)}>Edit</Button>
                  <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-700" onClick={() => handleDelete(cat.id)}>Delete</Button>
                </Td>
              </Tr>
            ))}
            {categories.length === 0 && (
              <Tr><Td colSpan={4}><EmptyState icon={<FolderOpen className="w-8 h-8" />} title="No categories yet" /></Td></Tr>
            )}
          </TBody>
        </Table>
      </TableContainer>
    </div>
  );
}
