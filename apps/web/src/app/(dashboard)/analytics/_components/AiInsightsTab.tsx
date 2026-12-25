"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, AlertTriangle, Clock, ChefHat, CreditCard, Flame, Landmark, Link2, Package, PieChart, Sparkles, Star, Tag, TrendingUp, Truck, Users, Wallet, Wrench, Zap, ArrowLeftRight, Snowflake } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { Card, CardHeader, CardTitle, CardBody, EmptyState, Skeleton, TableScroll, TableContainer, Table, THead, TBody, Tr, Th, Td } from "@/components/ui";

export interface Insight {
  id: string;
  type: string;
  category?: "sales" | "inventory" | "customers" | "operations" | "payments" | "finance" | "purchasing" | "loyalty";
  severity: "positive" | "neutral" | "warning";
  title: string;
  body: string;
  confidence?: number;
  impact?: "low" | "medium" | "high";
  priority?: number;
  recommendation?: string;
  risk?: string;
  basis?: string;
  action?: { label: string; href: string };
  deltaPct?: number | null;
  metrics?: { label: string; value: string }[];
  items?: { label: string; value: string; sub?: string }[];
}

export interface InsightsResponse {
  generatedAt: string;
  range: { startDate: string; endDate: string; days: number };
  revenue: number;
  saleCount: number;
  insights: Insight[];
}

const TYPE_ICON: Record<string, React.ReactNode> = {
  overview: <TrendingUp className="w-4 h-4" />,
  products: <Package className="w-4 h-4" />,
  timing: <Clock className="w-4 h-4" />,
  pricing: <Tag className="w-4 h-4" />,
  mix: <PieChart className="w-4 h-4" />,
  flow: <Users className="w-4 h-4" />,
  customers: <Star className="w-4 h-4" />,
  inventory: <Package className="w-4 h-4" />,
  margin: <TrendingUp className="w-4 h-4" />,
  credit: <Landmark className="w-4 h-4" />,
  payments: <CreditCard className="w-4 h-4" />,
  waiter: <Users className="w-4 h-4" />,
  cashier: <Wallet className="w-4 h-4" />,
  kitchen: <ChefHat className="w-4 h-4" />,
  cleaner: <Sparkles className="w-4 h-4" />,
  supplier_risk: <AlertTriangle className="w-4 h-4" />,
  price_increase: <TrendingUp className="w-4 h-4" />,
  dependence: <Link2 className="w-4 h-4" />,
  reorder: <Package className="w-4 h-4" />,
  supplier_ranking: <Star className="w-4 h-4" />,
  credit_recovery: <Landmark className="w-4 h-4" />,
  spend_concentration: <PieChart className="w-4 h-4" />,
  nearing_tier: <Star className="w-4 h-4" />,
  vip_churn: <Users className="w-4 h-4" />,
  upgrade_value: <TrendingUp className="w-4 h-4" />,
  stockout_prediction: <AlertTriangle className="w-4 h-4" />,
  overstock_detection: <Snowflake className="w-4 h-4" />,
  transfer_opportunity: <ArrowLeftRight className="w-4 h-4" />,
  delivery: <Truck className="w-4 h-4" />,
  asset: <Wrench className="w-4 h-4" />,
  station_bottleneck: <Flame className="w-4 h-4" />,
  rush_hour_prediction: <Clock className="w-4 h-4" />,
  menu_prep_analysis: <ChefHat className="w-4 h-4" />,
  workload_balance: <ArrowLeftRight className="w-4 h-4" />,
  kitchen_delay: <AlertTriangle className="w-4 h-4" />,
};

