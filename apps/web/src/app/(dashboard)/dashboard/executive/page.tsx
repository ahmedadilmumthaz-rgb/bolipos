"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, Building2, CheckCircle2, ChevronDown, ChevronRight,
  ChevronUp, CreditCard, Globe, Info, Percent, RefreshCcw, ShoppingBag, Sparkles, Users, Wallet,
} from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, LineChart, Line,
} from "recharts";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { useAuth } from "@/store/auth";
import { useToast } from "@/components/Toast";
import { Button, Card, CardBody, CardHeader, CardTitle, Skeleton, StatCard } from "@/components/ui";

interface SetupStep {
  key: string;
  label: string;
  description: string;
  done: boolean;
  href: string;
}

interface DailyNetSales {
  date: string;
  revenue: number;
  net: number;
  count: number;
  isToday: boolean;
}

interface HourlyPoint {
  hour: number;
  today: number | null;
  yesterday: number;
  lastWeek: number;
}

interface Executive {
  generatedAt: string;
  context?: {
    userName: string;
    tenantName: string;
    outletName: string;
    businessMode: string;
    currency: string;
  };
  setup: {
    steps: SetupStep[];
    completed: number;
    total: number;
    skipped: number;
  };
  sales: {
    netSales: { total: number; today: number; daily: DailyNetSales[] };
    today: {
      date: string;
      total: number;
      net: number;
      bills: number;
      credit: number;
      deltaVsYesterday: number | null;
      deltaVsLastWeek: number | null;
      yesterdayTotal: number;
      lastWeekTotal: number;
      yesterdayLabel: string;
      lastWeekLabel: string;
      currentHour: number;
      hourly: HourlyPoint[];
    };
  };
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

const STEP_ICONS: Record<string, typeof Building2> = {
  business: Building2,
  products: ShoppingBag,
  tax: Percent,
  payments: CreditCard,
  customers: Users,
  team: Users,
  online: Globe,
};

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

function formatAxis(n: number) {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (Math.abs(v) >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return String(Math.round(v));
}

function shortDate(key: string) {
  try {
    return new Date(key + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  } catch {
    return key;
  }
}

function hourLabel(h: number) {
  if (h === 0) return "12am";
  if (h === 12) return "12pm";
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}

function NetSalesTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload as DailyNetSales;
  return (
    <div className="rounded-xl bg-slate-900 text-white px-3 py-2 text-xs shadow-lg min-w-[150px]">
      <p className="font-semibold mb-1">{shortDate(row.date)}</p>
      <p className="flex justify-between gap-4"><span>Net sales</span><span>{formatCurrency(row.net)}</span></p>
      <p className="flex justify-between gap-4 text-slate-300"><span>Gross sales</span><span>{formatCurrency(row.revenue)}</span></p>
      <p className="flex justify-between gap-4 text-slate-300"><span>Bills</span><span>{row.count}</span></p>
    </div>
  );
}

function HourlyTooltip({ active, payload, compare, lastWeekLabel }: any) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload as HourlyPoint;
  return (
    <div className="rounded-xl bg-slate-900 text-white px-3 py-2 text-xs shadow-lg min-w-[160px]">
      <p className="font-semibold mb-1">{hourLabel(row.hour)}</p>
      <p className="flex justify-between gap-4">
        <span className="text-blue-300">Today</span>
        <span>{row.today == null ? "—" : formatCurrency(row.today)}</span>
      </p>
      <p className="flex justify-between gap-4">
        <span className="text-orange-300">{compare === "yesterday" ? "Yesterday" : `Last ${lastWeekLabel}`}</span>
        <span>{formatCurrency(compare === "yesterday" ? row.yesterday : row.lastWeek)}</span>
      </p>
    </div>
  );
}

export default function ExecutiveDashboardPage() {
  const { toast } = useToast();
  const authUser = useAuth((s) => s.user);
  const [data, setData] = useState<Executive | null>(null);
  const [loading, setLoading] = useState(true);
  const [chartMode, setChartMode] = useState<"revenue" | "count">("revenue");
  const [compare, setCompare] = useState<"yesterday" | "lastWeek">("yesterday");
  const [setupHidden, setSetupHidden] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api.get<Executive>("/dashboard/executive")
      .then(setData)
      .catch(() => toast("Failed to load executive dashboard", "error"))
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    try { setSetupHidden(localStorage.getItem("exec_setup_hidden") === "1"); } catch {}
  }, []);

  const toggleSetup = () => {
    setSetupHidden((prev) => {
      const next = !prev;
      try { localStorage.setItem("exec_setup_hidden", next ? "1" : "0"); } catch {}
      return next;
    });
  };

  if (loading && !data) return <Skeleton className="h-96 w-full" />;
  if (!data) return null;

  const now = new Date(data.generatedAt);
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const userName = data.context?.userName || authUser?.name || "there";
  const firstName = userName.split(" ")[0];
  let hijri = "";
  try {
    hijri = new Intl.DateTimeFormat("en-GB-u-ca-islamic", { day: "numeric", month: "long", year: "numeric" })
      .format(now)
      .replace(/\s*AH$/i, "");
  } catch {
    hijri = "";
  }
  const greg = now.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const subtitleParts = [hijri, greg, data.context?.outletName || data.context?.tenantName].filter(Boolean);

  const daily = data.sales.netSales.daily.map((d) => ({ ...d, label: shortDate(d.date) }));
  const dailyTicks = daily.filter((_, i) => i % 2 === 0 || i === daily.length - 1).map((d) => d.label);
  const today = data.sales.today;
  const compareKey = compare === "yesterday" ? "yesterday" : "lastWeek";
  const delta = compare === "yesterday" ? today.deltaVsYesterday : today.deltaVsLastWeek;
  const compareName = compare === "yesterday" ? "yesterday" : `last ${today.lastWeekLabel.toLowerCase()}`;
  const totalBills30 = daily.reduce((a, d) => a + d.count, 0);

  const pendingSteps = data.setup.steps.filter((s) => !s.done);
  const setupPct = data.setup.total > 0 ? Math.round((data.setup.completed / data.setup.total) * 100) : 0;
  const businessMode = data.context?.businessMode || "retail";
  const analyticsHref = ["cafe", "restaurant", "hybrid"].includes(businessMode) ? "/analytics" : "/reports";

  const maxCat = Math.max(1, ...data.charts.revenueByCategory.map((c) => c.total));

  return (
    <div className="space-y-5">
      {/* Greeting header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-[28px] font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {greeting}, {firstName}
          </h1>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 mt-1">
            {subtitleParts.join(" • ")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={load} disabled={loading} title="Refresh">
            <RefreshCcw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
          <Link
            href={analyticsHref}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition"
          >
            Detailed Analytics <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      {/* Setup checklist */}
      <Card>
        <CardBody className="p-5 md:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                Finish setting up your shop
                <span className="text-slate-400 dark:text-slate-500 font-normal ml-1.5">{data.setup.completed}/{data.setup.total}</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Expand a step to configure it with a guided walk-through, or skip the ones you don&apos;t need.
              </p>
            </div>
            <button type="button" onClick={toggleSetup} className="text-xs font-medium text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 shrink-0">
              {setupHidden ? "Show" : "Hide"}
            </button>
          </div>

          <div className="mt-4 max-w-md">
            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
              <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${setupPct}%` }} />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{setupPct}% complete</p>
          </div>

          {!setupHidden && pendingSteps.length > 0 && (
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-700/60">
              {pendingSteps.map((step) => {
                const Icon = STEP_ICONS[step.key] || Building2;
                const content = (
                  <>
                    <span className="w-5 h-5 rounded-full border-2 border-slate-300 dark:border-slate-600 shrink-0" />
                    <span className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{step.label}</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">{step.description}</span>
                    </span>
                    {step.href && <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
                  </>
                );
                return step.href ? (
                  <Link key={step.key} href={step.href} className="flex items-center gap-3 py-3.5 -mx-2 px-2 rounded-lg hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition">
                    {content}
                  </Link>
                ) : (
                  <div key={step.key} className="flex items-center gap-3 py-3.5 opacity-80">
                    {content}
                  </div>
                );
              })}
            </div>
          )}

          {!setupHidden && pendingSteps.length === 0 && (
            <div className="mt-4 flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" /> Everything is set up.
            </div>
          )}

          <div className="mt-2 pt-3 border-t border-slate-100 dark:border-slate-700/60 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {data.setup.completed} completed{data.setup.skipped > 0 ? ` and ${data.setup.skipped} skipped` : ""}
            </span>
            <button type="button" onClick={toggleSetup} className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200">
              {setupHidden ? "Show" : "Hide"} {setupHidden ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>
        </CardBody>
      </Card>

      {/* Main sales cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Net Sales */}
        <Card className="lg:col-span-8">
          <CardBody className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Net Sales</h3>
                  <Info className="w-3.5 h-3.5 text-slate-400" />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Daily net revenue · last 30 days</p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800/60">
                {(["revenue", "count"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setChartMode(m)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${
                      chartMode === m
                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm"
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    }`}
                  >
                    {m === "revenue" ? "Revenue" : "Count"}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3">
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                {chartMode === "revenue" ? formatCurrency(data.sales.netSales.total) : totalBills30.toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">{shortDate(today.date)} · so far</p>
              <p className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {chartMode === "revenue" ? formatCurrency(data.sales.netSales.today) : today.bills.toLocaleString()}
              </p>
            </div>

            <div style={{ height: 280 }} className="mt-2 -ml-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={daily} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" ticks={dailyTicks} tick={{ fontSize: 10, fill: "#94a3b8" }} tickLine={false} axisLine={false} interval={0} />
                  <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} tickLine={false} axisLine={false} width={38} tickFormatter={formatAxis} allowDecimals={chartMode === "revenue"} />
                  <Tooltip content={<NetSalesTooltip />} cursor={{ fill: "rgba(37,99,235,0.05)" }} />
                  <Bar dataKey={chartMode === "revenue" ? "net" : "count"} radius={[3, 3, 0, 0]} maxBarSize={18}>
                    {daily.map((d) => (
                      <Cell
                        key={d.date}
                        fill={d.isToday ? "#c7d2fe" : "#2563eb"}
                        stroke={d.isToday ? "#2563eb" : "none"}
                        strokeDasharray={d.isToday ? "3 3" : undefined}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>

        {/* Today so far */}
        <Card className="lg:col-span-4">
          <CardBody className="p-5 flex flex-col h-full">
            <p className="text-xs text-slate-500 dark:text-slate-400">Today so far · Total Sales</p>
            <div className="flex flex-wrap items-baseline gap-2 mt-1">
              <span className="text-2xl font-bold text-slate-900 dark:text-slate-100">{formatCurrency(today.total)}</span>
              <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${delta == null ? "text-slate-400" : delta >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                {delta != null && (delta >= 0 ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />)}
                {delta != null ? `${Math.abs(delta)}%` : "—"}
                <span className="font-normal text-slate-500 dark:text-slate-400">vs {compareName}</span>
              </span>
            </div>

            <div className="inline-flex w-fit rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800/60 mt-4">
              {([
                { key: "yesterday", label: "vs Yesterday" },
                { key: "lastWeek", label: `vs Last ${today.lastWeekLabel}` },
              ] as const).map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setCompare(c.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${
                    compare === c.key
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-4">by midnight · Today</p>
            <div style={{ height: 220 }} className="mt-1 -ml-2">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={today.hourly} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="hour"
                    type="number"
                    domain={[0, 23]}
                    ticks={[0, 6, 12, 18, 23]}
                    tickFormatter={(h) => hourLabel(Number(h))}
                    tick={{ fontSize: 10, fill: "#94a3b8" }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} tickLine={false} axisLine={false} width={38} tickFormatter={formatAxis} />
                  <Tooltip content={<HourlyTooltip compare={compare} lastWeekLabel={today.lastWeekLabel} />} />
                  <Line type="monotone" dataKey="today" name="Today" stroke="#2563eb" strokeWidth={2} dot={false} activeDot={{ r: 4 }} connectNulls={false} />
                  <Line
                    type="monotone"
                    dataKey={compareKey}
                    name={compare === "yesterday" ? "Yesterday" : `Last ${today.lastWeekLabel}`}
                    stroke="#f97316"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-3 gap-3 mt-auto pt-4 border-t border-slate-100 dark:border-slate-700/60">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Credit sales</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{formatCurrency(today.credit)}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Bills today</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{today.bills}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Yesterday (full day)</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{formatCurrency(today.yesterdayTotal)}</p>
              </div>
            </div>
          </CardBody>
        </Card>
      </div>

      {/* This month */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">This month</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {now.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
          <StatCard
            label="Revenue this month"
            value={<span>{formatCurrency(data.kpis.revenueThisMonth)} <Delta v={data.kpis.revenueMonthDelta} /></span>}
            icon={<Wallet className="w-4 h-4" />}
          />
          <StatCard
            label="Gross profit"
            value={`${formatCurrency(data.kpis.grossProfit)}`}
            icon={<Wallet className="w-4 h-4" />}
            valueClassName="text-2xl"
          />
          <StatCard
            label="Cash position"
            value={formatCurrency(data.kpis.cashPosition.cash + data.kpis.cashPosition.bank)}
            icon={<Wallet className="w-4 h-4" />}
          />
          <StatCard
            label="Receivables"
            value={formatCurrency(data.risks.accountsReceivable.outstanding)}
            icon={<Wallet className="w-4 h-4" />}
          />
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 mb-5">
          <Card className="xl:col-span-8">
            <CardHeader>
              <CardTitle><Sparkles className="w-4 h-4 inline mr-1 text-sales" /> AI Executive Briefing</CardTitle>
            </CardHeader>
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

          <Card className="xl:col-span-4">
            <CardHeader><CardTitle>Risk watch</CardTitle></CardHeader>
            <CardBody className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">Receivables</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{formatCurrency(data.risks.accountsReceivable.overdue90)} over 90d · {data.risks.accountsReceivable.overLimit} over limit</p>
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(data.risks.accountsReceivable.outstanding)}</p>
              </div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">Inventory risk</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{data.risks.inventory.critical} critical · {data.risks.inventory.transferOpportunities} transfers</p>
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{data.risks.inventory.atRisk} at risk</p>
              </div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">Purchasing</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{formatCurrency(data.risks.purchasing.openPOValue)} committed</p>
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{data.risks.purchasing.openPOs} open POs</p>
              </div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">Delivery</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{data.risks.delivery.delayed} delayed · {data.risks.delivery.failed} failed</p>
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{data.risks.delivery.successRate != null ? `${data.risks.delivery.successRate}%` : "—"}</p>
              </div>
            </CardBody>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
          <Card>
            <CardHeader><CardTitle>Revenue by category</CardTitle></CardHeader>
            <CardBody>
              <div className="space-y-2.5">
                {data.charts.revenueByCategory.map((c) => (
                  <div key={c.category}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600 dark:text-slate-300 truncate">{c.category}</span>
                      <span className="font-medium">{formatCurrency(c.total)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                      <div className="h-full rounded-full bg-blue-600" style={{ width: `${(c.total / maxCat) * 100}%` }} />
                    </div>
                  </div>
                ))}
                {data.charts.revenueByCategory.length === 0 && <p className="text-sm text-slate-400">No sales yet.</p>}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader><CardTitle>Sales by outlet</CardTitle></CardHeader>
            <CardBody>
              <div className="space-y-2.5">
                {data.charts.salesByOutlet.map((o) => {
                  const maxOutlet = Math.max(1, ...data.charts.salesByOutlet.map((x) => x.total));
                  return (
                    <div key={o.outlet}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-slate-600 dark:text-slate-300 truncate">{o.outlet}</span>
                        <span className="font-medium">{formatCurrency(o.total)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${(o.total / maxOutlet) * 100}%` }} />
                      </div>
                    </div>
                  );
                })}
                {data.charts.salesByOutlet.length === 0 && <p className="text-sm text-slate-400">No outlet sales yet.</p>}
              </div>
            </CardBody>
          </Card>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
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
    </div>
  );
}
