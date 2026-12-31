"use client";

import { useEffect, useState } from "react";
import { FileSpreadsheet, Users, Search } from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { formatCurrency } from "@/lib/currency";
import Pagination from "@/components/Pagination";
import CustomerView from "@/components/customers/CustomerView";
import {
  Button, Card, CardBody, Badge, Input, Select, Field, EmptyState, PageHeader, Drawer,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  gstTin?: string;
  dateOfBirth?: string | null;
  creditTermDays?: number;
  tags?: string | null;
  groupId?: string;
  tierId?: string | null;
  creditLimit: number;
  outstandingBalance: number;
  loyaltyPoints: number;
  notes: string;
}

export default function CustomersPage() {
  const { toast } = useToast();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState({
    name: "", phone: "", email: "", address: "", gstTin: "", dateOfBirth: "", groupId: "",
    creditLimit: 0, creditTermDays: 30, loyaltyPoints: 0, tags: "", notes: "",
  });
  const [formErrors, setFormErrors] = useState("");
  const [custGroups, setCustGroups] = useState<{ id: string; name: string; discountPct: number }[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = () => {
    Promise.all([
      api.get<Customer[]>("/customers"),
      api.get<any[]>("/customer-groups").catch(() => []),
    ]).then(([c, g]) => { setCustomers(Array.isArray(c) ? c : []); setCustGroups(Array.isArray(g) ? g : []); })
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const resetForm = () => setForm({ name: "", phone: "", email: "", address: "", gstTin: "", dateOfBirth: "", groupId: "", creditLimit: 0, creditTermDays: 30, loyaltyPoints: 0, tags: "", notes: "" });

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
        dateOfBirth: form.dateOfBirth || null,
        groupId: form.groupId || null,
        creditLimit: Number(form.creditLimit) || 0,
        creditTermDays: Number(form.creditTermDays) || 30,
        loyaltyPoints: Number(form.loyaltyPoints) || 0,
        tags: form.tags.trim() || null,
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
      dateOfBirth: customer.dateOfBirth ? new Date(customer.dateOfBirth).toISOString().slice(0, 10) : "",
      groupId: customer.groupId || "",
      creditLimit: customer.creditLimit,
      creditTermDays: Number(customer.creditTermDays ?? 30),
      loyaltyPoints: customer.loyaltyPoints,
      tags: customer.tags || "",
      notes: customer.notes || "",
    });
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this customer?")) return;
    try {
      await api.delete(`/customers/${id}`);
      setCustomers(customers.filter((c) => c.id !== id));
      if (selectedId === id) setSelectedId(null);
      toast("Customer deleted!", "success");
    } catch (err: any) {
      console.error("Failed to delete customer", err);
      toast(err?.message || "Failed to delete customer", "error");
    }
  };

  const q = search.trim().toLowerCase();
  const filtered = customers.filter((c) =>
    !q ||
    c.name.toLowerCase().includes(q) ||
    (c.phone || "").toLowerCase().includes(q) ||
    (c.email || "").toLowerCase().includes(q)
  );
  const totalPages = Math.ceil(filtered.length / pageSize);
  const safePage = totalPages > 0 ? Math.min(page, totalPages) : 1;
  const pageData = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  if (loading) return <p className="text-slate-500">Loading customers...</p>;

  return (
    <div>
      <PageHeader
        title="Customers"
        subtitle="Everyone you sell to, with their credit and loyalty"
        actions={
          <Button onClick={() => { setEditing(null); resetForm(); setShowForm(true); }}>
            + Add Customer
          </Button>
        }
      />

      <div className="relative w-full max-w-xl mb-5">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <Input
          type="text"
          placeholder="Enter Name, Mobile number or Email"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="pl-9"
        />
      </div>

      {showForm && (
        <Card className="mb-6">
          <CardBody>
            <h3 className="font-bold mb-4">{editing ? "Edit Customer" : "New Customer"}</h3>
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
              <Field><Input placeholder="Tax number / GST TIN" value={form.gstTin} onChange={(e) => setForm({ ...form, gstTin: e.target.value })} /></Field>
              <Field><Input placeholder="Date of birth" type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} /></Field>
              <Field>
                <Input type="number" placeholder="Credit Limit" value={form.creditLimit || ""}
                  onChange={(e) => setForm({ ...form, creditLimit: Number(e.target.value) })} />
              </Field>
              <Field>
                <Input type="number" placeholder="Credit term (days)" value={form.creditTermDays || ""}
                  onChange={(e) => setForm({ ...form, creditTermDays: Number(e.target.value) })} />
              </Field>
              <Field>
                <Input type="number" placeholder="Loyalty Points" value={form.loyaltyPoints || ""}
                  onChange={(e) => setForm({ ...form, loyaltyPoints: Number(e.target.value) })} />
              </Field>
              <Field><Input placeholder="Tags (comma separated)" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} /></Field>
              <Field><Input placeholder="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={handleSave}>{editing ? "Update" : "Save"}</Button>
              <Button variant="secondary" onClick={() => { setShowForm(false); setEditing(null); resetForm(); }}>Cancel</Button>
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
                <Th>Mobile</Th>
                <Th>Email</Th>
                <Th>Credit Limit</Th>
                <Th>Outstanding</Th>
                <Th>Points</Th>
                <Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {pageData.map((c) => (
                <Tr key={c.id} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/30" onClick={() => setSelectedId(c.id)}>
                  <Td className="font-medium">
                    <div className="flex items-center gap-2.5">
                      <span className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center text-sm font-semibold shrink-0">
                        {c.name.charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-slate-800 dark:text-slate-100">{c.name}</p>
                        {c.tags && <p className="text-[11px] text-slate-400 truncate">{c.tags}</p>}
                      </div>
                    </div>
                  </Td>
                  <Td className="text-slate-500">{c.phone || "—"}</Td>
                  <Td className="text-slate-500">{c.email || "—"}</Td>
                  <Td>{formatCurrency(c.creditLimit)}</Td>
                  <Td>
                    <Badge variant={c.outstandingBalance > 0 ? "warning" : "success"}>
                      {formatCurrency(c.outstandingBalance)}
                    </Badge>
                  </Td>
                  <Td><span className="font-semibold text-sales">{c.loyaltyPoints ?? 0}</span></Td>
                  <Td className="space-x-2" onClick={(e) => e.stopPropagation()}>
                    <Link href={`/customers/${c.id}`} className="text-xs font-medium text-slate-500 hover:text-sales">Open</Link>
                    <Button variant="ghost" size="sm" className="text-sales hover:text-sales" onClick={() => handleEdit(c)}>Edit</Button>
                    <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-800" onClick={() => handleDelete(c.id)}>Delete</Button>
                  </Td>
                </Tr>
              ))}
              {filtered.length === 0 && (
                <Tr><Td colSpan={7}><EmptyState icon={<Users className="w-8 h-8" />} title="No customers found" /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>

      <div className="flex items-center justify-between mt-4">
        <button onClick={() => {
          const header = "Name,Phone,Email,Tax TIN,Credit Limit,Outstanding,Loyalty Points,Tags\n";
          const rows = customers.map((c) => `"${c.name}","${c.phone || ""}","${c.email || ""}","${c.gstTin || ""}",${c.creditLimit},${c.outstandingBalance},${c.loyaltyPoints},"${c.tags || ""}"`).join("\n");
          const blob = new Blob(["\uFEFF" + header + rows], { type: "text/csv;charset=utf-8;" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a"); a.href = url; a.download = "customers-export.csv"; a.click();
          URL.revokeObjectURL(url);
        }} className="text-green-600 hover:text-green-800 text-sm font-medium"><FileSpreadsheet className="w-4 h-4 inline-block" /> Export CSV</button>
        <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} totalItems={filtered.length} />
      </div>

      <Drawer open={!!selectedId} onClose={() => setSelectedId(null)} className="max-w-4xl">
        {selectedId && (
          <CustomerView
            customerId={selectedId}
            onClose={() => setSelectedId(null)}
            onUpdated={load}
          />
        )}
      </Drawer>
    </div>
  );
}