const SEVERITY_TONE: Record<string, { bar: string; badge: string; badgeText: string }> = {
  positive: { bar: "bg-emerald-400", badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400", badgeText: "Positive" },
  warning: { bar: "bg-amber-400", badge: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400", badgeText: "Watch out" },
  neutral: { bar: "bg-slate-300 dark:bg-slate-600", badge: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300", badgeText: "Info" },
};

const IMPACT_TONE: Record<string, string> = {
  high: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400",
  medium: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  low: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

const LEVEL_TONE: Record<string, string> = {
  CRITICAL: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400",
  HIGH: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  MEDIUM: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
};

function confidenceColor(c?: number): string {
  if (c == null) return "bg-slate-300 dark:bg-slate-600";
  if (c >= 75) return "bg-emerald-500";
  if (c >= 45) return "bg-amber-500";
  return "bg-slate-400";
}

export function InsightCard({ insight }: { insight: Insight }) {
  const tone = SEVERITY_TONE[insight.severity] || SEVERITY_TONE.neutral;
  const up = (insight.deltaPct ?? 0) >= 0;
  const hasLevelItems = (insight.type === "inventory" || insight.type === "reorder" || insight.type === "stockout_prediction") && insight.items?.some((i) => i.sub?.includes("CRITICAL") || i.sub?.includes("HIGH") || i.sub?.includes("MEDIUM"));
  return (
    <div className="rounded-2xl bg-white dark:bg-slate-800 card-shadow overflow-hidden border border-slate-100 dark:border-slate-700">
      <div className={`h-1 ${tone.bar}`} />
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-sales-light dark:bg-sales/20 flex items-center justify-center text-sales shrink-0">
              {TYPE_ICON[insight.type] || <Zap className="w-4 h-4" />}
            </div>
            <h4 className="font-bold text-slate-800 dark:text-slate-100 leading-tight">{insight.title}</h4>
          </div>
          <span className={`shrink-0 text-[11px] font-semibold px-2 py-1 rounded-full ${tone.badge}`}>{tone.badgeText}</span>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 mt-3">{insight.body}</p>

        {(insight.confidence != null || insight.impact) && (
          <div className="flex items-center gap-3 mt-3">
            {insight.confidence != null && (
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">Confidence</span>
                <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div className={`h-full rounded-full ${confidenceColor(insight.confidence)}`} style={{ width: `${insight.confidence}%` }} />
                </div>
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 w-8 text-right">{insight.confidence}%</span>
              </div>
            )}
            {insight.impact && (
              <span className={`shrink-0 text-[11px] font-semibold px-2 py-1 rounded-full uppercase ${IMPACT_TONE[insight.impact] || IMPACT_TONE.low}`}>
                {insight.impact}
              </span>
            )}
          </div>
        )}

        {insight.deltaPct != null && (
          <div className="mt-3">
            <span className={`inline-flex items-center gap-1 text-xs font-semibold ${up ? "text-emerald-600" : "text-red-600"}`}>
              {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
              {Math.abs(insight.deltaPct)}% vs prior period
            </span>
          </div>
        )}

        {(insight.recommendation || insight.risk) && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/40 p-3 space-y-1.5">
            {insight.recommendation && (
              <p className="text-sm text-emerald-800 dark:text-emerald-200">
                <span className="font-semibold">Recommendation: </span>{insight.recommendation}
              </p>
            )}
            {insight.risk && (
              <p className="text-xs text-red-700 dark:text-red-300">
                <span className="font-semibold">Risk: </span>{insight.risk}
              </p>
            )}
          </div>
        )}

        {insight.metrics && insight.metrics.length > 0 && (
          <div className={`grid mt-4 ${insight.metrics.length === 2 ? "grid-cols-2" : insight.metrics.length === 3 ? "grid-cols-3" : "grid-cols-2"} gap-2`}>
            {insight.metrics.map((m) => (
              <div key={m.label} className="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-2.5">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{m.label}</p>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate mt-0.5">{m.value}</p>
              </div>
            ))}
          </div>
        )}

        {insight.items && insight.items.length > 0 && (
          <div className="mt-4">
            {insight.items.slice(0, 5).map((item, idx) => {
              const level = hasLevelItems
                ? ["CRITICAL", "HIGH", "MEDIUM"].find((l) => item.sub?.includes(l))
                : undefined;
              return (
                <div key={idx} className={`flex items-center justify-between gap-3 py-2 ${idx > 0 ? "border-t border-slate-100 dark:border-slate-700" : ""}`}>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">{item.label}</p>
                    {item.sub && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">{item.sub}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {level && <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${LEVEL_TONE[level] || ""}`}>{level}</span>}
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{item.value}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {(insight.basis || insight.action) && (
          <div className="flex items-center justify-between gap-3 mt-4 pt-3 border-t border-slate-100 dark:border-slate-700">
            {insight.basis && <p className="text-[11px] text-slate-400 dark:text-slate-500">{insight.basis}</p>}
            {insight.action && (
              <a
                href={insight.action.href}
                className="shrink-0 text-xs font-semibold text-sales hover:underline whitespace-nowrap"
              >
                {insight.action.label} &rarr;
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function AiInsightsTab({ startDate, endDate, outletQuery }: { startDate: string; endDate: string; outletQuery: string }) {
  const [data, setData] = useState<InsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api
      .get<InsightsResponse>(`/ai-insights?startDate=${startDate}&endDate=${endDate}${outletQuery}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [startDate, endDate, outletQuery]);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-72 w-full" />;
  if (!data) return <EmptyState icon={<Sparkles className="w-8 h-8" />} title="No insights available" />;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Revenue (period)</p>
          <p className="text-2xl font-bold mt-0.5">{formatCurrency(data.revenue)}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Sales</p>
          <p className="text-2xl font-bold mt-0.5">{data.saleCount}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Period</p>
          <p className="text-lg font-bold mt-0.5">{data.range.days} days</p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {data.range.startDate} to {data.range.endDate}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Insights</p>
          <p className="text-2xl font-bold mt-0.5">{data.insights.length}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Generated {new Date(data.generatedAt).toLocaleTimeString()}
          </p>
        </div>
      </div>

      {data.insights.length === 0 ? (
        <EmptyState icon={<Sparkles className="w-8 h-8" />} title="Nothing to report yet" description="No insights could be derived from this period's data." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {data.insights.map((insight) => (
            <InsightCard key={insight.id} insight={insight} />
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Insight methodology</CardTitle>
        </CardHeader>
        <CardBody>
          <TableContainer>
            <TableScroll>
              <Table>
                <THead>
                  <Tr><Th>Signal</Th><Th>Rule</Th></Tr>
                </THead>
                <TBody>
                  <Tr><Td>Top / rising / declining</Td><Td>Units sold vs previous equal-length period (net of refunds).</Td></Tr>
                  <Tr><Td>Peak hours</Td><Td>Revenue binned by local hour across the period.</Td></Tr>
                  <Tr><Td>Anomalies</Td><Td>Days that deviate more than 40% from the period's daily average.</Td></Tr>
                  <Tr><Td>Price bands</Td><Td>Revenue and units grouped by item unit price.</Td></Tr>
                  <Tr><Td>Category mix</Td><Td>Revenue share per category with prior-period delta.</Td></Tr>
                  <Tr><Td>Funnel &amp; no-shows</Td><Td>Waitlist seated rate and reservation no-show rate.</Td></Tr>
                  <Tr><Td>Loyalty</Td><Td>Share of active customers with multiple visits and top spender.</Td></Tr>
                  <Tr><Td>Stockout risk</Td><Td>Stock projected out in &le;14 days from current sales velocity (CRITICAL &le;3d, HIGH &le;7d, MEDIUM &le;14d). Only triggers on real volume.</Td></Tr>
                  <Tr><Td>Margin analysis</Td><Td>Profit = net sales (after discounts/refunds) minus cost; flags thin-margin high-volume items.</Td></Tr>
                  <Tr><Td>Customer churn</Td><Td>Regulars (&ge;2 prior visits) inactive 30 days, with estimated monthly revenue loss.</Td></Tr>
                  <Tr><Td>Credit risk</Td><Td>Outstanding receivables bucketed by age (0-30 / 31-60 / 60+ days).</Td></Tr>
                  <Tr><Td>Reservation quality</Td><Td>No-show rate broken down by day/time slot vs the period average.</Td></Tr>
                  <Tr><Td>Payment mix</Td><Td>Revenue share by normalized payment method vs the previous period.</Td></Tr>
                </TBody>
              </Table>
            </TableScroll>
          </TableContainer>
        </CardBody>
      </Card>
    </div>
  );
}