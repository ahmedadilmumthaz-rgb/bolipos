"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCcw, Scale, XCircle } from "lucide-react";

import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Skeleton, StatCard } from "@/components/ui";

interface Check {
  id: string; name: string; status: "ok" | "warning" | "error"; description: string; drift: number;
  metrics: { label: string; value: string }[];
  detail: { label: string; value: string; sub?: string }[];
}
interface Overview {
  generatedAt: string;
  summary: { ok: number; warning: number; error: number };
  checks: Check[];
}

const STATUS_TONE: Record<string, { badge: string; text: string; icon: React.ReactNode }> = {
  ok: { badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400", text: "Balanced", icon: <CheckCircle2 className="w-4 h-4" /> },
  warning: { badge: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400", text: "Discrepancy", icon: <AlertTriangle className="w-4 h-4" /> },
  error: { badge: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400", text: "Critical", icon: <XCircle className="w-4 h-4" /> },
};

export default function ReconciliationPage() {
  const { toast } = useToast();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<Overview>("/reconciliation").then(setData).catch(() => toast("Failed to load reconciliation", "error")).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-96 w-full" />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Reconciliation Center</h2>
          <p className="page-subtitle">Financial integrity checks — every discrepancy surfaces here.</p>
        </div>
        <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
      </div>

      {!data ? (
        <div className="text-slate-500">Could not load reconciliation.</div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-4 mb-6">
            <StatCard label="Balanced" value={data.summary.ok} icon={<CheckCircle2 className="w-4 h-4" />} variant="success" />
            <StatCard label="Discrepancies" value={data.summary.warning} icon={<AlertTriangle className="w-4 h-4" />} variant={data.summary.warning > 0 ? "warning" : "default"} />
            <StatCard label="Critical" value={data.summary.error} icon={<XCircle className="w-4 h-4" />} variant={data.summary.error > 0 ? "danger" : "default"} />
          </div>

          <div className="space-y-4">
            {data.checks.map((check) => {
              const tone = STATUS_TONE[check.status];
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

          <p className="text-xs text-slate-400 mt-4">Generated {new Date(data.generatedAt).toLocaleString()} · Drift within ±0.01 is treated as balanced.</p>
        </>
      )}
    </div>
  );
}
