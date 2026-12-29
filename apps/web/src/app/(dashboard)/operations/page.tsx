"use client";

import FeatureGate from "@/components/FeatureGate";

import { useEffect, useState, useCallback } from "react";
import { Activity, Banknote, ChefHat, Clock, Hourglass, ReceiptText, Sparkles, Users, UtensilsCrossed } from "lucide-react";

import {api} from "@/lib/api";
import {useSocketEvent} from "@/lib/socket";
import {formatCurrency} from "@/lib/currency";
import { Button, Modal, StatCard, LoadingText, PageHeader } from "@/components/ui";

const STATUS_CONFIG: Record<string, { label: string; dot: string }> = {
  available: { label: "Available", dot: "bg-emerald-500" },
  occupied: { label: "Occupied", dot: "bg-rose-500" },
  reserved: { label: "Reserved", dot: "bg-sky-500" },
  cleaning: { label: "Cleaning", dot: "bg-yellow-500" },
  waiting_payment: { label: "Waiting Payment", dot: "bg-orange-500" },
  bill_requested: { label: "Bill Requested", dot: "bg-red-500" },
  food_preparing: { label: "Food Preparing", dot: "bg-purple-500" },
  disabled: { label: "Disabled", dot: "bg-slate-400" },
  closed: { label: "Closed", dot: "bg-slate-400" },
};

