"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarClock, ChefHat, Clock4, Rows3, Sofa, UtensilsCrossed, Wallet } from "lucide-react";

import { api } from "@/lib/api";
import { useSocketEvent } from "@/lib/socket";
import { formatCurrency } from "@/lib/currency";
import { StatCard, Card, CardHeader, CardTitle, CardBody, EmptyState, Skeleton } from "@/components/ui";
import { BarChartCard, DonutChartCard, HorizontalBarCard } from "@/components/analytics/charts";
import type { DashboardResponse } from "./shared";

function OpsCard({ label, value, sub, variant }: { label: string; value: number; sub?: string; variant?: string }) {
  return (
    <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100 dark:border-slate-700">
      <p className="text-xs text-slate-500 font-medium">{label}</p>
      <p className={`text-2xl font-bold mt-1 ${variant === "occupied" ? "text-amber-600" : variant === "open" ? "text-emerald-600" : "text-slate-800 dark:text-slate-100"}`}>{value}</p>
      {sub && <p className="text-[11px] text-slate-400 mt-0.5">{sub}</p>}
    </div>
  );
}

export default function DashboardTab({ date, outletId, outletQuery }: { date: string; outletId: string | null; outletQuery: string }) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<DashboardResponse>(`/analytics/dashboard?date=${date}${outletQuery}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [date, outletQuery]);

  useEffect(() => { load(); }, [load]);

  useSocketEvent("table:updated", load);
  useSocketEvent("sale:created", load);
  useSocketEvent("reservation:new", load);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-28 w-full" />)}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (!data) return <EmptyState icon={<UtensilsCrossed className="w-8 h-8" />} title="No data" description="Nothing recorded for today yet." />;

  const s = data.summary;
  const o = data.ops;

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Live Restaurant Status — {data.date}</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
          <OpsCard label="Open Tables" value={o.openTables} sub={`of ${o.totalSeats} seats`} variant="open" />
          <OpsCard label="Occupied Tables" value={o.occupiedTables} sub={`${o.occupiedSeats} seats in use`} variant="occupied" />
          <OpsCard label="Reserved" value={o.reservedTables} sub={`${data.reservations.guests} guests expected`} />
          <OpsCard label="Cleaning" value={o.cleaningTables} />
          <OpsCard label="Waitlist" value={o.waitlist} sub={`avg ${Math.round(o.avgWaitMin)} min wait`} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3 mt-3">
          <OpsCard label="Kitchen Queue" value={o.kitchenQueue} sub={`${o.kitchenPreparing} preparing · ${o.kitchenReady} ready`} />
          <OpsCard label="Avg Turnover" value={o.avgTurnoverMin} sub="minutes per table" />
          <OpsCard label="Seat Utilization" value={o.seatsUtilization} sub="%" />
          <OpsCard label="Table Utilization" value={o.tableUtilization} sub="%" />
          <OpsCard label="Covers" value={s.covers} sub="today" />
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Revenue (today)" value={formatCurrency(s.revenue)} icon={<Wallet className="w-5 h-5" />} variant="primary" />
        <StatCard label="Credit" value={formatCurrency(s.credit)} icon={<Wallet className="w-5 h-5" />} />
        <StatCard label="Orders" value={s.orders} icon={<Rows3 className="w-5 h-5" />} />
        <StatCard label="Avg Order" value={formatCurrency(s.avgOrder)} icon={<ReceiptIcon />} />
        <StatCard label="Revenue / Table" value={formatCurrency(s.revenuePerTable)} icon={<Sofa className="w-5 h-5" />} />
        <StatCard label="Revenue / Employee" value={formatCurrency(s.revenuePerEmployee)} icon={<Clock4 className="w-5 h-5" />} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <BarChartCard title="Revenue by Hour" subtitle="Local outlet time" data={data.hourlyRevenue}
          xKey="label" series={[{ key: "value", name: "Revenue", color: "#6366f1" }]} currency height={280} />
        <DonutChartCard title="Sales by Payment Method" data={data.salesByMethod.map((m) => ({ name: m.method, value: m.revenue }))}
          currency height={280} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <HorizontalBarCard title="Top Dishes" data={data.topDishes} xKey="name" valueKey="revenue" currency height={280} />
        <Card>
          <CardHeader>
            <CardTitle>Occupancy by Floor</CardTitle>
            <p className="text-xs text-slate-400 mt-0.5">Utilization of occupied seats vs capacity</p>
          </CardHeader>
          <CardBody>
            {data.occupancyByFloor.length === 0 ? (
              <EmptyState icon={null} title="No floors" />
            ) : (
              <div className="space-y-3">
                {data.occupancyByFloor.map((f) => (
                  <div key={f.id}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="font-medium text-slate-700">{f.name}</span>
                      <span className="text-slate-500 text-xs">{f.occupied} occupied / {f.capacity} seats · {f.utilization}%</span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-500 rounded-full transition-all" style={{ width: `${f.utilization}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Upcoming Reservations</CardTitle>
            <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1"><CalendarClock className="w-3 h-3" /> confirmed for today</p>
          </CardHeader>
          <CardBody>
            {data.upcomingReservations.length === 0 ? (
              <p className="text-sm text-slate-400">No confirmed reservations.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.upcomingReservations.map((r) => (
                  <li key={r.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-slate-700">{r.customerName}</p>
                      <p className="text-xs text-slate-400">{r.guestCount} guests</p>
                    </div>
                    <span className="text-sm font-semibold text-sky-600">{r.time}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Recent Sales</CardTitle>
          </CardHeader>
          <CardBody>
            {data.recentSales.length === 0 ? (
              <p className="text-sm text-slate-400">No completed sales today.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.recentSales.map((sale) => (
                  <li key={sale.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-slate-700">{sale.cashier || "Cashier"}</p>
                      <p className="text-xs text-slate-400 capitalize">{sale.paymentMethod}{sale.tableId ? " · table" : ""}</p>
                    </div>
                    <span className="text-sm font-semibold text-slate-700">{formatCurrency(sale.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function ReceiptIcon() {
  return <ChefHat className="w-5 h-5" />;
}
