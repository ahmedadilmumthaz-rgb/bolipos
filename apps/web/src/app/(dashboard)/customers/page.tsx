"use client";

import { useEffect, useState } from "react";
import { FileSpreadsheet, Users } from "lucide-react";

import Link from "next/link";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {formatCurrency} from "@/lib/currency";
import Pagination from "@/components/Pagination";
import {
  Button, Card, CardBody, Badge, Input, Select, Field, EmptyState, PageHeader,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  gstTin?: string;
  groupId?: string;
  creditLimit: number;
  outstandingBalance: number;
  loyaltyPoints: number;
  notes: string;
}

export default function CustomersPage() {
  const {toast} = useToast();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    gstTin: "",
    groupId: "",
    creditLimit: 0,
    loyaltyPoints: 0,
    notes: "",
  });
  const [formErrors, setFormErrors] = useState("");
  const [custGroups, setCustGroups] = useState<{ id: string; name: string; discountPct: number }[]>([]);

  useEffect(() => {
    Promise.all([
      api.get<Customer[]>("/customers"),
      api.get<any[]>("/customer-groups").catch(() => []),
    ]).then(([c, g]) => { setCustomers(c); setCustGroups(g); }).finally(() => setLoading(false));
  }, []);

  const resetForm = () =>
    setForm({ name: "", phone: "", email: "", address: "", gstTin: "", groupId: "", creditLimit: 0, loyaltyPoints: 0, notes: "" });

  const handleSave = async () => {
    setFormErrors("");
    if (!form.name.trim()) { setFormErrors("Name is required"); return; }
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        gstTin: form.gstTin.trim() || null,
        groupId: form.groupId || null,
        creditLimit: Number(form.creditLimit) || 0,
        loyaltyPoints: Number(form.loyaltyPoints) || 0,
        notes: form.notes.trim() || null,
      };
      if (editing) {
        const updated = await api.put<Customer>(`/customers/${editing.id}`, payload);
        setCustomers(customers.map((c) => (c.id === editing.id ? updated : c)));
      } else {
        const created = await api.post<Customer>("/customers", payload);
        setCustomers([created, ...customers]);
      }
      setShowForm(false);
      setEditing(null);
      resetForm();
      toast(editing ? "Customer updated!" : "Customer created!", "success");
    } catch (err: any) {
      console.error("Failed to save customer", err);
      toast(err?.message || "Failed to save customer", "error");
    }
  };

  const handleEdit = (customer: Customer) => {
    setEditing(customer);
    setForm({
      name: customer.name,
      phone: customer.phone || "",
      email: customer.email || "",
      address: customer.address || "",
      gstTin: customer.gstTin || "",
      groupId: customer.groupId || "",
      creditLimit: customer.creditLimit,
      loyaltyPoints: customer.loyaltyPoints,
      notes: customer.notes || "",
    });
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this customer?")) return;
    try {
      await api.delete(`/customers/${id}`);
      setCustomers(customers.filter((c) => c.id !== id));
      toast("Customer deleted!", "success");
    } catch (err) {
      console.error("Failed to delete customer", err);
      toast("Failed to delete customer", "error");
    }
  };

  const filtered = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.phone?.includes(search)
  );
  const totalPages = Math.ceil(filtered.length / pageSize);
  const pageData = filtered.slice((page - 1) * pageSize, page * pageSize);

  if (loading) return <p className="text-slate-500">Loading customers...</p>;

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Manage your customer directory and credit accounts"
        actions={
          <Button
            onClick={() => {
              setEditing(null);
              resetForm();
              setShowForm(true);
            }}
          >
            + Add Customer
          </Button>
        }
      />

      <Input
        type="text"
        placeholder="Search customers..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="w-full max-w-md mb-6"
      />

      {showForm && (
        <Card className="mb-6">
          <CardBody>
            <h3 className="font-bold mb-4">
              {editing ? "Edit Customer" : "New Customer"}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field error={formErrors || undefined}>
                <Input placeholder="Name *" value={form.name} error={!!formErrors}
                  onChange={(e) => { setForm({ ...form, name: e.target.value }); setFormErrors(""); }} />
              </Field>
              <Field><Input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              <Field><Input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              <Field><Input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
              <Field>
                <Select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })}>
                  <option value="">No group</option>
                  {custGroups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.discountPct}% off)</option>)}
                </Select>
              </Field>
              <Field><Input placeholder="GST TIN" value={form.gstTin} onChange={(e) => setForm({ ...form, gstTin: e.target.value })} /></Field>
              <Field>
                <Input type="number" placeholder="Credit Limit" value={form.creditLimit || ""}
                  onChange={(e) => setForm({ ...form, creditLimit: Number(e.target.value) })} />
              </Field>
              <Field>
                <Input type="number" placeholder="Loyalty Points" value={form.loyaltyPoints || ""}
                  onChange={(e) => setForm({ ...form, loyaltyPoints: Number(e.target.value) })} />
              </Field>
              <Field><Input placeholder="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={handleSave}>
                {editing ? "Update" : "Save"}
              </Button>
              <Button variant="secondary"
                onClick={() => {
                  setShowForm(false);
                  setEditing(null);
                  resetForm();
                }}
              >
                Cancel
              </Button>
            </div>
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
                <Th>Credit Limit</Th>
                <Th>Outstanding</Th>
                <Th>Points</Th>
                <Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {pageData.map((c) => (
                <Tr key={c.id}>
                  <Td className="font-medium">
                    <Link href={`/customers/${c.id}`} className="text-sales hover:text-sales hover:underline">
                      {c.name}
                    </Link>
                  </Td>
                  <Td className="text-slate-500">{c.phone || "-"}</Td>
                  <Td className="text-slate-500">{c.email || "-"}</Td>
                  <Td className="text-slate-500 font-mono text-xs">{c.gstTin || "-"}</Td>
                  <Td>{formatCurrency(c.creditLimit)}</Td>
                  <Td>
                    <Badge variant={c.outstandingBalance > 0 ? "warning" : "success"}>
                      {formatCurrency(c.outstandingBalance)}
                    </Badge>
                  </Td>
                  <Td><span className="font-semibold text-sales">{c.loyaltyPoints ?? 0}</span></Td>
                  <Td className="space-x-3">
                    <Button variant="ghost" size="sm" className="text-sales hover:text-sales" onClick={() => handleEdit(c)}>Edit</Button>
                    <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-800" onClick={() => handleDelete(c.id)}>Delete</Button>
                  </Td>
                </Tr>
              ))}
              {filtered.length === 0 && (
                <Tr><Td colSpan={8}><EmptyState icon={<Users className="w-8 h-8" />} title="No customers found" /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <div className="flex items-center justify-between mt-4">
        <button onClick={() => {
          const header = "Name,Phone,Email,GST TIN,Credit Limit,Outstanding,Loyalty Points\n";
          const rows = customers.map((c) => `"${c.name}","${c.phone || ""}","${c.email || ""}","${c.gstTin || ""}",${c.creditLimit},${c.outstandingBalance},${c.loyaltyPoints}`).join("\n");
          const blob = new Blob(["\uFEFF" + header + rows], { type: "text/csv;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a"); a.href = url; a.download = "customers-export.csv"; a.click();
          URL.revokeObjectURL(url);
        }} className="text-green-600 hover:text-green-800 text-sm font-medium"><FileSpreadsheet className="w-4 h-4 inline-block" /> Export CSV</button>
        <Pagination page={page} totalPages={totalPages} onPageChange={setPage} totalItems={filtered.length} />
      </div>
    </div>
  );
}
