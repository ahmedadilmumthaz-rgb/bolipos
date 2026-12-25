"use client";

import { useEffect, useState } from "react";
import { Check, FolderOpen, X } from "lucide-react";

import Link from "next/link";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import { Button, Card, CardBody, Input, Select, Textarea, Label, EmptyState, Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td } from "@/components/ui";

interface AssetCategory {
  id: string; code: string; name: string; description?: string;
  defaultUsefulLifeYears?: number; defaultDepreciationMethod?: string;
  miraAssetClass?: string; capitalAllowanceRate?: number; isActive: boolean;
}

const MIRA_LABELS: Record<string, string> = {
  building: "Building (4%)", furniture: "Furniture (10%)",
  motor_vehicle: "Motor Vehicle (20%)", office_equipment: "Office Equipment (20%)",
  computer_software: "Computer & Software (33.33%)", other: "Other (10%)",
};

export default function AssetCategoriesPage() {
  const {toast} = useToast();
  const [cats, setCats] = useState<AssetCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AssetCategory | null>(null);
  const [form, setForm] = useState({ code: "", name: "", description: "", defaultUsefulLifeYears: 5, defaultDepreciationMethod: "straight-line", miraAssetClass: "", capitalAllowanceRate: 0 });

  const fetchData = () => {
    api.get<AssetCategory[]>("/asset-categories").then(setCats).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchData(); }, []);

  const openNew = () => { setEditing(null); setForm({ code: "", name: "", description: "", defaultUsefulLifeYears: 5, defaultDepreciationMethod: "straight-line", miraAssetClass: "", capitalAllowanceRate: 0 }); setShowForm(true); };
  const openEdit = (c: AssetCategory) => { setEditing(c); setForm({ code: c.code, name: c.name, description: c.description || "", defaultUsefulLifeYears: c.defaultUsefulLifeYears || 5, defaultDepreciationMethod: c.defaultDepreciationMethod || "straight-line", miraAssetClass: c.miraAssetClass || "", capitalAllowanceRate: c.capitalAllowanceRate || 0 }); setShowForm(true); };

  const handleSave = async () => {
    if (!form.code.trim() || !form.name.trim()) { toast("Code and name are required", "error"); return; }
    try {
      if (editing) { await api.put(`/asset-categories/${editing.id}`, form); toast("Updated!", "success"); }
      else { await api.post("/asset-categories", form); toast("Created!", "success"); }
      setShowForm(false); fetchData();
    } catch { toast("Failed to save", "error"); }
  };

  const handleDelete = async (c: AssetCategory) => {
    if (!confirm(`Delete category "${c.name}"?`)) return;
    try { await api.delete(`/asset-categories/${c.id}`); toast("Deleted!", "success"); fetchData(); } catch { toast("Failed", "error"); }
  };

  if (loading) return <p className="text-slate-500 dark:text-slate-400">Loading...</p>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Asset Categories</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Manage asset categories with MIRA rates and accounting defaults</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" asChild><Link href="/fixed-assets">&larr; Back to Assets</Link></Button>
          <Button onClick={openNew}>+ Add Category</Button>
        </div>
      </div>

      {showForm && (
        <Card className="mb-6">
          <CardBody>
            <h3 className="text-lg font-bold mb-4 dark:text-slate-100">{editing ? "Edit" : "Add"} Category</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div><Label>Code *</Label><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
              <div><Label>Name *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><Label>Default Useful Life (yrs)</Label><Input type="number" value={form.defaultUsefulLifeYears || ""} onChange={(e) => setForm({ ...form, defaultUsefulLifeYears: Number(e.target.value) })} /></div>
              <div><Label>MIRA Asset Class</Label>
                <Select value={form.miraAssetClass} onChange={(e) => setForm({ ...form, miraAssetClass: e.target.value })}>
                  <option value="">None</option>
                  {Object.entries(MIRA_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </div>
              <div><Label>Capital Allowance Rate (%)</Label><Input type="number" step="0.01" value={form.capitalAllowanceRate || ""} onChange={(e) => setForm({ ...form, capitalAllowanceRate: Number(e.target.value) })} /></div>
              <div><Label>Depreciation Method</Label>
                <Select value={form.defaultDepreciationMethod} onChange={(e) => setForm({ ...form, defaultDepreciationMethod: e.target.value })}>
                  <option value="straight-line">Straight Line</option>
                  <option value="declining">Declining Balance</option>
                </Select>
              </div>
              <div className="md:col-span-3"><Label>Description</Label><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} /></div>
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={handleSave}>Save</Button>
              <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Table */}
      <TableContainer>
        <TableScroll>
          <Table className="min-w-[700px]">
            <THead>
              <Tr>
                <Th>Code</Th><Th>Name</Th><Th>Life (yrs)</Th>
                <Th>MIRA Class</Th><Th>Rate</Th><Th>Method</Th><Th>Active</Th><Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {cats.map((c) => (
                <Tr key={c.id}>
                  <Td className="font-mono text-xs">{c.code}</Td>
                  <Td className="font-medium">{c.name}</Td>
                  <Td className="text-slate-500 dark:text-slate-400">{c.defaultUsefulLifeYears || "—"}</Td>
                  <Td className="text-slate-500 dark:text-slate-400">{c.miraAssetClass ? MIRA_LABELS[c.miraAssetClass] || c.miraAssetClass : "—"}</Td>
                  <Td>{c.capitalAllowanceRate ? `${c.capitalAllowanceRate}%` : "—"}</Td>
                  <Td className="text-slate-500 dark:text-slate-400 text-sm">{c.defaultDepreciationMethod?.replace("-", " ") || "—"}</Td>
                  <Td>{c.isActive ? <Check className="w-4 h-4 inline" /> : <X className="w-4 h-4 inline" />}</Td>
                  <Td className="space-x-2 whitespace-nowrap">
                    <Button variant="ghost" size="sm" className="text-sales hover:text-sales dark:text-sales dark:hover:text-sales" onClick={() => openEdit(c)}>Edit</Button>
                    <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300" onClick={() => handleDelete(c)}>Delete</Button>
                  </Td>
                </Tr>
              ))}
              {cats.length === 0 && (
                <Tr><Td colSpan={8}><EmptyState icon={<FolderOpen className="w-8 h-8" />} title="No categories yet" /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>
    </div>
  );
}
