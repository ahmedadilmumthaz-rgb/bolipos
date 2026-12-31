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

const emptyCustomerForm = () => ({
  name: "", phone: "", email: "", address: "", gstTin: "", dateOfBirth: "", groupId: "",
  creditLimit: "", creditTermDays: "30", loyaltyPoints: "", tags: "", notes: "",
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CustomersPage() {
  const { toast } = useToast();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState(emptyCustomerForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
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

  const resetForm = () => { setForm(emptyCustomerForm()); setErrors({}); };

  const validateForm = () => {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = "Name is required";
    const email = form.email.trim();
    if (email && !EMAIL_RE.test(email)) e.email = "Enter a valid email address";
    const creditLimit = Number(form.creditLimit);
    if (form.creditLimit.trim() !== "" && (!Number.isFinite(creditLimit) || creditLimit < 0)) e.creditLimit = "Enter a valid credit limit";
    const termRaw = form.creditTermDays.trim();
    const creditTermDays = termRaw === "" ? 30 : Number(termRaw);
    if (!Number.isInteger(creditTermDays) || creditTermDays < 0) e.creditTermDays = "Enter whole days (0 or more)";
    const pointsRaw = form.loyaltyPoints.trim();
    const loyaltyPoints = pointsRaw === "" ? 0 : Number(pointsRaw);
    if (!Number.isInteger(loyaltyPoints) || loyaltyPoints < 0) e.loyaltyPoints = "Enter whole points (0 or more)";
    return e;
  };

  const handleSave = async () => {
    const validation = validateForm();
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;
    setSaving(true);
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
        creditTermDays: form.creditTermDays.trim() === "" ? 30 : Number(form.creditTermDays),
        loyaltyPoints: form.loyaltyPoints.trim() === "" ? 0 : Number(form.loyaltyPoints),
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
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (customer: Customer) => {
    setEditing(customer);
    setErrors({});
    setForm({
      name: customer.name,
      phone: customer.phone || "",
      email: customer.email || "",
      address: customer.address || "",
      gstTin: customer.gstTin || "",
      dateOfBirth: customer.dateOfBirth ? new Date(customer.dateOfBirth).toISOString().slice(0, 10) : "",
      groupId: customer.groupId || "",
      creditLimit: String(customer.creditLimit ?? ""),
      creditTermDays: String(customer.creditTermDays ?? 30),
      loyaltyPoints: String(customer.loyaltyPoints ?? ""),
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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <Field label="Name" required error={errors.name} className="mb-0">
                <Input placeholder="Customer name" value={form.name} error={!!errors.name}
                  onChange={(e) => { setForm({ ...form, name: e.target.value }); if (errors.name) setErrors({ ...errors, name: "" }); }} />
              </Field>
              <Field label="Phone" error={errors.phone} className="mb-0">
                <Input type="tel" placeholder="Mobile number" value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </Field>
              <Field label="Email" error={errors.email} className="mb-0">
                <Input type="email" placeholder="name@example.com" value={form.email} error={!!errors.email}
                  onChange={(e) => { setForm({ ...form, email: e.target.value }); if (errors.email) setErrors({ ...errors, email: "" }); }} />
              </Field>
              <Field label="Address" className="mb-0">
                <Input placeholder="Street, city, atoll" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </Field>
              <Field label="Customer group" className="mb-0">
                <Select value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })}>
                  <option value="">No group / Standard</option>
                  {custGroups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.discountPct}% off)</option>)}
                </Select>
              </Field>
              <Field label="Tax number / GST TIN" className="mb-0">
                <Input placeholder="Optional" value={form.gstTin} onChange={(e) => setForm({ ...form, gstTin: e.target.value })} />
              </Field>
              <Field label="Date of birth" className="mb-0">
                <Input type="date" max={new Date().toISOString().slice(0, 10)} value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} />
              </Field>
              <Field label="Credit limit" error={errors.creditLimit} className="mb-0">
                <Input type="number" min={0} step="0.01" placeholder="0.00" value={form.creditLimit}
                  onChange={(e) => { setForm({ ...form, creditLimit: e.target.value }); if (errors.creditLimit) setErrors({ ...errors, creditLimit: "" }); }} />
              </Field>
              <Field label="Credit term (days)" error={errors.creditTermDays} className="mb-0">
                <Input type="number" min={0} step={1} placeholder="30" value={form.creditTermDays}
                  onChange={(e) => { setForm({ ...form, creditTermDays: e.target.value }); if (errors.creditTermDays) setErrors({ ...errors, creditTermDays: "" }); }} />
              </Field>
              <Field label="Loyalty points" error={errors.loyaltyPoints} className="mb-0">
                <Input type="number" min={0} step={1} placeholder="0" value={form.loyaltyPoints}
                  onChange={(e) => { setForm({ ...form, loyaltyPoints: e.target.value }); if (errors.loyaltyPoints) setErrors({ ...errors, loyaltyPoints: "" }); }} />
              </Field>
              <Field label="Tags (comma separated)" className="mb-0">
                <Input placeholder="e.g. wholesale, VIP" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} />
              </Field>
              <Field label="Notes" className="mb-0">
                <Input placeholder="Optional notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </Field>
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={handleSave} loading={saving} disabled={saving}>{editing ? "Update" : "Save"}</Button>
              <Button variant="secondary" disabled={saving} onClick={() => { setShowForm(false); setEditing(null); resetForm(); }}>Cancel</Button>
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
