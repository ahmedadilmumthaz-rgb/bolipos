"use client";

import { useEffect, useState } from "react";
import { Lock, Store } from "lucide-react";

import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {useAuth} from "@/store/auth";
import {
  Button, Card, CardBody, Badge, Input, Select, Label, EmptyState,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";

interface Outlet {
  id: string; code?: string; name: string; type: string; address?: string; phone?: string; isActive: boolean; createdAt: string;
}

const OUTLET_TYPES = ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"];

export default function OutletsPage() {
  const {toast} = useToast();
  const user = useAuth((s) => s.user);
  const tenant = useAuth((s) => s.tenant);
  const maxOutlets = tenant?.assignedPlan?.maxOutlets ?? null;
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Outlet | null>(null);
  const [form, setForm] = useState({ name: "", type: "retail", address: "", phone: "" });

  const atLimit = maxOutlets !== null && outlets.length >= maxOutlets;

  const fetchOutlets = () => {
    api.get<Outlet[]>("/outlets").then(setOutlets).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchOutlets(); }, []);

  const resetForm = () => setForm({ name: "", type: "retail", address: "", phone: "" });

  const handleSave = async () => {
    if (!form.name.trim()) { toast("Name is required", "error"); return; }
    try {
      if (editing) {
        await api.put(`/outlets/${editing.id}`, form);
        toast("Outlet updated!", "success");
      } else {
        await api.post("/outlets", form);
        toast("Outlet created!", "success");
      }
      setShowForm(false);
      setEditing(null);
      fetchOutlets();
    } catch (err: any) {
      toast(err?.message || "Failed to save", "error");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this outlet?")) return;
    try { await api.delete(`/outlets/${id}`); toast("Deleted!", "success"); fetchOutlets(); }
    catch { toast("Failed to delete", "error"); }
  };

  if (user?.outletId) {
    return (
      <div className="text-center py-20">
        <p className="text-5xl mb-4"><Lock className="w-4 h-4 inline-block" /></p>
        <p className="text-lg font-medium text-slate-600">Outlet management is restricted</p>
        <p className="text-sm text-slate-400 mt-1">Your access is scoped to your assigned outlet. Contact a manager to make changes.</p>
      </div>
    );
  }

  if (loading) return <p className="text-slate-500">Loading outlets...</p>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Outlets</h2>
          {maxOutlets !== null && (
            <p className="text-sm text-slate-500 mt-1">
              Used <span className={`font-semibold ${atLimit ? "text-red-500" : "text-slate-700"}`}>{outlets.length}</span> of {maxOutlets} allowed
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {atLimit && <p className="text-xs text-red-500">Outlet limit reached for your plan</p>}
          <Button
            onClick={() => { setEditing(null); resetForm(); setShowForm(true); }}
            disabled={atLimit}
            title={atLimit ? "Upgrade your plan to add more outlets" : undefined}
          >+ Add Outlet</Button>
        </div>
      </div>

      {showForm && (
        <Card className="mb-6 max-w-lg">
          <CardBody>
            <h3 className="text-lg font-bold mb-4">{editing ? "Edit" : "New"} Outlet</h3>
            <div className="space-y-4">
              <div>
                <Label>Name *</Label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <Label>Type</Label>
                <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  {OUTLET_TYPES.map((t) => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}
                </Select>
              </div>
              <div>
                <Label>Address</Label>
                <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
              </div>
              <div>
                <Label>Phone</Label>
                <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </div>
            <div className="flex gap-2 mt-5">
              <Button onClick={handleSave}>Save</Button>
              <Button variant="secondary" onClick={() => { setShowForm(false); setEditing(null); }}>Cancel</Button>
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
                <Th>Code</Th>
                <Th>Type</Th>
                <Th className="hidden md:table-cell">Address</Th>
                <Th className="hidden md:table-cell">Phone</Th>
                <Th>Status</Th>
                <Th>Created</Th>
                <Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {outlets.map((o) => (
                <Tr key={o.id}>
                  <Td className="font-medium">{o.name}</Td>
                  <Td><Badge variant="info" className="font-mono">{o.code || "—"}</Badge></Td>
                  <Td className="capitalize">{o.type}</Td>
                  <Td className="text-slate-500 hidden md:table-cell">{o.address || "—"}</Td>
                  <Td className="text-slate-500 hidden md:table-cell">{o.phone || "—"}</Td>
                  <Td><Badge variant={o.isActive ? "success" : "danger"}>{o.isActive ? "Active" : "Inactive"}</Badge></Td>
                  <Td className="text-slate-500">{new Date(o.createdAt).toLocaleDateString()}</Td>
                  <Td className="space-x-2">
                    <Button variant="ghost" size="sm" className="text-sales hover:text-sales"
                      onClick={() => { setEditing(o); setForm({ name: o.name, type: o.type, address: o.address || "", phone: o.phone || "" }); setShowForm(true); }}>
                      Edit
                    </Button>
                    <Button variant="ghost" size="sm" className="text-red-500 hover:text-red-700"
                      onClick={() => handleDelete(o.id)}>
                      Delete
                    </Button>
                  </Td>
                </Tr>
              ))}
              {outlets.length === 0 && (
                <Tr><Td colSpan={8}><EmptyState icon={<Store className="w-8 h-8" />} title="No outlets yet" description="Add your first outlet." /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>
    </div>
  );
}
