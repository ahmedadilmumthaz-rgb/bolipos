"use client";

import { useEffect, useState } from "react";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import Toggle from "@/components/Toggle";
import { Button, Card, CardBody, CardTitle, Label, Input, EmptyState } from "@/components/ui";

const ALL_MODULE_OPTIONS = [
  { key: "pos", label: "POS" },
  { key: "inventory", label: "Inventory" },
  { key: "customers", label: "CRM" },
  { key: "payments", label: "Payments" },
  { key: "reporting", label: "Reporting" },
  { key: "loyalty", label: "Loyalty" },
  { key: "purchasing", label: "Purchasing" },
  { key: "accounting", label: "Accounting" },
  { key: "kitchen", label: "Kitchen Display" },
  { key: "reservations", label: "Reservations" },
  { key: "delivery", label: "Delivery" },
  { key: "crm", label: "CRM Dashboard" },
];

export default function AdminPlansPage() {
  const {toast} = useToast();
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState({ name: "", maxUsers: 5, maxOutlets: 1, modules: [] as string[], monthlyPrice: 0 });
  const [saving, setSaving] = useState(false);

  const fetchPlans = () => {
    api.get<any[]>("/platform/plans").then(setPlans).catch(() => {}).finally(() => setLoading(false));
  };
  useEffect(() => { fetchPlans(); }, []);

  const openNew = () => { setEditing(null); setForm({ name: "", maxUsers: 5, maxOutlets: 1, modules: [], monthlyPrice: 0 }); setShowForm(true); };
  const openEdit = (p: any) => { setEditing(p); setForm({ name: p.name, maxUsers: p.maxUsers, maxOutlets: p.maxOutlets, modules: p.modules || [], monthlyPrice: p.monthlyPrice }); setShowForm(true); };

  const handleSave = async () => {
    if (!form.name.trim()) { toast("Name is required", "error"); return; }
    setSaving(true);
    try {
      if (editing) { await api.put(`/platform/plans/${editing.id}`, form); toast("Updated!", "success"); }
      else { await api.post("/platform/plans", form); toast("Created!", "success"); }
      setShowForm(false); fetchPlans();
    } catch { toast("Failed to save", "error"); }
    setSaving(false);
  };

  const handleDelete = async (p: any) => {
    if (!confirm(`Delete plan "${p.name}"? Tenants will be unlinked.`)) return;
    try { await api.delete(`/platform/plans/${p.id}`); toast("Deleted!", "success"); fetchPlans(); } catch { toast("Failed", "error"); }
  };

  if (loading) return <p className="text-slate-500 dark:text-slate-400">Loading plans...</p>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold dark:text-slate-100">Plans</h1>
        <Button onClick={openNew}>+ New Plan</Button>
      </div>

      {showForm && (
        <Card className="mb-6 max-w-lg">
          <CardBody>
            <CardTitle className="mb-4 p-0">{editing ? "Edit" : "New"} Plan</CardTitle>
            <div className="space-y-4">
              <div><Label>Name *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="grid grid-cols-3 gap-3">
                <div><Label>Max Users</Label><Input type="number" value={form.maxUsers} onChange={(e) => setForm({ ...form, maxUsers: Number(e.target.value) })} /></div>
                <div><Label>Max Outlets</Label><Input type="number" value={form.maxOutlets} onChange={(e) => setForm({ ...form, maxOutlets: Number(e.target.value) })} /></div>
                <div><Label>Price/mo</Label><Input type="number" value={form.monthlyPrice} onChange={(e) => setForm({ ...form, monthlyPrice: Number(e.target.value) })} /></div>
              </div>
              <div>
                <Label>Modules</Label>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  {ALL_MODULE_OPTIONS.map((m) => {
                    const enabled = form.modules.includes(m.key);
                    return (
                      <div key={m.key} className={`flex items-center justify-between gap-4 px-4 py-3 rounded-xl text-sm ${enabled ? "bg-sales-light text-sales border border-sales/20 dark:bg-sales/15 dark:text-sales dark:border-sales/40" : "bg-slate-50 text-slate-700 border border-slate-200 dark:bg-slate-700/40 dark:text-slate-300 dark:border-slate-600"}`}>
                        <span className="flex-1 min-w-0">{m.label}</span>
                        <Toggle enabled={enabled} label={m.label} onChange={() => setForm({ ...form, modules: enabled ? form.modules.filter((k) => k !== m.key) : [...form.modules, m.key] })} />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="flex gap-2 mt-5">
              <Button onClick={handleSave} loading={saving}>{saving ? "Saving..." : "Save"}</Button>
              <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid gap-4">
        {plans.map((p) => (
          <Card key={p.id}>
            <CardBody>
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-lg font-bold dark:text-slate-100">{p.name}</h3>
                  <p className="text-sm text-slate-500 mt-1 dark:text-slate-400">
                    MVR {p.monthlyPrice}/mo · {p.maxUsers === 999 ? "Unlimited" : p.maxUsers} users · {p.maxOutlets === 999 ? "Unlimited" : p.maxOutlets} outlets
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => openEdit(p)}>Edit</Button>
                  <Button variant="danger-soft" size="sm" onClick={() => handleDelete(p)}>Delete</Button>
                </div>
              </div>
              <div className="flex gap-1.5 mt-3 flex-wrap">
                {(p.modules || []).map((m: string) => (
                  <span key={m} className="px-2 py-0.5 bg-sales-light text-sales text-xs rounded-lg dark:bg-sales/25 dark:text-sales">{m}</span>
                ))}
              </div>
            </CardBody>
          </Card>
        ))}
        {plans.length === 0 && <EmptyState title="No plans defined." className="py-10" />}
      </div>
    </div>
  );
}
