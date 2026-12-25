"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, RefreshCcw, Sparkles, TrendingUp, Wallet } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { useToast } from "@/components/Toast";
import { Button, Card, CardBody, CardHeader, CardTitle, Skeleton, StatCard } from "@/components/ui";

interface Executive {
  generatedAt: string;
  kpis: {
    revenueToday: number; revenueTodayDelta: number | null; revenueThisMonth: number; revenueMonthDelta: number | null;
    grossProfit: number; margin: number; cashPosition: { cash: number; bank: number };
  };
  risks: {
    accountsReceivable: { outstanding: number; overdue90: number; overLimit: number };
    inventory: { critical: number; atRisk: number; transferOpportunities: number };
    purchasing: { openPOs: number; openPOValue: number };
    delivery: { successRate: number | null; delayed: number; failed: number };
  };
  charts: {
    revenueTrend: { date: string; revenue: number }[];
    salesByOutlet: { outlet: string; total: number }[];
    revenueByCategory: { category: string; total: number }[];
  };
  leaders: {
    topProducts: { name: string; quantity: number; revenue: number }[];
    topCustomers: { name: string; total: number }[];
    topSuppliers: { name: string; total: number }[];
  };
  executiveSummary: string[];
}

function Delta({ v }: { v: number | null }) {
  if (v == null) return null;
  const up = v >= 0;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${up ? "text-emerald-600" : "text-red-600"}`}>
      {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
      {Math.abs(v)}%
    </span>
  );
}

export default function ExecutiveDashboardPage() {
  const { toast } = useToast();
  const [data, setData] = useState<Executive | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<Executive>("/dashboard/executive").then(setData).catch(() => toast("Failed to load executive dashboard", "error")).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-96 w-full" />;
  if (!data) return null;

  const maxTrend = Math.max(1, ...data.charts.revenueTrend.map((t) => t.revenue));
  const maxCat = Math.max(1, ...data.charts.revenueByCategory.map((c) => c.total));

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Executive Dashboard</h2>
          <p className="page-subtitle">How is your business doing right now?</p>
        </div>
        <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <StatCard label="Revenue today" value={<span>{formatCurrency(data.kpis.revenueToday)} <Delta v={data.kpis.revenueTodayDelta} /></span>} icon={<TrendingUp className="w-4 h-4" />} />
        <StatCard label="Revenue this month" value={<span>{formatCurrency(data.kpis.revenueThisMonth)} <Delta v={data.kpis.revenueMonthDelta} /></span>} icon={<TrendingUp className="w-4 h-4" />} />
        <StatCard label="Gross profit" value={`${formatCurrency(data.kpis.grossProfit)}`} icon={<Wallet className="w-4 h-4" />} valueClassName="text-2xl" />
        <StatCard label="Cash position" value={`${formatCurrency(data.kpis.cashPosition.cash + data.kpis.cashPosition.bank)}`} icon={<Wallet className="w-4 h-4" />} />
      </div>

      {/* AI Executive Briefing */}
      <Card className="mb-6">
        <CardHeader><CardTitle><Sparkles className="w-4 h-4 inline mr-1 text-sales" /> AI Executive Briefing</CardTitle></CardHeader>
        <CardBody>
          <ul className="space-y-2">
            {data.executiveSummary.map((s, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-sales shrink-0" /> {s}
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      {/* Risk cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardBody>
            <p className="label">Receivables</p>
            <p className="text-xl font-bold mt-1">{formatCurrency(data.risks.accountsReceivable.outstanding)}</p>
            <p className="text-xs text-slate-400 mt-1">{formatCurrency(data.risks.accountsReceivable.overdue90)} over 90d · {data.risks.accountsReceivable.overLimit} over limit</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="label">Inventory risk</p>
            <p className="text-xl font-bold mt-1">{data.risks.inventory.atRisk} at risk</p>
            <p className="text-xs text-slate-400 mt-1">{data.risks.inventory.critical} critical · {data.risks.inventory.transferOpportunities} transfers</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="label">Purchasing</p>
            <p className="text-xl font-bold mt-1">{data.risks.purchasing.openPOs} open POs</p>
            <p className="text-xs text-slate-400 mt-1">{formatCurrency(data.risks.purchasing.openPOValue)} committed</p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="label">Delivery</p>
            <p className="text-xl font-bold mt-1">{data.risks.delivery.successRate != null ? `${data.risks.delivery.successRate}%` : "—"}</p>
            <p className="text-xs text-slate-400 mt-1">{data.risks.delivery.delayed} delayed · {data.risks.delivery.failed} failed</p>
          </CardBody>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <Card>
          <CardHeader><CardTitle>Revenue trend (14 days)</CardTitle></CardHeader>
          <CardBody>
            <div className="flex items-end gap-1 h-40">
              {data.charts.revenueTrend.map((t) => (
                <div key={t.date} className="flex-1 flex flex-col items-center gap-1" title={`${t.date}: ${formatCurrency(t.revenue)}`}>
                  <div className="w-full rounded-t bg-sales/70" style={{ height: `${Math.max(2, (t.revenue / maxTrend) * 140)}px` }} />
                  <span className="text-[9px] text-slate-400">{t.date.slice(8)}</span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Revenue by category</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-2">
              {data.charts.revenueByCategory.map((c) => (
                <div key={c.category}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-600 dark:text-slate-300 truncate">{c.category}</span>
                    <span className="font-medium">{formatCurrency(c.total)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                    <div className="h-full rounded-full bg-sales" style={{ width: `${(c.total / maxCat) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Leaderboards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader><CardTitle>Top products</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-2">
              {data.leaders.topProducts.map((p, i) => (
                <div key={p.name} className="flex items-center gap-2 text-sm">
                  <span className="w-5 text-slate-400 font-semibold">{i + 1}</span>
                  <span className="flex-1 truncate text-slate-700 dark:text-slate-200">{p.name}</span>
                  <span className="font-medium">{formatCurrency(p.revenue)}</span>
                </div>
              ))}
              {data.leaders.topProducts.length === 0 && <p className="text-sm text-slate-400">No sales yet.</p>}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Top customers</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-2">
              {data.leaders.topCustomers.map((c, i) => (
                <div key={c.name} className="flex items-center gap-2 text-sm">
                  <span className="w-5 text-slate-400 font-semibold">{i + 1}</span>
                  <span className="flex-1 truncate text-slate-700 dark:text-slate-200">{c.name}</span>
                  <span className="font-medium">{formatCurrency(c.total)}</span>
                </div>
              ))}
              {data.leaders.topCustomers.length === 0 && <p className="text-sm text-slate-400">No customers yet.</p>}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader><CardTitle>Top suppliers</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-2">
              {data.leaders.topSuppliers.map((s, i) => (
                <div key={s.name} className="flex items-center gap-2 text-sm">
                  <span className="w-5 text-slate-400 font-semibold">{i + 1}</span>
                  <span className="flex-1 truncate text-slate-700 dark:text-slate-200">{s.name}</span>
                  <span className="font-medium">{formatCurrency(s.total)}</span>
                </div>
              ))}
              {data.leaders.topSuppliers.length === 0 && <p className="text-sm text-slate-400">No suppliers yet.</p>}
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
