"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, CalendarDays, TrendingUp } from "lucide-react";
import {
  ResponsiveContainer, AreaChart, Area, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from "recharts";
import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { Card, CardBody, CardHeader, CardTitle, EmptyState, Skeleton, FilterChip, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td } from "@/components/ui";

interface SummaryResponse {
  range: { startDate: string; endDate: string; days: number; previousStartDate: string; previousEndDate: string };
  selectedDate: string;
  metrics: Record<string, { value: number; previous: number; pct: number | null }>;
  selectedDateSummary: {
    date: string; label: string; revenueExTax: number; cost: number; profit: number;
    taxCollected: number; salesIncTax: number; salesCount: number;
  };
  trend: { date: string; label: string; revenueExTax: number; cost: number; profit: number; salesIncTax: number; orders: number }[];
  hourly: { hour: number; label: string; revenueExTax: number; cost: number; profit: number; orders: number }[];
  breakdowns: {
    products: any[]; brands: any[]; categories: any[]; suppliers: any[]; customers: any[]; paymentMethods: any[];
  };
  inventory: {
    totalProducts: number; totalUnits: number; totalValue: number; retailValue: number;
    outOfStock: number; lowStock: number; topValue: any[];
  };
}

const SUB_TABS = [
  { key: "summary", label: "Summary" },
  { key: "products", label: "Products" },
  { key: "brands", label: "Brands" },
  { key: "categories", label: "Categories" },
  { key: "suppliers", label: "Suppliers" },
  { key: "customers", label: "Customers" },
  { key: "payments", label: "Payments" },
  { key: "inventory", label: "Inventory" },
];

const CHART_COLORS = { revenue: "#2563eb", cost: "#f59e0b", profit: "#8b5cf6" };

function fmtDateLabel(key: string) {
  try {
    return new Date(key + "T00:00:00.000Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  } catch { return key; }
}

function fmtAxis(n: number) {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (Math.abs(v) >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
  return String(Math.round(v));
}

function DeltaBadge({ pct }: { pct: number | null }) {
  if (pct == null) return <span className="text-[11px] text-slate-400">—</span>;
  const up = pct >= 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${up ? "text-emerald-600" : "text-red-600"}`}>
      {up ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-slate-900 text-white px-3 py-2 text-xs shadow-lg min-w-[150px]">
      <p className="font-semibold mb-1">{label}</p>
      {payload.map((p: any, i: number) => (
        <p key={i} className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: p.color || p.stroke || p.fill }} />{p.name}</span>
          <span className="font-medium">{formatCurrency(Number(p.value) || 0)}</span>
        </p>
      ))}
    </div>
  );
}

function MetricCard({ label, value, pct, active, onClick, format = "currency" }: { label: string; value: number; pct: number | null; active?: boolean; onClick?: () => void; format?: "currency" | "count" | "percent" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left rounded-xl border p-4 transition ${active ? "border-blue-500 ring-1 ring-blue-500 bg-white dark:bg-slate-800" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600"}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
        <DeltaBadge pct={pct} />
      </div>
      <p className="text-xl font-bold text-slate-800 dark:text-slate-100 mt-1.5">
        {format === "currency" ? formatCurrency(value) : format === "percent" ? `${Number(value).toFixed(2)}%` : Number(value).toLocaleString()}
      </p>
    </button>
  );
}

export default function SummaryTab({ startDate, endDate, outletQuery }: { startDate: string; endDate: string; outletQuery: string }) {
  const [data, setData] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [subTab, setSubTab] = useState("summary");
  const [selectedDate, setSelectedDate] = useState(endDate);
  const [chartMode, setChartMode] = useState<"range" | "hourly">("range");
  const requestSeq = useRef(0);

  useEffect(() => { setSelectedDate(endDate); }, [endDate]);

  const load = useCallback(() => {
    const seq = ++requestSeq.current;
    setLoading(true);
    const params = new URLSearchParams();
    params.set("startDate", startDate);
    params.set("endDate", endDate);
    if (selectedDate) params.set("date", selectedDate);
    const q = outletQuery ? `&${outletQuery.replace(/^&/, "")}` : "";
    api.get<SummaryResponse>(`/analytics/summary?${params.toString()}${q}`)
      .then((res) => {
        if (seq !== requestSeq.current) return;
        setData(res); setError("");
      })
      .catch((err: any) => {
        if (seq !== requestSeq.current) return;
        setError(err?.message || "Failed to load analytics");
      })
      .finally(() => { if (seq === requestSeq.current) setLoading(false); });
  }, [startDate, endDate, selectedDate, outletQuery]);

  useEffect(() => { load(); }, [load]);

  const m = data?.metrics;
  const rangeLabel = useMemo(() => {
    if (!data) return "";
    return `${fmtDateLabel(data.range.startDate)} – ${fmtDateLabel(data.range.endDate)}`;
  }, [data]);

  if (loading && !data) return <div className="space-y-4"><Skeleton className="h-80 w-full" /><Skeleton className="h-32 w-full" /></div>;
  if (error && !data) return <EmptyState icon={<TrendingUp className="w-8 h-8" />} title="Unable to load analytics" description={error} />;
  if (!data || !m) return null;

  const activeMetric = m.revenueExTax;
  const trendData = data.trend;
  const hourlyData = data.hourly;
  const comparisonData = chartMode === "range"
    ? trendData
    : hourlyData.map((h) => ({ ...h, date: h.label, salesIncTax: 0 }));

  const breakdownRows = () => {
    switch (subTab) {
      case "products": return data.breakdowns.products;
      case "brands": return data.breakdowns.brands;
      case "categories": return data.breakdowns.categories;
      case "suppliers": return data.breakdowns.suppliers;
      case "customers": return data.breakdowns.customers;
      default: return [];
    }
  };

  return (
    <div className="space-y-5">
      {/* Internal section tabs like the competitor summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-2">
        <div className="flex flex-wrap gap-1">
          {SUB_TABS.map((t) => (
            <button key={t.key} type="button" onClick={() => setSubTab(t.key)}
              className={`px-3 py-2 text-sm font-medium rounded-t-lg border-b-2 -mb-[9px] transition ${subTab === t.key ? "border-slate-900 text-slate-900 dark:border-blue-400 dark:text-slate-100" : "border-transparent text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"}`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <CalendarDays className="w-4 h-4" />
          <span>{rangeLabel}</span>
        </div>
      </div>

      {subTab === "summary" && (
        <>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
              <div>
                <p className="text-sm text-slate-500 dark:text-slate-400">Revenue (Ex. Tax)</p>
                <div className="flex flex-wrap items-baseline gap-2 mt-1">
                  <span className="text-3xl font-bold text-slate-800 dark:text-slate-100">{formatCurrency(activeMetric.value)}</span>
                  <DeltaBadge pct={activeMetric.pct} />
                  <span className="text-xs text-slate-400">from {fmtDateLabel(data.range.previousStartDate)} – {fmtDateLabel(data.range.previousEndDate)}</span>
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className="flex gap-1.5">
                  <FilterChip active={chartMode === "range"} onClick={() => setChartMode("range")}>Date range</FilterChip>
                  <FilterChip active={chartMode === "hourly"} onClick={() => setChartMode("hourly")}>Hourly</FilterChip>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-500">
                  Selected date
                  <input type="date" value={selectedDate} min={startDate} max={endDate}
                    onChange={(e) => { if (e.target.value) setSelectedDate(e.target.value); }}
                    className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs" />
                </label>
              </div>
            </div>

            {chartMode === "range" ? (
              <>
                <p className="text-xs text-slate-400 mb-2">{fmtDateLabel(data.selectedDate)} · so far</p>
                <p className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">{formatCurrency(data.selectedDateSummary.revenueExTax)}</p>
                <div style={{ height: 320 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trendData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="revenueAreaFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={CHART_COLORS.revenue} stopOpacity={0.18} />
                          <stop offset="100%" stopColor={CHART_COLORS.revenue} stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} minTickGap={18} />
                      <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} width={48} tickFormatter={fmtAxis} />
                      <Tooltip content={<ChartTooltip />} />
                      <Area type="monotone" dataKey="revenueExTax" name="Revenue (Ex. Tax)" stroke={CHART_COLORS.revenue} strokeWidth={2} fill="url(#revenueAreaFill)" dot={{ r: 3, fill: "#fff", stroke: CHART_COLORS.revenue, strokeWidth: 2 }} activeDot={{ r: 5 }} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </>
            ) : (
              <div style={{ height: 320 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={hourlyData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} interval={2} />
                    <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} width={48} tickFormatter={fmtAxis} />
                    <Tooltip content={<ChartTooltip />} />
                    <Line type="monotone" dataKey="revenueExTax" name="Revenue" stroke={CHART_COLORS.revenue} strokeWidth={2.5} dot={{ r: 4, fill: "#fff", stroke: CHART_COLORS.revenue, strokeWidth: 2 }} activeDot={{ r: 5 }} />
                    <Line type="monotone" dataKey="cost" name="Cost" stroke={CHART_COLORS.cost} strokeWidth={2.5} dot={{ r: 4, fill: "#fff", stroke: CHART_COLORS.cost, strokeWidth: 2 }} activeDot={{ r: 5 }} />
                    <Line type="monotone" dataKey="profit" name="Profit" stroke={CHART_COLORS.profit} strokeWidth={2.5} dot={{ r: 4, fill: "#fff", stroke: CHART_COLORS.profit, strokeWidth: 2 }} activeDot={{ r: 5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Selected-date breakdown */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-100">Selected date · {fmtDateLabel(data.selectedDate)}</p>
                <p className="text-xs text-slate-400 mt-0.5">Daily performance for the selected date</p>
              </div>
              <button type="button" onClick={() => setChartMode("hourly")} className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline">
                View hourly chart
              </button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-4">
              {[
                { label: "Revenue (Ex. Tax)", value: formatCurrency(data.selectedDateSummary.revenueExTax) },
                { label: "Cost", value: formatCurrency(data.selectedDateSummary.cost) },
                { label: "Profit", value: formatCurrency(data.selectedDateSummary.profit) },
                { label: "Tax collected", value: formatCurrency(data.selectedDateSummary.taxCollected) },
                { label: "Sales", value: `${data.selectedDateSummary.salesCount} · ${formatCurrency(data.selectedDateSummary.salesIncTax)}` },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-slate-100 dark:border-slate-700/60 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2.5">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{item.label}</p>
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-1">{item.value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Smooth multi-line comparison chart styled like the second reference */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-100">Performance trend</p>
                <p className="text-xs text-slate-400 mt-0.5">Revenue, cost and profit by day · smooth curves with points</p>
              </div>
              <div className="flex gap-1.5">
                {[
                  { key: "range", label: "All" },
                  { key: "hourly", label: "Selected day" },
                ].map((b) => (
                  <button key={b.key} type="button" onClick={() => setChartMode(b.key as any)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium transition ${chartMode === b.key ? "bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400" : "text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700"}`}>
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ height: 280 }} className="mt-2">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={comparisonData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" vertical={false} />
                  <XAxis dataKey={chartMode === "range" ? "label" : "label"} tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} minTickGap={chartMode === "range" ? 18 : 0} interval={chartMode === "range" ? "preserveStartEnd" : 2} />
                  <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} width={48} tickFormatter={fmtAxis} />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend verticalAlign="bottom" iconType="circle" wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Line type="monotone" dataKey="revenueExTax" name="Revenue" stroke={CHART_COLORS.revenue} strokeWidth={2.5} dot={{ r: 4, fill: "#fff", stroke: CHART_COLORS.revenue, strokeWidth: 2 }} activeDot={{ r: 5 }} />
                  <Line type="monotone" dataKey="cost" name="Cost" stroke={CHART_COLORS.cost} strokeWidth={2.5} dot={{ r: 4, fill: "#fff", stroke: CHART_COLORS.cost, strokeWidth: 2 }} activeDot={{ r: 5 }} />
                  <Line type="monotone" dataKey="profit" name="Profit" stroke={CHART_COLORS.profit} strokeWidth={2.5} dot={{ r: 4, fill: "#fff", stroke: CHART_COLORS.profit, strokeWidth: 2 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
            <MetricCard label="Revenue (Ex. Tax)" value={m.revenueExTax.value} pct={m.revenueExTax.pct} active={chartMode === "range"} onClick={() => setChartMode("range")} />
            <MetricCard label="Cost" value={m.cost.value} pct={m.cost.pct} />
            <MetricCard label="Profit" value={m.profit.value} pct={m.profit.pct} />
            <MetricCard label="Discounts" value={m.discounts.value} pct={m.discounts.pct} />
            <MetricCard label="Tax Collected" value={m.taxCollected.value} pct={m.taxCollected.pct} />
            <MetricCard label="Sales (Inc. Tax)" value={m.salesIncTax.value} pct={m.salesIncTax.pct} />
            <MetricCard label="Sales Count" value={m.salesCount.value} pct={m.salesCount.pct} format="count" />
            <MetricCard label="Refund Bills" value={m.refundBills.value} pct={m.refundBills.pct} format="count" />
            <MetricCard label="Void Bills" value={m.voidBills.value} pct={m.voidBills.pct} format="count" />
            <MetricCard label="Average Sale" value={m.avgSale.value} pct={m.avgSale.pct} />
            <MetricCard label="Gross Margin %" value={m.marginPct.value} pct={m.marginPct.pct} format="percent" />
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Selected date</p>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 mt-1">{fmtDateLabel(data.selectedDate)}</p>
              <p className="text-xs text-slate-400 mt-0.5">{data.selectedDateSummary.salesCount} sales · {formatCurrency(data.selectedDateSummary.salesIncTax)}</p>
              <button type="button" onClick={() => setChartMode("hourly")} className="text-xs text-blue-600 dark:text-blue-400 font-medium mt-2 hover:underline">View hourly</button>
            </div>
          </div>
        </>
      )}

      {["products", "brands", "categories", "suppliers", "customers"].includes(subTab) && (() => {
        const rows = breakdownRows();
        const isCustomers = subTab === "customers";
        return (
          <Card>
            <CardHeader>
              <CardTitle className="capitalize">{subTab} performance</CardTitle>
              <p className="text-xs text-slate-400 mt-0.5">{rangeLabel} · {rows.length} result{rows.length === 1 ? "" : "s"}</p>
            </CardHeader>
            <CardBody>
              {rows.length === 0 ? (
                <EmptyState icon={<TrendingUp className="w-8 h-8" />} title={`No ${subTab} data in this period`} />
              ) : (
                <TableContainer>
                  <TableScroll>
                    <Table>
                      <THead>
                        <Tr>
                          <Th>#</Th><Th className="capitalize">{subTab === "categories" ? "Category" : subTab === "suppliers" ? "Supplier" : subTab === "brands" ? "Brand" : subTab === "products" ? "Product" : "Customer"}</Th>
                          {isCustomers ? <><Th className="text-right">Orders</Th><Th className="text-right">Avg order</Th></> : <Th className="text-right">Qty</Th>}
                          <Th className="text-right">Revenue</Th><Th className="text-right">Cost</Th><Th className="text-right">Profit</Th><Th className="text-right">Margin</Th>
                        </Tr>
                      </THead>
                      <TBody>
                        {rows.map((r, i) => (
                          <Tr key={`${r.name}-${i}`}>
                            <Td className="text-slate-400">{i + 1}</Td>
                            <Td className="font-medium">{r.name}</Td>
                            {isCustomers ? <><Td className="text-right">{r.orders}</Td><Td className="text-right">{formatCurrency(r.avgOrder)}</Td></> : <Td className="text-right">{r.qty}</Td>}
                            <Td className="text-right">{formatCurrency(r.revenue)}</Td>
                            <Td className="text-right">{formatCurrency(r.cost)}</Td>
                            <Td className="text-right font-medium">{formatCurrency(r.profit)}</Td>
                            <Td className="text-right">{r.marginPct != null ? `${r.marginPct.toFixed(1)}%` : "—"}</Td>
                          </Tr>
                        ))}
                      </TBody>
                    </Table>
                  </TableScroll>
                </TableContainer>
              )}
            </CardBody>
          </Card>
        );
      })()}

      {subTab === "payments" && (() => {
        const rows = data.breakdowns.paymentMethods || [];
        return (
          <Card>
            <CardHeader>
              <CardTitle>Payment methods</CardTitle>
              <p className="text-xs text-slate-400 mt-0.5">{rangeLabel} · {rows.length} method{rows.length === 1 ? "" : "s"}</p>
            </CardHeader>
            <CardBody>
              {rows.length === 0 ? (
                <EmptyState icon={<TrendingUp className="w-8 h-8" />} title="No payment data in this period" />
              ) : (
                <TableContainer>
                  <TableScroll>
                    <Table>
                      <THead>
                        <Tr>
                          <Th>#</Th><Th>Payment method</Th><Th className="text-right">Orders</Th><Th className="text-right">Revenue (Ex. Tax)</Th><Th className="text-right">Avg order</Th>
                        </Tr>
                      </THead>
                      <TBody>
                        {rows.map((r: any, i: number) => (
                          <Tr key={`${r.method}-${i}`}>
                            <Td className="text-slate-400">{i + 1}</Td>
                            <Td className="font-medium capitalize">{String(r.method || "unknown").replace(/_/g, " ")}</Td>
                            <Td className="text-right">{r.orders}</Td>
                            <Td className="text-right">{formatCurrency(r.revenue)}</Td>
                            <Td className="text-right">{formatCurrency(r.orders ? r.revenue / r.orders : 0)}</Td>
                          </Tr>
                        ))}
                      </TBody>
                    </Table>
                  </TableScroll>
                </TableContainer>
              )}
            </CardBody>
          </Card>
        );
      })()}

      {subTab === "inventory" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <MetricCard label="Tracked products" value={data.inventory.totalProducts} pct={null} format="count" />
            <MetricCard label="Total units" value={data.inventory.totalUnits} pct={null} format="count" />
            <MetricCard label="Inventory cost value" value={data.inventory.totalValue} pct={null} />
            <MetricCard label="Retail value" value={data.inventory.retailValue} pct={null} />
            <MetricCard label="Out of stock" value={data.inventory.outOfStock} pct={null} format="count" />
            <MetricCard label="Low stock" value={data.inventory.lowStock} pct={null} format="count" />
          </div>
          <Card>
            <CardHeader><CardTitle>Top inventory value</CardTitle></CardHeader>
            <CardBody>
              {data.inventory.topValue.length === 0 ? <EmptyState title="No inventory data" /> : (
                <TableContainer>
                  <TableScroll>
                    <Table>
                      <THead><Tr><Th>Product</Th><Th className="text-right">Stock</Th><Th className="text-right">Unit cost</Th><Th className="text-right">Stock value</Th><Th className="text-right">Selling price</Th></Tr></THead>
                      <TBody>
                        {data.inventory.topValue.map((p) => (
                          <Tr key={p.id}>
                            <Td className="font-medium">{p.name}<span className="text-xs text-slate-400 ml-2">{p.sku || ""}</span></Td>
                            <Td className="text-right">{p.stock}</Td>
                            <Td className="text-right">{formatCurrency(p.costPrice)}</Td>
                            <Td className="text-right font-medium">{formatCurrency(p.value)}</Td>
                            <Td className="text-right">{formatCurrency(p.sellingPrice)}</Td>
                          </Tr>
                        ))}
                      </TBody>
                    </Table>
                  </TableScroll>
                </TableContainer>
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
