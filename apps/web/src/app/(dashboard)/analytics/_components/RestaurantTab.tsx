"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, ChevronDown, ChevronRight, Download, UtensilsCrossed } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { StatCard, Card, CardHeader, CardTitle, CardBody, EmptyState, Skeleton } from "@/components/ui";
import { LineChartCard, BarChartCard, DonutChartCard, HorizontalBarCard } from "@/components/analytics/charts";
import { exportCsv, type RestaurantResponse, type TimelineResponse } from "./shared";

function toMin(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function fmtMin(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export default function RestaurantTab({
  startDate, endDate, timelineDate, setTimelineDate, outletQuery,
}: { startDate: string; endDate: string; timelineDate: string; setTimelineDate: (d: string) => void; outletQuery: string }) {
  const [kpi, setKpi] = useState<RestaurantResponse | null>(null);
  const [timeline, setTimeline] = useState<TimelineResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get<RestaurantResponse>(`/analytics/restaurant?startDate=${startDate}&endDate=${endDate}${outletQuery}`),
      api.get<TimelineResponse>(`/analytics/timeline?date=${timelineDate}${outletQuery}`),
    ]).then(([k, t]) => { setKpi(k); setTimeline(t); }).catch(() => {}).finally(() => setLoading(false));
  }, [startDate, endDate, timelineDate, outletQuery]);

  useEffect(() => { load(); }, [load]);

  const hours = useMemo(() => {
    if (!timeline) return [] as string[];
    const open = toMin(timeline.openingHour);
    const close = toMin(timeline.closingHour);
    const out: string[] = [];
    for (let m = open; m <= close; m += 60) out.push(fmtMin(m));
    return out;
  }, [timeline]);

  const totalSpan = useMemo(() => {
    if (!timeline) return 0;
    return toMin(timeline.closingHour) - toMin(timeline.openingHour);
  }, [timeline]);

  if (loading && !kpi) return <Skeleton className="h-72 w-full" />;
  if (!kpi) return <EmptyState icon={<UtensilsCrossed className="w-8 h-8" />} title="No restaurant data" />;

  const s = kpi.summary;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Revenue" value={formatCurrency(s.revenue)} variant="primary" />
        <StatCard label="Credit" value={formatCurrency(s.credit)} />
        <StatCard label="Orders" value={s.orders} />
        <StatCard label="Avg Order" value={formatCurrency(s.avgOrder)} />
        <StatCard label="Tables Used" value={s.tablesUsed} />
        <StatCard label="Reservations" value={s.reservations} variant="info" />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Dine-in</p><p className="text-lg font-bold mt-0.5">{s.dineIn}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">QR Orders</p><p className="text-lg font-bold mt-0.5">{s.qr}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Counter</p><p className="text-lg font-bold mt-0.5">{s.counter}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Delivery</p><p className="text-lg font-bold mt-0.5">{s.delivery}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 p-4">
          <p className="text-xs text-slate-500 font-medium">Avg Party Size</p><p className="text-lg font-bold mt-0.5 text-indigo-700 dark:text-indigo-300">{kpi.avgPartySize} guests</p>
        </div>
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 p-4">
          <p className="text-xs text-slate-500 font-medium">Reservation Conversion</p><p className="text-lg font-bold mt-0.5 text-emerald-700 dark:text-emerald-300">{kpi.reservationConversion}%</p>
        </div>
        <div className="rounded-2xl bg-sky-50 dark:bg-sky-950/40 p-4">
          <p className="text-xs text-slate-500 font-medium">Waitlist Conversion</p><p className="text-lg font-bold mt-0.5 text-sky-700 dark:text-sky-300">{kpi.waitlistConversion}%</p>
        </div>
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 p-4">
          <p className="text-xs text-slate-500 font-medium">Waitlist</p>
          <p className="text-lg font-bold mt-0.5 text-amber-700 dark:text-amber-300">{kpi.waitlist.waiting} waiting</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{kpi.waitlist.seated} seated · {kpi.waitlist.total} total</p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <LineChartCard title="Revenue Trend" data={kpi.revenueByDay} xKey="date"
          series={[{ key: "revenue", name: "Revenue", color: "#6366f1" }]} currency height={280} />
        <BarChartCard title="Revenue by Hour" data={kpi.revenueByHour} xKey="label"
          series={[{ key: "revenue", name: "Revenue", color: "#6366f1" }]} currency height={280} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <DonutChartCard title="Orders by Source" data={kpi.ordersBySource.map((o) => ({ name: o.label, value: o.orders }))} height={280} />
        <HorizontalBarCard title="Top Dishes" data={kpi.topDishes} xKey="name" valueKey="revenue" currency height={280} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Reservations</CardTitle>
            <button
              onClick={() => exportCsv("reservations-summary.csv", [
                { key: "total", label: "Total" }, { key: "confirmed", label: "Confirmed" }, { key: "seated", label: "Seated" },
                { key: "completed", label: "Completed" }, { key: "cancelled", label: "Cancelled" }, { key: "online", label: "Online" },
              ], [kpi.reservations])}
              className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center gap-1">
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </CardHeader>
          <CardBody>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-sky-50 py-4"><p className="text-2xl font-bold text-sky-700">{kpi.reservations.total}</p><p className="text-xs text-slate-500">Total</p></div>
              <div className="rounded-xl bg-emerald-50 py-4"><p className="text-2xl font-bold text-emerald-700">{kpi.reservations.confirmed}</p><p className="text-xs text-slate-500">Confirmed</p></div>
              <div className="rounded-xl bg-indigo-50 py-4"><p className="text-2xl font-bold text-indigo-700">{kpi.reservations.online}</p><p className="text-xs text-slate-500">Online</p></div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3 text-center">
              <div><p className="text-lg font-semibold text-slate-700">{kpi.reservations.seated}</p><p className="text-xs text-slate-500">Seated</p></div>
              <div><p className="text-lg font-semibold text-slate-700">{kpi.reservations.completed}</p><p className="text-xs text-slate-500">Completed</p></div>
              <div><p className="text-lg font-semibold text-slate-700">{kpi.reservations.cancelled}</p><p className="text-xs text-slate-500">Cancelled</p></div>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Kitchen Summary</CardTitle>
          </CardHeader>
          <CardBody>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-xl bg-orange-50 py-4"><p className="text-2xl font-bold text-orange-700">{kpi.kitchen.total}</p><p className="text-xs text-slate-500">Orders</p></div>
              <div className="rounded-xl bg-green-50 py-4"><p className="text-2xl font-bold text-green-700">{kpi.kitchen.completed}</p><p className="text-xs text-slate-500">Completed</p></div>
            </div>
            <p className="text-xs text-slate-400 mt-4">Tax {formatCurrency(s.tax)} · Discounts {formatCurrency(s.discount)}</p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Floor Timeline</CardTitle>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-slate-400" />
              <input type="date" value={timelineDate} onChange={(e) => setTimelineDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:ring-2 focus:ring-sales" />
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-sky-400" /> Reservation</span>
              <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-emerald-500" /> Seated</span>
              <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-amber-400" /> Sale</span>
            </div>
          </div>
        </CardHeader>
        <CardBody>
          {!timeline || timeline.tables.length === 0 ? (
            <EmptyState icon={<UtensilsCrossed className="w-8 h-8" />} title="No tables" />
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[760px]">
                <div className="flex items-center mb-1">
                  <div className="w-48 shrink-0 pr-3" />
                  <div className="flex-1 flex">
                    {hours.map((h) => (
                      <div key={h} className="flex-1 text-center text-[10px] text-slate-400 border-l border-slate-100">{h}</div>
                    ))}
                  </div>
                </div>
                {timeline.tables.map((table) => (
                  <div key={table.id} className="border-t border-slate-100 last:border-b">
                    <div className="flex items-center py-1 cursor-pointer group" onClick={() => setExpanded(expanded === table.id ? null : table.id)}>
                      <div className="w-48 shrink-0 pr-3 flex items-center justify-between">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
                            {table.name}
                            <span className={`w-2 h-2 rounded-full ${table.status === "occupied" ? "bg-amber-400" : table.status === "available" || table.status === "free" ? "bg-emerald-400" : "bg-slate-300"}`} />
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {table.seats} seats{table.sectionName ? ` · ${table.sectionName}` : ""}{table.floorName ? ` · ${table.floorName}` : ""}
                          </p>
                        </div>
                        {expanded === table.id
                          ? <ChevronDown className="w-4 h-4 text-slate-300 shrink-0" />
                          : <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />}
                      </div>
                      <div className="flex-1 relative h-9 bg-slate-50/70 rounded overflow-visible">
                        {table.reservations.map((r, i) => {
                          const start = toMin(r.time);
                          const left = ((start - toMin(timeline.openingHour)) / totalSpan) * 100;
                          const width = Math.max((120 / totalSpan) * 100, 1);
                          return (
                            <div key={i}
                              title={`${r.time} — ${r.customerName} (${r.guestCount} guests) [${r.status}]`}
                              className="absolute top-1 h-7 bg-sky-400/85 text-white text-[9px] leading-7 text-center rounded truncate px-1"
                              style={{ left: `${left}%`, width: `${width}%` }}>
                              {r.time} {r.customerName}
                            </div>
                          );
                        })}
                        {table.activities.filter((a) => a.type === "seated").map((a, i) => {
                          const start = toMin(a.local);
                          const next = table.activities.find((b) => b.at > a.at && ["paid", "cleaning_started", "cleaning_assigned"].includes(b.type));
                          const end = next ? toMin(next.local) : Math.min(start + 120, toMin(timeline.closingHour));
                          const left = ((start - toMin(timeline.openingHour)) / totalSpan) * 100;
                          const width = Math.max(((end - start) / totalSpan) * 100, 0.8);
                          return (
                            <div key={`seat-${i}`}
                              title={`Seated ${a.local}${next ? ` — paid ${next.local}` : ""}${a.message ? ` (${a.message})` : ""}`}
                              className="absolute top-1 h-7 bg-emerald-500/80 text-white text-[9px] leading-7 text-center rounded truncate px-1"
                              style={{ left: `${left}%`, width: `${width}%` }}>
                              {a.local}
                            </div>
                          );
                        })}
                        {table.sales.map((sa, i) => {
                          const start = toMin(sa.local);
                          const left = ((start - toMin(timeline.openingHour)) / totalSpan) * 100;
                          const width = Math.max((30 / totalSpan) * 100, 0.8);
                          return (
                            <div key={`sale-${i}`}
                              title={`${sa.local} — ${formatCurrency(sa.total)}${sa.note ? ` (${sa.note})` : ""}`}
                              className="absolute top-1 h-7 bg-amber-400/85 text-white text-[9px] leading-7 text-center rounded truncate px-1"
                              style={{ left: `${left}%`, width: `${width}%` }}>
                              {formatCurrency(sa.total)}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    {expanded === table.id && (
                      <div className="mx-2 mb-3 px-4 py-3 bg-slate-50 rounded-xl text-sm space-y-3">
                        <div>
                          <p className="text-xs font-semibold text-slate-500 mb-1.5">Reservations ({table.reservations.length})</p>
                          {table.reservations.length === 0 ? <p className="text-slate-400 text-xs">None</p> : (
                            <ul className="space-y-1">
                              {table.reservations.map((r) => (
                                <li key={r.id} className="text-slate-700 flex items-center gap-2">
                                  <span className="font-semibold">{r.time}</span>
                                  <span>{r.customerName}</span>
                                  <span className="text-slate-400">· {r.guestCount} guests</span>
                                  <span className={`text-[10px] px-1.5 py-0.5 rounded ${r.status === "confirmed" ? "bg-sky-100 text-sky-700" : r.status === "seated" ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>{r.status}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-slate-500 mb-1.5">Sales ({table.sales.length})</p>
                          {table.sales.length === 0 ? <p className="text-slate-400 text-xs">None</p> : (
                            <ul className="space-y-1">
                              {table.sales.map((sa, i) => (
                                <li key={i} className="text-slate-700 flex items-center gap-2">
                                  <span className="font-semibold">{sa.local}</span>
                                  <span>{formatCurrency(sa.total)}</span>
                                  {sa.note && <span className="text-slate-400 text-xs truncate max-w-[240px]">{sa.note}</span>}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
