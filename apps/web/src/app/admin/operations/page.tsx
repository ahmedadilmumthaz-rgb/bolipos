"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, HeartPulse, RefreshCcw, XCircle } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Skeleton, StatCard } from "@/components/ui";

interface Overview {
  health: { status: string; db: string; uptime: number; timestamp: string; memory: { rssMB: number; heapUsedMB: number } };
  tenants: Record<string, number>;
  subscriptions: Record<string, number> & { mrr: number };
  lastBackup: { id: string; status: string; validationStatus: string | null; createdAt: string } | null;
}

export default function OperationsPage() {
  const { toast } = useToast();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api.get<Overview>("/platform/operations").then(setData).catch(() => toast("Failed to load operations", "error")).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const runMaintenance = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ expiredTrials: number; expiredSubs: number; reminders: number }>("/platform/operations/maintenance", {});
      toast(`Maintenance: ${r.expiredTrials} trials + ${r.expiredSubs} subscriptions expired, ${r.reminders} reminders sent`, "success");
      load();
    } catch (e) {
      toast((e as { message?: string })?.message || "Maintenance failed", "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading && !data) return <Skeleton className="h-96 w-full" />;
  if (!data) return null;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Operations</h1>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
          <Button onClick={runMaintenance} disabled={busy}>{busy ? "Running..." : "Run Maintenance"}</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard label="API status" value={data.health.status} icon={data.health.status === "ok" ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />} variant={data.health.status === "ok" ? "success" : "danger"} />
        <StatCard label="Database" value={data.health.db} icon={<HeartPulse className="w-4 h-4" />} variant={data.health.db === "connected" ? "success" : "danger"} />
        <StatCard label="Uptime" value={`${Math.floor(data.health.uptime / 60)}m ${data.health.uptime % 60}s`} />
        <StatCard label="Heap" value={`${data.health.memory.heapUsedMB} MB`} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        <Card>
          <CardHeader><CardTitle>Tenants</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-2">
              <div className="flex justify-between text-sm"><span className="text-slate-500">Total</span><span className="font-semibold">{data.tenants.total || 0}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">Active</span><span className="font-semibold text-emerald-600">{data.tenants.active || 0}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">Trial</span><span className="font-semibold text-amber-600">{data.tenants.trial || 0}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">Expired</span><span className="font-semibold text-red-600">{data.tenants.expired || 0}</span></div>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Subscriptions</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-2">
              <div className="flex justify-between text-sm"><span className="text-slate-500">Active</span><span className="font-semibold text-emerald-600">{data.subscriptions.active || 0}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">Pending</span><span className="font-semibold text-amber-600">{data.subscriptions.pending_payment || 0}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">Expired</span><span className="font-semibold text-red-600">{data.subscriptions.expired || 0}</span></div>
              <div className="flex justify-between text-sm border-t pt-2 mt-2"><span className="text-slate-500">MRR</span><span className="font-semibold">{formatCurrency(data.subscriptions.mrr || 0)}</span></div>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Last backup</CardTitle></CardHeader>
          <CardBody>
            {data.lastBackup ? (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">Status</span><Badge variant={data.lastBackup.status === "completed" ? "success" : "danger"}>{data.lastBackup.status}</Badge></div>
                <div className="flex justify-between"><span className="text-slate-500">Validation</span><Badge variant={data.lastBackup.validationStatus === "passed" ? "success" : "danger"}>{data.lastBackup.validationStatus || "—"}</Badge></div>
                <div className="flex justify-between"><span className="text-slate-500">Date</span><span>{new Date(data.lastBackup.createdAt).toLocaleString()}</span></div>
              </div>
            ) : <p className="text-sm text-slate-400">No backups yet.</p>}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