function duration(occupiedAt: string | null | undefined): string {
  if (!occupiedAt) return "";
  const ms = Date.now() - new Date(occupiedAt).getTime();
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

interface OccTable {
  id: string;
  name: string;
  status: string;
  seats?: number;
  assignedWaiter?: string | null;
  cleanerName?: string | null;
  occupiedAt?: string | null;
  floor?: { name: string } | null;
  section?: { name: string } | null;
}

interface Occupancy {
  totalTables: number;
  statusCounts: Record<string, number>;
  occupiedCount: number;
  totalSeats: number;
  occupiedSeats: number;
  utilizationPct: number;
  avgTurnoverMin: number;
  byTable: { tableId: string; tableName: string; revenue: number; orders: number; covers: number }[];
}

interface WaitlistEntry {
  id: string;
  partyName: string;
  partySize: number;
  status: string;
  estimatedWaitMin?: number | null;
  createdAt: string;
}

interface TimelineEvent {
  kind: "activity" | "sale";
  type: string;
  message: string;
  waiterName?: string | null;
  createdAt: string;
  saleId?: string;
  total?: number;
  status?: string;
  paymentMethod?: string;
  customerName?: string | null;
}

function OperationsPageInner() {
  const [tables, setTables] = useState<OccTable[]>([]);
  const [occupancy, setOccupancy] = useState<Occupancy | null>(null);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [timelineTable, setTimelineTable] = useState<OccTable | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);

  const fetchData = useCallback(() => {
    Promise.all([
      api.get<OccTable[]>("/tables"),
      api.get<Occupancy>("/tables/occupancy"),
      api.get<WaitlistEntry[]>("/waitlist"),
    ])
      .then(([t, o, w]) => {
        setTables(Array.isArray(t) ? t : []);
        setOccupancy(o);
        setWaitlist(Array.isArray(w) ? w : []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  useSocketEvent("table:updated", fetchData);
  useSocketEvent("waitlist:updated", fetchData);
  useSocketEvent("kitchen:new", fetchData);
  useSocketEvent("kitchen:updated", fetchData);

  const openTimeline = async (table: OccTable) => {
    setTimelineTable(table);
    setTimeline([]);
    setTimelineLoading(true);
    try {
      const data = await api.get<TimelineEvent[]>(`/tables/${table.id}/timeline`);
      setTimeline(data);
    } catch { setTimeline([]); }
    setTimelineLoading(false);
  };

  const revenueToday = (occupancy?.byTable || []).reduce((s, b) => s + b.revenue, 0);
  const coversToday = (occupancy?.byTable || []).reduce((s, b) => s + b.covers, 0);
  const ordersToday = (occupancy?.byTable || []).reduce((s, b) => s + b.orders, 0);
  const avgTicket = ordersToday > 0 ? revenueToday / ordersToday : 0;

  const waitingEntries = waitlist.filter((w) => w.status === "waiting");
  const avgWait = waitingEntries.length
    ? Math.round(waitingEntries.reduce((s, w) => s + (w.estimatedWaitMin || 0), 0) / waitingEntries.length)
    : 0;
  const longestWait = waitingEntries.length
    ? Math.max(...waitingEntries.map((w) => {
        const est = w.estimatedWaitMin || 0;
        const waited = (Date.now() - new Date(w.createdAt).getTime()) / 60000;
        return Math.max(est, waited);
      }))
    : 0;

  const sc = occupancy?.statusCounts || {};
  const occupiedCount = occupancy?.occupiedCount || 0;
  const inKitchen = (sc["food_preparing"] || 0) + (sc["bill_requested"] || 0) + (sc["waiting_payment"] || 0);
  const inCleaning = sc["cleaning"] || 0;
  const availableCount = sc["available"] || 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Operations" subtitle="Live floor, kitchen, waitlist and revenue status" />

      {loading ? (
        <LoadingText label="Loading operations..." />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <StatCard label="Open Tables" value={String(availableCount)} icon={<UtensilsCrossed className="w-5 h-5" />} />
            <StatCard label="Occupied" value={String(occupiedCount)} icon={<Users className="w-5 h-5" />} />
            <StatCard label="Kitchen / Bill" value={String(inKitchen)} icon={<ChefHat className="w-5 h-5" />} />
            <StatCard label="Cleaning" value={String(inCleaning)} icon={<Sparkles className="w-5 h-5" />} />
            <StatCard label="Waiting" value={String(waitingEntries.length)} icon={<Hourglass className="w-5 h-5" />} />
            <StatCard label="Revenue Today" value={formatCurrency(revenueToday)} icon={<Banknote className="w-5 h-5" />} />
            <StatCard label="Avg Ticket" value={formatCurrency(avgTicket)} icon={<ReceiptText className="w-5 h-5" />} />
            <StatCard label="Covers Today" value={String(coversToday)} icon={<Users className="w-5 h-5" />} />
            <StatCard label="Avg Wait" value={avgWait ? `${avgWait}m` : "—"} icon={<Clock className="w-5 h-5" />} />
            <StatCard label="Longest Wait" value={longestWait ? `${Math.round(longestWait)}m` : "—"} icon={<Hourglass className="w-5 h-5" />} />
            <StatCard label="Turnover" value={occupancy?.avgTurnoverMin ? `${occupancy.avgTurnoverMin}m` : "—"} icon={<Activity className="w-5 h-5" />} />
            <StatCard label="Seat Utilization" value={occupancy ? `${occupancy.utilizationPct}%` : "—"} icon={<Users className="w-5 h-5" />} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white rounded-3xl p-6 card-shadow">
              <h3 className="font-bold mb-4">Table Status</h3>
              {tables.length > 0 ? (
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
                  {tables.map((t) => {
                    const cfg = STATUS_CONFIG[t.status] || { label: t.status, dot: "bg-slate-400" };
                    const isBusy = t.status !== "available" && t.status !== "disabled" && t.status !== "closed" && t.status !== "reserved";
                    return (
                      <button
                        key={t.id}
                        onClick={() => openTimeline(t)}
                        className="text-left bg-slate-50 hover:bg-sales-light/60 hover:shadow-md transition rounded-2xl p-4"
                        title={`View ${t.name} timeline`}
                      >
                        <div className="flex items-center justify-between">
                          <p className="font-semibold text-slate-700">{t.name}</p>
                          <span className={`w-2.5 h-2.5 rounded-full ${cfg.dot}`} />
                        </div>
                        <p className="text-xs text-slate-400 mt-1">{cfg.label}</p>
                        {isBusy && t.occupiedAt && (
                          <p className="text-xs font-medium text-slate-500 mt-1">{duration(t.occupiedAt)}</p>
                        )}
                        {t.assignedWaiter && (
                          <p className="text-xs text-slate-400 mt-1">Waiter: {t.assignedWaiter}</p>
                        )}
                        {t.status === "cleaning" && t.cleanerName && (
                          <p className="text-xs text-slate-400 mt-1">Cleaner: {t.cleanerName}</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-slate-400 text-center py-10">No tables configured.</p>
              )}
            </div>

            <div className="space-y-6">
              <div className="bg-white rounded-3xl p-6 card-shadow">
                <h3 className="font-bold mb-4">Waiting List</h3>
                {waitingEntries.length > 0 ? (
                  <div className="space-y-3">
                    {waitingEntries.slice(0, 8).map((w) => {
                      const waited = Math.floor((Date.now() - new Date(w.createdAt).getTime()) / 60000);
                      return (
                        <div key={w.id} className="flex items-center justify-between">
                          <div>
                            <p className="font-medium text-slate-700">{w.partyName} <span className="text-slate-400 font-normal">Â· {w.partySize} pax</span></p>
                            <p className="text-xs text-slate-400">Waited {waited}m Â· est {w.estimatedWaitMin}m</p>
                          </div>
                          <span className="text-xs bg-sales-light text-sales rounded-full px-2 py-1 font-medium">{w.estimatedWaitMin}m</span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-slate-400 text-center py-6">No one waiting.</p>
                )}
              </div>

              <div className="bg-white rounded-3xl p-6 card-shadow">
                <h3 className="font-bold mb-4">Top Tables Today</h3>
                {(occupancy?.byTable || []).slice(0, 5).map((b) => (
                  <div key={b.tableId} className="flex justify-between text-sm py-1.5">
                    <span className="text-slate-600">{b.tableName}</span>
                    <span className="text-slate-500">{b.orders} orders Â· {formatCurrency(b.revenue)}</span>
                  </div>
                ))}
                {(occupancy?.byTable || []).length === 0 && (
                  <p className="text-slate-400 text-center py-6">No table sales today.</p>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      <Modal
        open={!!timelineTable}
        onClose={() => setTimelineTable(null)}
        title={timelineTable ? `${timelineTable.name} — Restaurant Timeline` : ""}
      >
        {timelineLoading ? (
          <LoadingText label="Loading timeline..." />
        ) : timeline.length > 0 ? (
          <div className="space-y-3 max-h-[60vh] overflow-y-auto">
            {timeline.map((ev, i) => (
              <div key={i} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <span className={`w-2.5 h-2.5 rounded-full mt-1.5 ${ev.kind === "sale" ? "bg-green-500" : "bg-slate-300"}`} />
                  {i < timeline.length - 1 && <span className="w-px flex-1 bg-slate-200" />}
                </div>
                <div className="pb-3">
                  <p className="text-sm text-slate-700">
                    <span className="capitalize font-medium">{ev.type.replace(/_/g, " ")}</span>
                    {ev.kind === "sale" && ev.total != null && <span className="text-green-600 font-semibold"> — {formatCurrency(ev.total)}</span>}
                  </p>
                  <p className="text-xs text-slate-500">{ev.message}</p>
                  <p className="text-[11px] text-slate-400">
                    {new Date(ev.createdAt).toLocaleString()}
                    {ev.waiterName ? ` Â· ${ev.waiterName}` : ""}
                  </p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-slate-400 text-center py-8">No activity for this table yet.</p>
        )}
      </Modal>
    </div>
  );
}

export default function OperationsPage() {
  return <FeatureGate route="/operations"><OperationsPageInner /></FeatureGate>;
}
