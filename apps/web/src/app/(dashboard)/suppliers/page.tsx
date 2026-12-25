"use client";

import { useEffect, useState } from "react";
import {Factory} from "lucide-react";

import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {z} from "zod";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import Pagination from "@/components/Pagination";
import {
  Button, Card, CardBody, Badge, Input, Field, EmptyState,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

interface Supplier {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  boatName?: string;
  island?: string;
  islandCode?: string;
  contactNumber?: string;
  gstTin: string;
  notes: string;
  isActive: boolean;
  rating?: number;
}

const supplierSchema = z.object({
  name: z.string().min(1, "Name is required"),
  phone: z.string().optional(),
  email: z.string().email("Invalid email").optional().or(z.literal("")),
  address: z.string().optional(),
  boatName: z.string().optional(),
  island: z.string().optional(),
  islandCode: z.string().optional(),
  contactNumber: z.string().optional(),
  taxId: z.string().optional(),
  gstTin: z.string().optional(),
  notes: z.string().optional(),
  rating: z.coerce.number().int().min(1).max(5).optional().or(z.literal("")),
});

type SupplierForm = z.infer<typeof supplierSchema>;

export default function SuppliersPage() {
  const {toast} = useToast();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const pageSize = 20;

  const { register, handleSubmit, reset, formState: {errors} } = useForm<SupplierForm>({
    resolver: zodResolver(supplierSchema),
  });

  useEffect(() => {
    api
      .get<Supplier[]>("/suppliers")
      .then(setSuppliers)
      .finally(() => setLoading(false));
  }, []);

  const openCreate = () => {
    setEditing(null);
    reset({ name: "", phone: "", email: "", address: "", boatName: "", island: "", islandCode: "", contactNumber: "", gstTin: "", notes: "", rating: "" });
    setShowForm(true);
  };

  const openEdit = (supplier: Supplier) => {
    setEditing(supplier);
    reset({
      name: supplier.name,
      phone: supplier.phone || "",
      email: supplier.email || "",
      address: supplier.address || "",
      boatName: (supplier as any).boatName || "",
      island: (supplier as any).island || "",
      islandCode: (supplier as any).islandCode || "",
      contactNumber: (supplier as any).contactNumber || "",
      gstTin: supplier.gstTin || "",
      notes: supplier.notes || "",
      rating: supplier.rating || "",
    });
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
  };

  const onSubmit = async (data: SupplierForm) => {
    try {
      const payload = { ...data, rating: data.rating ? Number(data.rating) : null };
      if (editing) {
        const updated = await api.put<Supplier>(`/suppliers/${editing.id}`, payload);
        setSuppliers(suppliers.map((s) => (s.id === editing.id ? updated : s)));
        toast("Supplier updated!", "success");
      } else {
        const created = await api.post<Supplier>("/suppliers", payload);
        setSuppliers([created, ...suppliers]);
        toast("Supplier created!", "success");
      }
      closeForm();
    } catch {
      toast("Failed to save supplier", "error");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this supplier? This cannot be undone.")) return;
    try {
      await api.delete(`/suppliers/${id}`);
      setSuppliers(suppliers.filter((s) => s.id !== id));
      toast("Supplier deleted!", "success");
    } catch {
      toast("Failed to delete supplier", "error");
    }
  };

  if (loading) return <p className="text-slate-500">Loading suppliers...</p>;

  const filtered = suppliers.filter(
    (s) => !search || s.name.toLowerCase().includes(search.toLowerCase()) || s.phone?.includes(search) || s.email?.toLowerCase().includes(search.toLowerCase())
  );
  const totalPages = Math.ceil(filtered.length / pageSize);
  const pageData = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Suppliers</h2>
        <Button onClick={openCreate}>+ Add Supplier</Button>
      </div>

      <Input type="text" placeholder="Search suppliers..." value={search}
        onChange={(e) => { setSearch(e.target.value); setPage(1); }}
        className="w-full max-w-md mb-6" />

      {showForm && (
        <Card className="mb-6">
          <CardBody>
            <form onSubmit={handleSubmit(onSubmit)}>
              <h3 className="font-bold mb-4">{editing ? "Edit Supplier" : "New Supplier"}</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Field error={errors.name?.message}>
                  <Input placeholder="Name *" {...register("name")} error={!!errors.name} />
                </Field>
                <Field><Input placeholder="Phone" {...register("phone")} /></Field>
                <Field><Input placeholder="Email" {...register("email")} /></Field>
                <Field><Input placeholder="Address" {...register("address")} /></Field>
                <Field><Input placeholder="Boat Name" {...register("boatName")} /></Field>
                <Field><Input placeholder="Island" {...register("island")} /></Field>
                <Field><Input placeholder="Island Code" {...register("islandCode")} /></Field>
                <Field><Input placeholder="Contact Number" {...register("contactNumber")} /></Field>
                <Field><Input placeholder="GST TIN" {...register("gstTin")} /></Field>
                <Field><Input placeholder="Notes" {...register("notes")} /></Field>
                <Field error={errors.rating?.message}>
                  <Input type="number" min={1} max={5} placeholder="Rating (1-5)" {...register("rating")} error={!!errors.rating} />
                </Field>
              </div>
              <div className="flex gap-2 mt-4">
                <Button type="submit">
                  {editing ? "Update" : "Save"}
                </Button>
                <Button type="button" variant="secondary" onClick={closeForm}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      <TableContainer>
        <TableScroll>
          <Table>
            <THead>
              <Tr>
                <Th>Name</Th>
                <Th>Phone</Th>
                <Th>Email</Th>
                <Th>GST TIN</Th>
                <Th>Rating</Th>
                <Th>Status</Th>
                <Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {pageData.map((s) => (
                <Tr key={s.id}>
                  <Td className="font-medium">{s.name}</Td>
                  <Td className="text-slate-500">{s.phone || "-"}</Td>
                  <Td className="text-slate-500">{s.email || "-"}</Td>
                  <Td className="text-slate-500">{s.gstTin || "-"}</Td>
                  <Td>{s.rating ? "★".repeat(s.rating) : <span className="text-slate-400">-</span>}</Td>
                  <Td>
                    <Badge variant={s.isActive ? "success" : "danger"}>{s.isActive ? "Active" : "Inactive"}</Badge>
                  </Td>
                  <Td className="space-x-3">
                    <Button variant="ghost" size="sm" className="text-sales hover:text-sales" onClick={() => openEdit(s)}>Edit</Button>
                    <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-800" onClick={() => handleDelete(s.id)}>Delete</Button>
                  </Td>
                </Tr>
              ))}
              {suppliers.length === 0 && (
                <Tr><Td colSpan={7}><EmptyState icon={<Factory className="w-8 h-8" />} title="No suppliers yet" description="Add your first supplier." /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} totalItems={filtered.length} />
    </div>
  );
}
