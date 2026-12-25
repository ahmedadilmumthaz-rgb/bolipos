"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCcw, ShieldCheck, Sparkles, Wrench, XCircle } from "lucide-react";

import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { InsightCard, type Insight } from "@/app/(dashboard)/analytics/_components/AiInsightsTab";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Modal, Skeleton, StatCard } from "@/components/ui";

interface Check {
  id: string; name: string; status: "ok" | "warning" | "error"; description: string; count: number; drift: number;
  metrics: { label: string; value: string }[];
  detail: { label: string; value: string; sub?: string }[];
}
interface Overview {
  generatedAt: string;
  summary: { productsChecked: number; outletsChecked: number; balanced: number; discrepancies: number; criticalIssues: number };
  checks: Check[];
  insights: Insight[];
}

const TONE: Record<string, { badge: string; text: string; icon: React.ReactNode }> = {
  ok: { badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400", text: "Healthy", icon: <CheckCircle2 className="w-4 h-4" /> },
  warning: { badge: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400", text: "Discrepancy", icon: <AlertTriangle className="w-4 h-4" /> },
  error: { badge: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400", text: "Critical", icon: <XCircle className="w-4 h-4" /> },
};

export default function InventoryIntegrityPage() {
  const { toast } = useToast();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [rebuildOpen, setRebuildOpen] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api.get<Overview>("/inventory/integrity").then(setData).catch(() => toast("Failed to load integrity report", "error")).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const runRebuild = async () => {
    setRebuilding(true);
    try {
      const r = await api.post<{ rebuilt: number; skipped: number }>("/inventory/integrity/rebuild", { rebuildAll: true });
      setRebuildOpen(false);
      toast(`Rebuilt ${r.rebuilt} record${r.rebuilt !== 1 ? "s" : ""}${r.skipped ? `, skipped ${r.skipped} (no baseline)` : ""}`, "success");
      load();
    } catch (e) {
      toast((e as { message?: string })?.message || "Rebuild failed", "error");
    } finally {
      setRebuilding(false);
    }
  };

  if (loading && !data) return <Skeleton className="h-96 w-full" />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Inventory Integrity</h2>
          <p className="page-subtitle">Authoritative stock validation against the movement ledger.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
          <Button variant="warning" onClick={() => setRebuildOpen(true)}><Wrench className="w-4 h-4 mr-1" /> Rebuild Stock</Button>
        </div>
      </div>

      {!data ? (
        <div className="text-slate-500">Could not load integrity report.</div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <StatCard label="Products checked" value={data.summary.productsChecked} icon={<ShieldCheck className="w-4 h-4" />} />
            <StatCard label="Checks healthy" value={data.summary.balanced} icon={<CheckCircle2 className="w-4 h-4" />} variant="success" />
            <StatCard label="Discrepancies" value={data.summary.discrepancies} icon={<AlertTriangle className="w-4 h-4" />} variant={data.summary.discrepancies > 0 ? "warning" : "default"} />
            <StatCard label="Critical issues" value={data.summary.criticalIssues} icon={<XCircle className="w-4 h-4" />} variant={data.summary.criticalIssues > 0 ? "danger" : "default"} />
          </div>

          {data.insights.length > 0 && (
            <Card className="mb-6">
              <CardHeader><CardTitle><Sparkles className="w-4 h-4 inline mr-1 text-sales" /> AI Inventory Auditor</CardTitle></CardHeader>
              <CardBody>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {data.insights.map((insight) => <InsightCard key={insight.id} insight={insight} />)}
                </div>
              </CardBody>
            </Card>
          )}

          <div className="space-y-4">
            {data.checks.map((check) => {
              const tone = TONE[check.status];
              return (
                <Card key={check.id}>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      {tone.icon}
                      {check.name}
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${tone.badge}`}>{tone.text}</span>
                    </CardTitle>
                  </CardHeader>
                  <CardBody>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">{check.description}</p>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-4">
                      {check.metrics.map((m) => (
                        <div key={m.label} className="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-3">
                          <p className="text-xs text-slate-500 dark:text-slate-400">{m.label}</p>
                          <p className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-0.5">{m.value}</p>
                        </div>
                      ))}
                      {check.drift !== 0 && (
                        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 p-3">
                          <p className="text-xs text-amber-600 dark:text-amber-400">Drift</p>
                          <p className="text-sm font-bold text-amber-700 dark:text-amber-300 mt-0.5">{check.drift >= 0 ? "+" : ""}{check.drift.toLocaleString()}</p>
                        </div>
                      )}
                    </div>
                    {check.detail.length > 0 && (
                      <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20 p-3 space-y-2">
                        {check.detail.map((d, i) => (
                          <div key={i} className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">{d.label}</p>
                              {d.sub && <p className="text-xs text-slate-500 dark:text-slate-400">{d.sub}</p>}
                            </div>
                            <p className="text-sm font-semibold text-amber-700 dark:text-amber-300 shrink-0">{d.value}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardBody>
                </Card>
              );
            })}
          </div>

          <p className="text-xs text-slate-400 mt-4">Generated {new Date(data.generatedAt).toLocaleString()} · Stock is replayed as opening balance + net movements from the ledger.</p>
        </>
      )}

      <Modal
        open={rebuildOpen}
        onClose={() => setRebuildOpen(false)}
        title="Rebuild Stock from Ledger"
        size="md"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setRebuildOpen(false)}>Cancel</Button>
            <Button variant="warning" className="flex-1" onClick={runRebuild} disabled={rebuilding}>{rebuilding ? "Rebuilding..." : "Rebuild All Stock"}</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Recompute every product and outlet stock level from the movement ledger (opening balance + net movements).
          Records without a captured opening balance will be skipped and left unchanged.
        </p>
      </Modal>
    </div>
  );
}
