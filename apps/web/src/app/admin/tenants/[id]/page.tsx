"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import Toggle from "@/components/Toggle";
import { Button, Badge, statusVariant, Input, Select, Label, StatCard, Card, CardBody, CardTitle, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td, EmptyState } from "@/components/ui";

const ALL_MODULES = [
  { key: "pos", label: "POS" },
  { key: "inventory", label: "Inventory" },
  { key: "customers", label: "CRM" },
  { key: "loyalty", label: "Loyalty" },
  { key: "purchasing", label: "Purchasing" },
  { key: "accounting", label: "Accounting" },
  { key: "reservations", label: "Reservations" },
  { key: "kitchen", label: "Kitchen Display" },
  { key: "delivery", label: "Delivery" },
  { key: "payments", label: "Payments" },
  { key: "reporting", label: "Reporting" },
];

export default function TenantDetailPage() {
  const params = useParams();
  const router = useRouter();
  const {toast} = useToast();
  const id = params.id as string;
  const [tenant, setTenant] = useState<any>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "modules" | "users" | "settings">("overview");

  const [status, setStatus] = useState("");
  const [planId, setPlanId] = useState("");
  const [modules, setModules] = useState<string[]>([]);
  const [expiryDate, setExpiryDate] = useState("");
  const [metrics, setMetrics] = useState<any[]>([]);

  const fetchData = () => {
    Promise.all([
      api.get<any>(`/platform/tenants/${id}`),
      api.get<any[]>("/platform/plans").catch(() => []),
      api.get<any[]>(`/platform/tenants/${id}/metrics`).catch(() => []),
    ]).then(([t, p, m]) => {
      setTenant(t);
      setPlans(p);
      setMetrics(m || []);
      setStatus(t.status);
      setPlanId(t.planId || "");
      setModules(t.modules || []);
      setExpiryDate(t.expiryDate ? t.expiryDate.slice(0, 10) : "");
    }).catch(() => router.push("/admin/tenants")).finally(() => setLoading(false));
  };

  useEffect(() => { fetchData(); }, [id]);

  const saveChanges = async (data: any) => {
    setSaving(true);
    try {
      await api.put(`/platform/tenants/${id}`, data);
      toast("Saved!", "success");
      fetchData();
    } catch { toast("Failed to save", "error"); }
    setSaving(false);
  };

  if (loading) return <p className="text-slate-500 dark:text-slate-400">Loading...</p>;
  if (!tenant) return null;

  return (
    <div>
      <div className="mb-4">
        <Button variant="ghost" size="sm" onClick={() => router.push("/admin/tenants")}>Back to Tenants</Button>
      </div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold dark:text-slate-100">{tenant.name}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">{tenant.slug} · {tenant.storeId}</p>
        </div>
        <Badge variant={statusVariant(status)}>{status}</Badge>
      </div>

      <div className="flex gap-2 mb-6 border-b border-slate-200 dark:border-slate-700">
        {(["overview", "modules", "users", "settings"] as const).map((tab) => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`px-5 py-3 text-sm font-medium border-b-2 transition -mb-px ${activeTab === tab ? "border-sales text-sales dark:border-sales dark:text-sales" : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"}`}>
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      {activeTab === "overview" && (
        <div className="space-y-6 max-w-2xl">
          <Card>
            <CardBody>
              <CardTitle className="mb-4 p-0">General</CardTitle>
              <div className="divide-y divide-slate-100 dark:divide-slate-700">
                <div className="flex items-center gap-4 py-3">
                  <Label className="w-32 shrink-0 mb-0">Status</Label>
                  <Select value={status} onChange={(e) => setStatus(e.target.value)} className="flex-1">
                    <option value="active">Active</option>
                    <option value="trial">Trial</option>
                    <option value="suspended">Suspended</option>
                    <option value="expired">Expired</option>
                    <option value="archived">Archived</option>
                  </Select>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <Label className="w-32 shrink-0 mb-0">Plan</Label>
                  <Select value={planId} onChange={(e) => setPlanId(e.target.value)} className="flex-1">
                    <option value="">No plan</option>
                    {plans.map((p) => <option key={p.id} value={p.id}>{p.name} (MVR {p.monthlyPrice}/mo)</option>)}
                  </Select>
                </div>
                <div className="flex items-center gap-4 py-3">
                  <Label className="w-32 shrink-0 mb-0">Expiry Date</Label>
                  <Input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="flex-1" />
                </div>
              </div>
              <Button onClick={() => saveChanges({ status, planId, expiryDate: expiryDate || null })} loading={saving} className="mt-4">
                {saving ? "Saving..." : "Save Changes"}
              </Button>
            </CardBody>
          </Card>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {[{ label: "Users", value: tenant.counts?.users || 0 },
              { label: "Outlets", value: tenant.counts?.outlets || 0 },
              { label: "Products", value: tenant.counts?.products || 0 },
              { label: "Customers", value: tenant.counts?.customers || 0 },
              { label: "Sales", value: tenant.counts?.sales || 0 },
            ].map((c) => (
              <StatCard key={c.label} label={c.label} value={c.value} className="p-4 rounded-xl" />
            ))}
          </div>

          <div className="bg-sales-light border border-sales/20 rounded-2xl p-5 dark:bg-sales/15 dark:border-sales/40">
            <p className="font-semibold text-sales mb-2 dark:text-sales">Login As Tenant</p>
            <p className="text-sm text-sales mb-4 dark:text-sales">Access this tenant's dashboard without knowing their password.</p>
            <Button onClick={async () => {
              try {
                const res = await api.post<any>(`/platform/tenants/${id}/impersonate`, {});
                const orig = localStorage.getItem("token");
                if (orig) localStorage.setItem("original_token", orig);
                localStorage.setItem("token", res.accessToken);
                localStorage.setItem("user", JSON.stringify(res.user));
                localStorage.setItem("tenant", JSON.stringify(res.tenant));
                window.location.href = "/";
              } catch { toast("Failed to impersonate", "error"); }
            }}>
              Login As {tenant.name}
            </Button>
          </div>

          <Card>
            <CardBody>
              <CardTitle className="mb-4 p-0 flex items-center justify-between">
                Tenant Metrics
                <Button size="xs" onClick={async () => {
                  try { const m = await api.post<any>(`/platform/tenants/${id}/compute-metrics`, {}); setMetrics([m, ...metrics]); toast("Recorded!", "success"); }
                  catch { toast("Failed", "error"); }
                }}>Record Snapshot</Button>
              </CardTitle>
              {metrics.length > 0 ? (
                <TableScroll>
                  <Table>
                    <THead className="normal-case tracking-normal text-sm">
                      <Tr>
                        <Th className="pb-2 pr-3">Date</Th><Th className="pb-2 pr-3 text-right">Sales</Th><Th className="pb-2 pr-3 text-right">Cust</Th><Th className="pb-2 pr-3 text-right">Prod</Th><Th className="pb-2 pr-3 text-right">Out</Th><Th className="pb-2 text-right">Users</Th>
                      </Tr>
                    </THead>
                    <TBody>
                      {metrics.map((m: any) => (
                        <Tr key={m.id}>
                          <Td className="py-1.5 pr-3 text-xs text-slate-400">{new Date(m.recordedAt).toLocaleDateString()}</Td>
                          <Td className="py-1.5 pr-3 text-right">{m.totalSales}</Td><Td className="py-1.5 pr-3 text-right">{m.totalCustomers}</Td><Td className="py-1.5 pr-3 text-right">{m.totalProducts}</Td><Td className="py-1.5 pr-3 text-right">{m.totalOutlets}</Td><Td className="py-1.5 text-right">{m.totalUsers}</Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </TableScroll>
              ) : <EmptyState title="No metrics recorded yet." className="py-6" />}
            </CardBody>
          </Card>
        </div>
      )}

      {activeTab === "modules" && (
        <div className="max-w-2xl">
          <Card>
            <CardBody>
              <CardTitle className="mb-4 p-0">Module Access</CardTitle>
              <p className="text-sm text-slate-500 mb-4 dark:text-slate-400">Toggle which modules this tenant can access.</p>
              <div className="grid grid-cols-2 gap-3">
                {ALL_MODULES.map((m) => {
                  const enabled = modules.includes(m.key);
                  return (
                    <div key={m.key} className={`flex items-center justify-between gap-4 px-4 py-3 rounded-xl transition text-sm ${enabled ? "bg-sales-light text-sales border border-sales/20 dark:bg-sales/15 dark:text-sales dark:border-sales/40" : "bg-slate-50 text-slate-700 border border-slate-200 dark:bg-slate-700/40 dark:text-slate-300 dark:border-slate-600"}`}>
                      <span className="font-medium flex-1 min-w-0">{m.label}</span>
                      <Toggle enabled={enabled} label={m.label} onChange={() => setModules(enabled ? modules.filter((k) => k !== m.key) : [...modules, m.key])} />
                    </div>
                  );
                })}
              </div>
              <Button onClick={() => saveChanges({modules})} loading={saving} className="mt-4">
                {saving ? "Saving..." : "Save Modules"}
              </Button>
            </CardBody>
          </Card>
        </div>
      )}

      {activeTab === "users" && (
        <div className="max-w-3xl">
          <Card>
            <CardBody>
              <CardTitle className="mb-4 p-0">Users</CardTitle>
              {(!tenant.users || tenant.users.length === 0) ? (
                <EmptyState title="No users found." className="py-6" />
              ) : (
                <TableScroll>
                  <Table>
                    <THead className="normal-case tracking-normal text-sm">
                      <Tr><Th className="pb-3 pr-4">Name</Th><Th className="pb-3 pr-4">Email</Th><Th className="pb-3 pr-4">Role</Th><Th className="pb-3 pr-4">Status</Th></Tr>
                    </THead>
                    <TBody>
                      {tenant.users?.map((u: any) => (
                        <Tr key={u.id}>
                          <Td className="py-3 pr-4 font-medium">{u.name}</Td>
                          <Td className="py-3 pr-4 text-slate-500">{u.email}</Td>
                          <Td className="py-3 pr-4"><Badge>{u.role}</Badge></Td>
                          <Td className="py-3 pr-4"><Badge variant={u.isActive ? "success" : "neutral"}>{u.isActive ? "Active" : "Inactive"}</Badge></Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </TableScroll>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {activeTab === "settings" && (
        <div className="max-w-2xl">
          <Card>
            <CardBody>
              <CardTitle className="mb-4 p-0">Settings</CardTitle>
              <p className="text-sm text-slate-500 mb-4 dark:text-slate-400">Tenant configuration — read-only view.</p>
              {tenant.settings ? (
                <div className="divide-y divide-slate-100 text-sm dark:divide-slate-700">
                  <div className="flex py-3"><span className="w-36 text-slate-500 shrink-0 dark:text-slate-400">Business Mode</span><span className="dark:text-slate-300">{tenant.settings.businessMode || "-"}</span></div>
                  <div className="flex py-3"><span className="w-36 text-slate-500 shrink-0 dark:text-slate-400">Currency</span><span className="dark:text-slate-300">{tenant.settings.currency || "-"}</span></div>
                  <div className="flex py-3"><span className="w-36 text-slate-500 shrink-0 dark:text-slate-400">GST Reg No</span><span className="dark:text-slate-300">{tenant.settings.gstRegNo || "-"}</span></div>
                  <div className="flex py-3"><span className="w-36 text-slate-500 shrink-0 dark:text-slate-400">Receipt Size</span><span className="dark:text-slate-300">{tenant.settings.receiptPaperSize || "-"}</span></div>
                </div>
              ) : (
                <EmptyState title="No settings configured." className="py-6" />
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
