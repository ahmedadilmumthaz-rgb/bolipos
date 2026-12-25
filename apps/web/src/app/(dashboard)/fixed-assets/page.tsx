"use client";

import { useEffect, useState } from "react";
import { Building2, ClipboardList, FileSpreadsheet, Package, Sparkles, Wrench } from "lucide-react";

import Link from "next/link";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import { InsightCard, type Insight } from "@/app/(dashboard)/analytics/_components/AiInsightsTab";
import { Button, Card, CardBody, Badge, statusVariant, Input, Select, Label, EmptyState, Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td, StatCard, CardHeader, CardTitle } from "@/components/ui";

interface AssetCategory {
  id: string; code: string; name: string;
  miraAssetClass?: string; capitalAllowanceRate?: number;
}

interface AssetDashboard {
  generatedAt: string;
  summary: {
    totalAssets: number; totalCost: number; totalNBV: number;
    depreciationThisYear: number; maintenanceThisYear: number;
    assetsDueService: number; warrantiesExpiring: number;
  };
  serviceDue: { id: string; assetCode: string; name: string; lastService: string }[];
  warrantiesExpiring: { id: string; assetCode: string; name: string; warrantyExpiry: string; daysLeft: number }[];
  insights: Insight[];
}

interface FixedAsset {
  id: string; assetCode: string; assetTag?: string; name: string; description?: string;
  purchaseDate: string; cost: number; salvageValue: number; usefulLifeYears: number;
  depreciationMethod: string; status: string; location?: string; department?: string;
  accountingNetBookValue: number; taxWrittenDownValue?: number;
  category?: { id: string; name: string; code: string } | null;
  createdAt: string;
}

