"use client";

import { useCallback, useEffect, useState } from "react";
import { Briefcase, Coffee, RefreshCcw, ShoppingCart, Store, Truck, UtensilsCrossed, Wand2, Wrench } from "lucide-react";

import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Skeleton, Table, TableContainer, TableScroll, TBody, THead, Tr, Th, Td } from "@/components/ui";

interface DemoTenant {
  id: string; name: string; slug: string; storeId: string; businessType: string; status: string; expiryDate: string | null;
  products: number; sales: number; customers: number; users: number; createdAt: string;
}
interface CreateResult {
  id: string; name: string; slug: string; storeId: string; businessType: string; loginEmail: string; loginPassword: string; expiryDate: string;
}

const TEMPLATES: { key: string; label: string; icon: React.ReactNode; desc: string }[] = [
  { key: "restaurant", label: "Restaurant", icon: <UtensilsCrossed className="w-6 h-6" />, desc: "Menu, tables, reservations, kitchen" },
  { key: "cafe", label: "Café", icon: <Coffee className="w-6 h-6" />, desc: "POS, kitchen, takeaway delivery" },
  { key: "retail", label: "Retail Store", icon: <ShoppingCart className="w-6 h-6" />, desc: "POS, inventory, replenishment" },
  { key: "hardware", label: "Hardware Store", icon: <Wrench className="w-6 h-6" />, desc: "Retail + purchasing + assets" },
  { key: "wholesale", label: "Wholesale", icon: <Truck className="w-6 h-6" />, desc: "AR, RFQ, supplier portal" },
  { key: "service", label: "Service Business", icon: <Briefcase className="w-6 h-6" />, desc: "Invoices, quotes, assets" },
];

export default function DemoTenantsPage() {
  const { toast } = useToast();
  const [demos, setDemos] = useState<DemoTenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<CreateResult | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    api.get<DemoTenant[]>("/platform/demo-tenants").then(setDemos).catch(() => toast("Failed to load demo tenants", "error")).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const create = async (key: string) => {
    setBusy(true);
    try {
      const r = await api.post<CreateResult>("/platform/demo-tenants", { businessType: key });
      setCreated(r);
      toast(`Created "${r.name}"`, "success");
      load();
    } catch (e) {
      toast((e as { message?: string })?.message || "Failed to create demo tenant", "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading && demos.length === 0) return <Skeleton className="h-96 w-full" />;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Demo Tenants</h1>
        <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
      </div>

      {created && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 p-5 mb-6">
          <p className="font-bold text-emerald-700 dark:text-emerald-300">{created.name} created</p>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Store ID <span className="font-mono font-bold">{created.storeId}</span> · Login{" "}
            <span className="font-mono">{created.loginEmail}</span> / <span className="font-mono">{created.loginPassword}</span>
          </p>
          <p className="text-xs text-slate-500 mt-1">Expires {created.expiryDate ? new Date(created.expiryDate).toLocaleDateString() : ""}.</p>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        {TEMPLATES.map((t) => (
          <Card key={t.key}>
            <CardBody>
              <div className="w-11 h-11 rounded-xl bg-sales-light dark:bg-sales/20 flex items-center justify-center text-sales mb-3">{t.icon}</div>
              <h3 className="font-bold text-slate-800 dark:text-slate-100">{t.label}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.desc}</p>
              <Button className="mt-3 w-full" onClick={() => create(t.key)} disabled={busy}>
                <Wand2 className="w-4 h-4 mr-1" /> Create Demo
              </Button>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader><CardTitle>Existing demo tenants</CardTitle></CardHeader>
        <CardBody>
          <TableContainer>
            <TableScroll>
              <Table>
                <THead>
                  <Tr><Th className="p-3">Name</Th><Th className="p-3">Store ID</Th><Th className="p-3">Type</Th><Th className="p-3">Products</Th><Th className="p-3">Sales</Th><Th className="p-3">Users</Th><Th className="p-3">Status</Th><Th className="p-3">Expiry</Th></Tr>
                </THead>
                <TBody>
                  {demos.map((d) => (
                    <Tr key={d.id}>
                      <Td className="p-3 font-medium">{d.name}</Td>
                      <Td className="p-3 font-mono text-xs">{d.storeId}</Td>
                      <Td className="p-3"><Badge>{d.businessType}</Badge></Td>
                      <Td className="p-3">{d.products}</Td>
                      <Td className="p-3">{d.sales}</Td>
                      <Td className="p-3">{d.users}</Td>
                      <Td className="p-3"><Badge variant={d.status === "trial" ? "warning" : d.status === "active" ? "success" : "neutral"}>{d.status}</Badge></Td>
                      <Td className="p-3 text-slate-500">{d.expiryDate ? new Date(d.expiryDate).toLocaleDateString() : "—"}</Td>
                    </Tr>
                  ))}
                  {demos.length === 0 && (
                    <Tr><Td colSpan={8}><EmptyState icon={<Store className="w-8 h-8" />} title="No demo tenants yet" description="Create one from a template above." /></Td></Tr>
                  )}
                </TBody>
              </Table>
            </TableScroll>
          </TableContainer>
        </CardBody>
      </Card>
    </div>
  );
}