export default function FixedAssetsPage() {
  const {toast} = useToast();
  const [assets, setAssets] = useState<FixedAsset[]>([]);
  const [categories, setCategories] = useState<AssetCategory[]>([]);
  const [dashboard, setDashboard] = useState<AssetDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<FixedAsset | null>(null);
  const [form, setForm] = useState({
    name: "", assetTag: "", description: "", categoryId: "", purchaseDate: "",
    supplierName: "", invoiceRef: "", location: "", department: "",
    cost: 0, salvageValue: 0, usefulLifeYears: 3, depreciationMethod: "straight-line",
    miraAssetClass: "", capitalAllowanceRate: 0, lowValueImmediateDeduction: false,
  });
  const [saving, setSaving] = useState(false);

  const fetchData = () => {
    Promise.all([
      api.get<FixedAsset[]>("/fixed-assets"),
      api.get<AssetCategory[]>("/asset-categories"),
      api.get<AssetDashboard>("/fixed-assets/dashboard"),
    ]).then(([a, c, d]) => { setAssets(a); setCategories(c); setDashboard(d); }).catch(() => {}).finally(() => setLoading(false));
  };

  useEffect(() => { fetchData(); }, []);

  const filtered = assets.filter((a) => {
    if (statusFilter && a.status !== statusFilter) return false;
    if (categoryFilter && a.category?.id !== categoryFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      if (!a.name.toLowerCase().includes(q) && !a.assetCode.toLowerCase().includes(q) && !a.assetTag?.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const openNew = () => {
    setEditing(null);
    setForm({ name: "", assetTag: "", description: "", categoryId: "", purchaseDate: "", supplierName: "", invoiceRef: "", location: "", department: "", cost: 0, salvageValue: 0, usefulLifeYears: 3, depreciationMethod: "straight-line", miraAssetClass: "", capitalAllowanceRate: 0, lowValueImmediateDeduction: false });
    setShowForm(true);
  };

  const openEdit = (a: FixedAsset) => {
    setEditing(a);
    setForm({
      name: a.name, assetTag: a.assetTag || "", description: a.description || "",
      categoryId: a.category?.id || "", purchaseDate: a.purchaseDate?.slice(0, 10) || "",
      supplierName: (a as any).supplierName || "", invoiceRef: (a as any).invoiceRef || "",
      location: a.location || "", department: a.department || "",
      cost: a.cost, salvageValue: a.salvageValue, usefulLifeYears: a.usefulLifeYears,
      depreciationMethod: a.depreciationMethod,
      miraAssetClass: (a as any).miraAssetClass || "", capitalAllowanceRate: (a as any).capitalAllowanceRate || 0,
      lowValueImmediateDeduction: (a as any).lowValueImmediateDeduction || false,
    });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) { toast("Name is required", "error"); return; }
    setSaving(true);
    try {
      const data = { ...form, purchaseDate: form.purchaseDate ? new Date(form.purchaseDate) : undefined };
      if (editing) {
        await api.put(`/fixed-assets/${editing.id}`, data);
        toast("Updated!", "success");
      } else {
        await api.post("/fixed-assets", data);
        toast("Created!", "success");
      }
      setShowForm(false);
      fetchData();
    } catch { toast("Failed to save", "error"); }
    setSaving(false);
  };

  const handleDelete = async (a: FixedAsset) => {
    if (!confirm(`Delete "${a.name}"?`)) return;
    try { await api.delete(`/fixed-assets/${a.id}`); toast("Deleted!", "success"); fetchData(); } catch { toast("Failed", "error"); }
  };

  const miraRates: Record<string, number> = {
    building: 4, furniture: 10, motor_vehicle: 20, office_equipment: 20, computer_software: 33.33, other: 10,
  };

  if (loading) return <p className="text-slate-500 dark:text-slate-400">Loading...</p>;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Fixed Assets</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Register and manage your business assets for accounting and MIRA compliance</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="secondary" asChild><Link href="/fixed-assets/categories">Categories</Link></Button>
          <Button variant="outline" asChild><Link href="/fixed-assets/report"><ClipboardList className="w-4 h-4 inline-block" /> Report</Link></Button>
          <Button variant="success" onClick={async () => {
            if (!confirm("Run monthly depreciation for all active assets?")) return;
            try { const r = await api.post<{ processed: number; skipped: number; errors: number }>("/fixed-assets/batch-depreciate", {}); toast(`Depreciation: ${r.processed} processed, ${r.skipped} skipped`, "success"); fetchData(); } catch { toast("Failed", "error"); }
          }}>Run Depreciation</Button>
          <Button variant="warning" onClick={async () => {
            const year = prompt("Enter tax year:", String(new Date().getFullYear()));
            if (!year) return;
            try { const r = await api.post<{ processed: number; skipped: number; errors: number }>("/fixed-assets/batch-allowance", { taxYear: parseInt(year) }); toast(`Allowance: ${r.processed} generated, ${r.skipped} skipped`, "success"); fetchData(); } catch { toast("Failed", "error"); }
          }}>Generate Allowance</Button>
          <Button variant="outline" asChild className="text-sales border-sales hover:bg-sales-light dark:border-sales dark:text-sales dark:hover:bg-sales/20">
            <a href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/fixed-assets/export/xlsx${statusFilter ? `?status=${statusFilter}` : ""}`}><FileSpreadsheet className="w-4 h-4 inline-block" /> XLSX</a>
          </Button>
          <Button variant="outline" asChild className="text-green-600 border-green-600 hover:bg-green-50 dark:border-green-500 dark:text-green-400 dark:hover:bg-green-950/40">
            <a href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/fixed-assets/export/csv${statusFilter ? `?status=${statusFilter}` : ""}`}><FileSpreadsheet className="w-4 h-4 inline-block" /> CSV</a>
          </Button>
          <Button onClick={openNew}>+ Add Asset</Button>
        </div>
      </div>

      {/* Dashboard */}
      {dashboard && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <StatCard label="Active assets" value={dashboard.summary.totalAssets} icon={<Building2 className="w-4 h-4" />} />
            <StatCard label="Current book value" value={`MVR ${dashboard.summary.totalNBV.toLocaleString()}`} icon={<Package className="w-4 h-4" />} />
            <StatCard label="Depreciation this year" value={`MVR ${dashboard.summary.depreciationThisYear.toLocaleString()}`} icon={<Wrench className="w-4 h-4" />} />
            <StatCard label="Warranties expiring" value={dashboard.summary.warrantiesExpiring} icon={<Wrench className="w-4 h-4" />} variant={dashboard.summary.warrantiesExpiring > 0 ? "warning" : "default"} />
          </div>

          {dashboard.insights.length > 0 && (
            <Card className="mb-6">
              <CardHeader><CardTitle><Sparkles className="w-4 h-4 inline mr-1 text-sales" /> AI Asset Advisor</CardTitle></CardHeader>
              <CardBody>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {dashboard.insights.map((insight) => <InsightCard key={insight.id} insight={insight} />)}
                </div>
              </CardBody>
            </Card>
          )}
        </>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Input type="text" placeholder="Search by name, code, or tag..." value={search} onChange={(e) => setSearch(e.target.value)}
          className="flex-1 min-w-[200px]" />
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-auto min-w-[140px]">
          <option value="">All Status</option>
          <option value="active">Active</option>
          <option value="disposed">Disposed</option>
          <option value="fully_expensed">Fully Expensed</option>
        </Select>
        <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="w-auto min-w-[180px]">
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </div>

      {/* Form */}
      {showForm && (
        <Card className="mb-6">
          <CardBody>
            <h3 className="text-lg font-bold mb-4 dark:text-slate-100">{editing ? "Edit" : "Add"} Fixed Asset</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div><Label>Name *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><Label>Asset Tag</Label><Input value={form.assetTag} onChange={(e) => setForm({ ...form, assetTag: e.target.value })} /></div>
              <div><Label>Category</Label>
                <Select value={form.categoryId} onChange={(e) => {
                  const cat = categories.find(c => c.id === e.target.value);
                  setForm({ ...form, categoryId: e.target.value, miraAssetClass: cat?.miraAssetClass || "", capitalAllowanceRate: cat?.capitalAllowanceRate || 0 });
                }}>
                  <option value="">Select category</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </div>
              <div><Label>Purchase Date</Label><Input type="date" value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} /></div>
              <div><Label>Cost (MVR)</Label><Input type="number" value={form.cost || ""} onChange={(e) => setForm({ ...form, cost: Number(e.target.value) })} /></div>
              <div><Label>Salvage Value</Label><Input type="number" value={form.salvageValue || ""} onChange={(e) => setForm({ ...form, salvageValue: Number(e.target.value) })} /></div>
              <div><Label>Useful Life (Years)</Label><Input type="number" value={form.usefulLifeYears || ""} onChange={(e) => setForm({ ...form, usefulLifeYears: Number(e.target.value) })} /></div>
              <div><Label>Supplier</Label><Input value={form.supplierName} onChange={(e) => setForm({ ...form, supplierName: e.target.value })} /></div>
              <div><Label>Invoice Ref</Label><Input value={form.invoiceRef} onChange={(e) => setForm({ ...form, invoiceRef: e.target.value })} /></div>
              <div><Label>Location</Label><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div>
              <div><Label>Department</Label><Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></div>
              <div><Label>MIRA Asset Class</Label>
                <Select value={form.miraAssetClass} onChange={(e) => setForm({ ...form, miraAssetClass: e.target.value, capitalAllowanceRate: miraRates[e.target.value] || 0 })}>
                  <option value="">Select class</option>
                  <option value="building">Building (4%)</option>
                  <option value="furniture">Furniture & Fittings (10%)</option>
                  <option value="motor_vehicle">Motor Vehicles (20%)</option>
                  <option value="office_equipment">Office Equipment (20%)</option>
                  <option value="computer_software">Computer & Software (33.33%)</option>
                  <option value="other">Other (10%)</option>
                </Select>
              </div>
              <div><Label>Capital Allowance Rate (%)</Label><Input type="number" step="0.01" value={form.capitalAllowanceRate || ""} onChange={(e) => setForm({ ...form, capitalAllowanceRate: Number(e.target.value) })} /></div>
            </div>
            <div className="mt-4 flex items-center gap-6">
              <label className="flex items-center gap-2 text-sm cursor-pointer dark:text-slate-200">
                <input type="checkbox" checked={form.lowValueImmediateDeduction} onChange={(e) => setForm({ ...form, lowValueImmediateDeduction: e.target.checked })}
                  className="w-4 h-4 accent-sales" />
                Immediate deduction (low-value asset)
              </label>
              {form.cost <= 5000 && form.cost > 0 && !form.lowValueImmediateDeduction && (
                <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">This asset may qualify for immediate deduction (MVR {form.cost.toFixed(0)} ≤ 5,000)</span>
              )}
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={handleSave} disabled={saving}>{saving ? "Saving..." : "Save"}</Button>
              <Button variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Table */}
      <TableContainer>
        <TableScroll>
          <Table>
            <THead>
              <Tr>
                <Th>Code</Th>
                <Th>Name</Th>
                <Th>Category</Th>
                <Th>Purchase Date</Th>
                <Th>Cost</Th>
                <Th>Accum Dep</Th>
                <Th>NBV</Th>
                <Th>Status</Th>
                <Th>Actions</Th>
              </Tr>
            </THead>
            <TBody>
              {filtered.map((a) => (
                <Tr key={a.id}>
                  <Td className="font-mono text-xs">{a.assetCode}</Td>
                  <Td className="font-medium">
                    <Link href={`/fixed-assets/${a.id}`} className="text-sales hover:text-sales dark:text-sales dark:hover:text-sales">{a.name}</Link>
                  </Td>
                  <Td className="text-slate-500 dark:text-slate-400 text-sm">{a.category?.name || "—"}</Td>
                  <Td className="text-sm">{a.purchaseDate ? new Date(a.purchaseDate).toLocaleDateString() : "—"}</Td>
                  <Td>MVR {a.cost.toFixed(2)}</Td>
                  <Td className="text-slate-500 dark:text-slate-400">MVR {(a as any).accountingAccumulatedDepreciation?.toFixed(2) || "0.00"}</Td>
                  <Td className="font-medium">{a.accountingNetBookValue.toFixed(2) === "0.00" ? "—" : `MVR ${a.accountingNetBookValue.toFixed(2)}`}</Td>
                  <Td><Badge variant={statusVariant(a.status)}>{a.status.replace("_", " ")}</Badge></Td>
                  <Td className="space-x-2 whitespace-nowrap">
                    <Button variant="ghost" size="sm" className="text-sales hover:text-sales dark:text-sales dark:hover:text-sales" onClick={() => openEdit(a)}>Edit</Button>
                    <Button variant="ghost" size="sm" className="text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300" onClick={() => handleDelete(a)}>Delete</Button>
                  </Td>
                </Tr>
              ))}
              {filtered.length === 0 && (
                <Tr><Td colSpan={9}><EmptyState icon={<Package className="w-8 h-8" />} title="No assets found" description="Add your first asset above." /></Td></Tr>
              )}
            </TBody>
          </Table>
        </TableScroll>
      </TableContainer>
    </div>
  );
}
