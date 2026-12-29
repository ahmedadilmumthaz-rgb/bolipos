"use client";

import FeatureGate from "@/components/FeatureGate";

import { useEffect, useState } from "react";
import { Calendar, Clock, NotebookPen, Users, ChevronLeft, ChevronRight, Link2, LayoutGrid, Info, AlertTriangle, CheckCircle2 } from "lucide-react";

import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {useSocketEvent} from "@/lib/socket";
import {useAuth} from "@/store/auth";
import {
  Button,
  Card,
  CardBody,
  Badge,
  statusVariant,
  Input,
  Select,
  EmptyState,
} from "@/components/ui";

interface Reservation {
  id: string;
  customerName: string;
  customerPhone: string;
  guestCount: number;
  date: string;
  time: string;
  status: "confirmed" | "seated" | "completed" | "cancelled" | "no_show";
  tableId?: string | null;
  note?: string;
}

interface Table {
  id: string;
  name: string;
}

interface TableInfo extends Table {
  status?: string;
  seats?: number;
}

interface ConflictInfo {
  date: string | null;
  graceMin: number;
  overlaps: { first: Reservation; second: Reservation; table: TableInfo | null }[];
  capacityRisk: { reservation: Reservation; table: TableInfo | null; minutesUntil: number }[];
  unassigned: Reservation[];
  arrivingSoon: { reservation: Reservation; table: TableInfo | null; minutesUntil: number }[];
}

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  confirmed: { label: "Confirmed", color: "bg-sales-light text-sales" },
  seated: { label: "Seated", color: "bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300" },
  completed: { label: "Completed", color: "bg-slate-100 text-slate-600" },
  cancelled: { label: "Cancelled", color: "bg-alert-light text-alert" },
  no_show: { label: "No-show", color: "bg-warning-light text-warning" },
};

const BLOCK_COLOR: Record<string, string> = {
  confirmed: "bg-sky-500",
  seated: "bg-emerald-500",
  completed: "bg-slate-400",
  cancelled: "bg-slate-300",
  no_show: "bg-amber-400",
};

const DAY_OPEN_MIN = 11 * 60;
const DAY_CLOSE_MIN = 23 * 60;
const DAY_SLOT = 30;
const DAY_ROW_H = 26;

function toMin(time: string): number {
  const [h, m] = (time || "00:00").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function ReservationsPageInner() {
  const {toast} = useToast();
  const tenantSlug = useAuth((s) => s.tenant?.slug);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [tables, setTables] = useState<Table[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Reservation | null>(null);
  const [dateFilter, setDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [weekOffset, setWeekOffset] = useState(0);
  const [calendarView, setCalendarView] = useState<"week" | "month" | "day">("week");
  const [monthOffset, setMonthOffset] = useState(0);
  const [conflicts, setConflicts] = useState<ConflictInfo | null>(null);
  const [reconcileNotice, setReconcileNotice] = useState(0);
  const [checkingConflicts, setCheckingConflicts] = useState(false);
  const [form, setForm] = useState({
    customerName: "",
    customerPhone: "",
    guestCount: 2,
    date: new Date().toISOString().split("T")[0],
    time: "19:00",
    tableId: "",
    note: "",
  });

  const fetchReservations = (date?: string) => {
    const url = date ? `/reservations?date=${date}` : "/reservations";
    api.get<Reservation[]>(url).then(setReservations).finally(() => setLoading(false));
  };

  const fetchConflicts = (date?: string) => {
    const d = date || dateFilter || new Date().toISOString().split("T")[0];
    api.get<ConflictInfo>(`/reservations/conflicts?date=${d}`)
      .then(setConflicts)
      .catch(() => setConflicts(null));
  };

  const runReconcile = async () => {
    setCheckingConflicts(true);
    try {
      const res = await api.post<{ autoNoShows: number }>("/reservations/reconcile-no-shows", {});
      if (res?.autoNoShows) setReconcileNotice(res.autoNoShows);
    } catch {}
    fetchReservations(dateFilter || undefined);
    fetchConflicts();
    setCheckingConflicts(false);
  };

  useEffect(() => {
    fetchReservations();
    api.get<Table[]>("/tables").then(setTables).catch(() => {});
    runReconcile();
  }, []);

  useEffect(() => {
    fetchReservations(dateFilter || undefined);
  }, [dateFilter]);

  useEffect(() => {
    fetchConflicts();
  }, [dateFilter]);

  useSocketEvent("reservation:new", () => {
    runReconcile();
    api.get<Table[]>("/tables").then(setTables).catch(() => {});
  });

  const resetForm = () => ({
    customerName: "",
    customerPhone: "",
    guestCount: 2,
    date: new Date().toISOString().split("T")[0],
    time: "19:00",
    tableId: "",
    note: "",
  });

  const handleSave = async () => {
    try {
      if (editing) {
        const updated = await api.put<Reservation>(
          `/reservations/${editing.id}`,
          form
        );
        setReservations(
          reservations.map((r) => (r.id === editing.id ? updated : r))
        );
      } else {
        const created = await api.post<Reservation>("/reservations", form);
        setReservations([created, ...reservations]);
      }
      setShowForm(false);
      setEditing(null);
      toast(editing ? "Reservation updated!" : "Reservation created!", "success");
    } catch (err) {
      console.error("Failed to save reservation", err);
      toast("Failed to save reservation", "error");
    }
  };

  const updateStatus = async (id: string, status: string) => {
    try {
      await api.put(`/reservations/${id}/status`, {status});
      setReservations((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status: status as any } : r))
      );
      toast(
        status === "seated" ? "Guest seated!" :
        status === "cancelled" ? "Reservation cancelled" :
        status === "no_show" ? "Marked as no-show" : "Reservation updated",
        status === "cancelled" || status === "no_show" ? "warning" : "success"
      );
    } catch (e: any) {
      console.error("Failed to update reservation", e);
      toast(typeof e?.response?.data?.message === "string" ? e.response.data.message : "Failed to update reservation", "error");
    }
  };

  const assignTable = async (id: string, tableId: string) => {
    try {
      await api.put(`/reservations/${id}`, { tableId: tableId || null });
      setReservations((prev) => prev.map((r) => (r.id === id ? { ...r, tableId: tableId || null } : r)));
      toast(tableId ? "Table assigned!" : "Table removed", "success");
    } catch (e: any) {
      console.error("Failed to assign table", e);
      toast(typeof e?.response?.data?.message === "string" ? e.response.data.message : "Failed to assign table", "error");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this reservation?")) return;
    try {
      await api.delete(`/reservations/${id}`);
      setReservations(reservations.filter((r) => r.id !== id));
      toast("Reservation deleted!", "success");
    } catch (err) {
      console.error("Failed to delete reservation", err);
      toast("Failed to delete reservation", "error");
    }
  };

  const openEdit = (r: Reservation) => {
    setEditing(r);
    setForm({
      customerName: r.customerName,
      customerPhone: r.customerPhone || "",
      guestCount: r.guestCount,
      date: r.date?.split("T")[0] || "",
      time: r.time,
      tableId: (r as any).tableId || "",
      note: r.note || "",
    });
    setShowForm(true);
  };

  const filteredReservations =
    statusFilter === "all"
      ? reservations
      : reservations.filter((r) => r.status === statusFilter);

  if (loading)
    return <p className="text-slate-500 dark:text-slate-400">Loading reservations...</p>;

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Reservations</h2>
        <div className="flex gap-2">
          {tenantSlug && (
            <Button variant="secondary" onClick={() => {
              const url = `${window.location.origin}/book/${tenantSlug}`;
              navigator.clipboard.writeText(url).then(() => toast("Booking link copied!", "success")).catch(() => toast(url, "success"));
            }}>
              <Link2 className="w-4 h-4 mr-1.5 inline" /> Booking Link
            </Button>
          )}
          <Button
            onClick={() => {
              setEditing(null);
              setForm(resetForm());
              setShowForm(true);
            }}
          >
            + New Reservation
          </Button>
        </div>
      </div>

      {/* Date filter */}
      <div className="mb-6">
        <Input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="w-auto"
        />
        {dateFilter && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-2"
            onClick={() => { setDateFilter(""); setWeekOffset(0); }}
          >
            Clear filter
          </Button>
        )}
      </div>

      {/* Status filter */}
      <div className="flex flex-wrap items-center gap-2 mb-6">
        <span className="text-xs text-slate-400 dark:text-slate-500 mr-1">Status:</span>
        {["all", "confirmed", "seated", "completed", "cancelled", "no_show"].map((s) => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition ${statusFilter === s ? "bg-slate-800 text-white dark:bg-slate-700" : "bg-white border border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"}`}>
            {s === "all" ? "All" : STATUS_CONFIG[s]?.label || s}
          </button>
        ))}
      </div>

      {reconcileNotice > 0 && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 px-4 py-3">
          <p className="text-sm text-amber-700 dark:text-amber-300">
            <Info className="w-4 h-4 inline-block mr-1.5" />
            {reconcileNotice} past {reconcileNotice === 1 ? "reservation was" : "reservations were"} automatically marked no-show (grace {conflicts?.graceMin ?? 30} min) and the table freed.
          </p>
          <button onClick={() => setReconcileNotice(0)} className="text-xs font-medium text-amber-500 hover:text-amber-700 shrink-0">Dismiss</button>
        </div>
      )}

      {(() => {
        const day = dateFilter || new Date().toISOString().split("T")[0];
        const dc = conflicts?.date === day ? conflicts : null;
        if (
          !dc ||
          (dc.overlaps.length === 0 && dc.capacityRisk.length === 0 && dc.unassigned.length === 0 && dc.arrivingSoon.length === 0)
        )
          return null;
        return (
          <div className="mb-6 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
            <div className="flex items-center gap-2 mb-3">
              <span className={`inline-flex items-center gap-1 text-xs font-bold ${dc.overlaps.length ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"}`}>
                <AlertTriangle className="w-4 h-4" /> {new Date(day + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}
              </span>
              <span className="text-xs text-slate-400 dark:text-slate-500">automation alerts</span>
              <button onClick={() => runReconcile()} disabled={checkingConflicts} className="ml-auto text-xs font-medium text-sales hover:underline disabled:opacity-50">
                {checkingConflicts ? "Checkingâ€¦" : "Check now"}
              </button>
            </div>
            <div className="space-y-2">
              {dc.overlaps.map((o, i) => (
                <div key={`o-${i}`} className="flex items-center gap-2 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/40 px-3 py-2">
                  <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
                  <p className="text-xs text-red-700 dark:text-red-300">
                    Overlap: <b>{o.first.time}</b> {o.first.customerName} & <b>{o.second.time}</b> {o.second.customerName} on table {o.table?.name || "?"}
                  </p>
                </div>
              ))}
              {dc.capacityRisk.map((c, i) => (
                <div key={`c-${i}`} className="flex items-center gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 px-3 py-2">
                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    {c.reservation.customerName} at {c.reservation.time} â€” table {c.table?.name} is {c.table?.status} with {Math.max(0, c.minutesUntil)} min until arrival.
                  </p>
                </div>
              ))}
              {dc.arrivingSoon.map((a, i) => (
                <div key={`a-${i}`} className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 px-3 py-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="w-3.5 h-3.5 inline-block mr-1" />{a.reservation.customerName} arrives in {a.minutesUntil} min on table {a.table?.name || "?"}.
                  </p>
                </div>
              ))}
              {dc.unassigned.map((u, i) => (
                <div key={`u-${i}`} className="flex items-center gap-2 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/40 px-3 py-2">
                  <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0" />
                  <p className="text-xs text-sky-700 dark:text-sky-300">
                    {u.customerName} at {u.time} has no table assigned.
                  </p>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* Calendar: week strip or month grid */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          {(["week", "day", "month"] as const).map((v) => (
            <button key={v} onClick={() => { setCalendarView(v); if (v === "day" && !dateFilter) setDateFilter(new Date().toISOString().split("T")[0]); }}
              className={`px-4 py-1.5 text-sm font-medium transition ${calendarView === v ? "bg-slate-800 text-white dark:bg-slate-700" : "bg-white text-slate-500 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700"}`}>
              {v === "week" ? "Week" : v === "day" ? "Day" : "Month"}
            </button>
          ))}
        </div>
        {calendarView === "month" && (
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setMonthOffset((o) => o - 1)}><ChevronLeft className="w-4 h-4" /></Button>
            <span className="text-sm font-semibold min-w-[110px] text-center">
              {new Date(new Date().getFullYear(), new Date().getMonth() + monthOffset, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" })}
            </span>
            <Button variant="secondary" size="sm" onClick={() => setMonthOffset((o) => o + 1)}><ChevronRight className="w-4 h-4" /></Button>
          </div>
        )}
      </div>

      {calendarView === "week" ? (
      <div className="flex items-center gap-2 mb-6">
        <Button variant="secondary" size="sm" onClick={() => setWeekOffset((o) => o - 1)}>
          <ChevronLeft className="w-4 h-4" />
        </Button>
        {Array.from({ length: 7 }).map((_, i) => {
          const d = new Date();
          d.setDate(d.getDate() + weekOffset * 7 + i);
          const iso = d.toISOString().split("T")[0];
          const dayName = d.toLocaleDateString("en-US", { weekday: "short" });
          const dayNum = d.getDate();
          const count = reservations.filter((r) => r.date?.split("T")[0] === iso).length;
          const isToday = iso === new Date().toISOString().split("T")[0];
          const dayFilter = dateFilter === iso;
          return (
            <button key={iso} onClick={() => setDateFilter(dayFilter ? "" : iso)}
              className={`flex-1 rounded-2xl px-2 py-3 text-center transition ${dayFilter ? "bg-sales text-white" : isToday ? "bg-sales-light text-sales dark:bg-sales/25 dark:text-sales" : "bg-white border border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"}`}>
              <p className="text-xs opacity-70">{dayName}</p>
              <p className="text-lg font-bold">{dayNum}</p>
              <p className={`text-xs mt-0.5 ${dayFilter ? "opacity-90" : count > 0 ? "text-sales font-semibold" : "opacity-0"}`}>{count > 0 ? `${count}` : "Â·"}</p>
            </button>
          );
        })}
        <Button variant="secondary" size="sm" onClick={() => setWeekOffset((o) => o + 1)}>
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
      ) : calendarView === "day" ? (
      (() => {
        const day = dateFilter || new Date().toISOString().split("T")[0];
        const dayRes = reservations.filter((r) => r.date?.split("T")[0] === day);
        const colW = 150;
        const timeColW = 54;
        const slotCount = (DAY_CLOSE_MIN - DAY_OPEN_MIN) / DAY_SLOT;
        const totalH = slotCount * DAY_ROW_H;
        const todayIso = new Date().toISOString().split("T")[0];
        const nowTop = day === todayIso ? ((new Date().getHours() * 60 + new Date().getMinutes()) - DAY_OPEN_MIN) / DAY_SLOT * DAY_ROW_H : null;
        const unassigned = dayRes.filter((r) => !r.tableId);
        const overlapIds = conflicts?.date === day ? new Set(conflicts.overlaps.flatMap((o) => [o.first.id, o.second.id])) : new Set<string>();
        return (
          <div className="mb-6">
            <div className="flex items-center gap-3 mb-2">
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{new Date(day + "T00:00:00").toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}</span>
              <span className="text-xs text-slate-400 dark:text-slate-500">{dayRes.length} reservations</span>
              <div className="flex items-center gap-2 ml-auto flex-wrap">
                {Object.entries(BLOCK_COLOR).map(([s, c]) => (
                  <span key={s} className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                    <span className={`w-2.5 h-2.5 rounded-sm ${c}`} /> {STATUS_CONFIG[s]?.label || s}
                  </span>
                ))}
              </div>
            </div>
            <Card>
              <div className="overflow-x-auto">
                <div className="relative" style={{ minWidth: timeColW + (tables.length + 1) * colW, height: 42 + totalH }}>
                  <div className="absolute top-0 left-0 flex items-end" style={{ height: 42 }}>
                    <div style={{ width: timeColW }} />
                    {tables.map((t) => (
                      <div key={t.id} style={{ width: colW }} className="text-center text-xs font-semibold text-slate-500 dark:text-slate-400 truncate px-1 pb-1">{t.name}</div>
                    ))}
                    <div style={{ width: colW }} className="text-center text-xs font-semibold text-slate-400 pb-1">Unassigned</div>
                  </div>
                  {Array.from({ length: slotCount }).map((_, i) => {
                    const mins = DAY_OPEN_MIN + i * DAY_SLOT;
                    const label = `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
                    return (
                      <div key={i} className="absolute left-0 flex" style={{ top: 42 + i * DAY_ROW_H, height: DAY_ROW_H, right: 0 }}>
                        <div style={{ width: timeColW }} className="text-[10px] text-slate-400 pr-1 text-right leading-[26px]">{label}</div>
                        <div className="flex-1 border-t border-slate-100 dark:border-slate-700/40" />
                      </div>
                    );
                  })}
                  {tables.map((t, idx) =>
                    dayRes.filter((r) => r.tableId === t.id).map((r) => {
                      const top = ((toMin(r.time) - DAY_OPEN_MIN) / DAY_SLOT) * DAY_ROW_H + 42;
                      return (
                        <button key={r.id} onClick={() => openEdit(r)}
                          className={`absolute ${BLOCK_COLOR[r.status] || "bg-sky-500"} text-white text-[10px] rounded-md px-1.5 py-0.5 text-left shadow cursor-pointer hover:brightness-110 overflow-hidden ${overlapIds.has(r.id) ? "ring-2 ring-red-500 ring-offset-1 dark:ring-offset-slate-800" : ""}`}
                          style={{ left: timeColW + idx * colW + 2, top, width: colW - 4, height: 4 * DAY_ROW_H - 3 }}
                          title={`${r.time} ${r.customerName} Â· ${r.guestCount} guests`}>
                          <span className="font-semibold">{r.time}</span> {r.customerName} Â· {r.guestCount}
                        </button>
                      );
                    })
                  )}
                  {unassigned.map((r) => {
                    const top = ((toMin(r.time) - DAY_OPEN_MIN) / DAY_SLOT) * DAY_ROW_H + 42;
                    return (
                      <button key={r.id} onClick={() => openEdit(r)}
                        className={`absolute ${BLOCK_COLOR[r.status] || "bg-sky-500"} text-white text-[10px] rounded-md px-1.5 py-0.5 text-left shadow cursor-pointer hover:brightness-110 overflow-hidden ${overlapIds.has(r.id) ? "ring-2 ring-red-500 ring-offset-1 dark:ring-offset-slate-800" : ""}`}
                        style={{ left: timeColW + tables.length * colW + 2, top, width: colW - 4, height: 4 * DAY_ROW_H - 3 }}
                        title={`${r.time} ${r.customerName} Â· ${r.guestCount} guests Â· unassigned`}>
                        <span className="font-semibold">{r.time}</span> {r.customerName} Â· {r.guestCount}
                      </button>
                    );
                  })}
                  {nowTop != null && nowTop >= 0 && nowTop <= totalH && (
                    <div className="absolute left-0 right-0 z-10 border-t-2 border-rose-500" style={{ top: 42 + nowTop }}>
                      <span className="absolute -top-2 right-2 text-[9px] font-semibold text-rose-500">now</span>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          </div>
        );
      })()
      ) : (
      <div className="grid grid-cols-7 gap-1 mb-6">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d} className="text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400 py-1">{d}</div>
        ))}
        {(() => {
          const year = new Date().getFullYear();
          const month = new Date().getMonth() + monthOffset;
          const firstDay = new Date(year, month, 1).getDay();
          const daysInMonth = new Date(year, month + 1, 0).getDate();
          const cells: (string | null)[] = [
            ...Array(firstDay).fill(null),
            ...Array.from({ length: daysInMonth }, (_, i) => {
              const d = new Date(year, month, i + 1);
              return d.toISOString().split("T")[0];
            }),
          ];
          const todayIso = new Date().toISOString().split("T")[0];
          return cells.map((iso, i) => {
            if (!iso) return <div key={`empty-${i}`} className="min-h-[72px] rounded-xl bg-slate-50/50 dark:bg-slate-800/30" />;
            const dayReservations = reservations.filter((r) => r.date?.split("T")[0] === iso);
            const isToday = iso === todayIso;
            const isSelected = dateFilter === iso;
            return (
              <button key={iso} onClick={() => setDateFilter(isSelected ? "" : iso)}
                className={`min-h-[72px] rounded-xl p-1.5 text-left transition border ${isSelected ? "border-sales bg-sales-light dark:bg-sales/20" : isToday ? "border-sales/50 bg-sales-light/50 dark:bg-sales/10" : "border-slate-100 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700/50"}`}>
                <p className={`text-xs font-semibold ${isToday ? "text-sales" : "text-slate-500 dark:text-slate-400"}`}>{new Date(iso + "T00:00:00").getDate()}</p>
                {dayReservations.slice(0, 3).map((r) => (
                  <p key={r.id} className="text-[10px] truncate mt-0.5 bg-sales/10 text-sales rounded px-1 py-0.5">
                    {r.time} {r.customerName}
                  </p>
                ))}
                {dayReservations.length > 3 && <p className="text-[10px] text-slate-400 mt-0.5 pl-1">+{dayReservations.length - 3} more</p>}
              </button>
            );
          });
        })()}
      </div>
      )}

      {showForm && (
        <Card className="mb-6">
          <CardBody className="p-6">
            <h3 className="font-bold mb-4">
              {editing ? "Edit Reservation" : "New Reservation"}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Input
                placeholder="Customer name"
                value={form.customerName}
                onChange={(e) =>
                  setForm({ ...form, customerName: e.target.value })
                }
              />
              <Input
                placeholder="Phone"
                value={form.customerPhone}
                onChange={(e) =>
                  setForm({ ...form, customerPhone: e.target.value })
                }
              />
              <Input
                type="number"
                placeholder="Guests"
                value={form.guestCount}
                onChange={(e) =>
                  setForm({ ...form, guestCount: Number(e.target.value) })
                }
              />
              <Input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
              <Input
                type="time"
                value={form.time}
                onChange={(e) => setForm({ ...form, time: e.target.value })}
              />
              <Select
                value={form.tableId}
                onChange={(e) => setForm({ ...form, tableId: e.target.value })}
              >
                <option value="">No table assigned</option>
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
              <Input
                placeholder="Notes"
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={handleSave}>
                {editing ? "Update" : "Save"}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setShowForm(false);
                  setEditing(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filteredReservations.map((r) => (
          <Card key={r.id}>
            <CardBody className="p-6">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <h3 className="font-bold text-lg">{r.customerName}</h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {r.customerPhone}
                  </p>
                </div>
                <Badge variant={statusVariant(r.status)}>
                  {STATUS_CONFIG[r.status]?.label || r.status}
                </Badge>
              </div>

              <div className="flex items-center gap-4 text-sm text-slate-600 dark:text-slate-300 mb-3 flex-wrap">
                <span><Users className="w-4 h-4 inline-block" /> {r.guestCount} guests</span>
                <span><Calendar className="w-4 h-4 inline-block" /> {new Date(r.date).toLocaleDateString()}</span>
                <span><Clock className="w-4 h-4 inline-block" /> {r.time}</span>
              </div>

              <div className="flex items-center gap-2 mb-3">
                <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <LayoutGrid className="w-3.5 h-3.5" />
                  {tables.find((t) => t.id === r.tableId)?.name || (r.tableId ? r.tableId.slice(0, 8) : "No table")}
                </span>
                {(r.status === "confirmed" || r.status === "seated") && (
                  <Select
                    value={r.tableId || ""}
                    onChange={(e) => assignTable(r.id, e.target.value)}
                    className="w-32 text-xs"
                    title="Assign table"
                  >
                    <option value="">No table</option>
                    {tables.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </Select>
                )}
              </div>

              {r.note && (
                <p className="text-sm text-slate-500 bg-slate-50 dark:bg-slate-700/50 dark:text-slate-400 rounded-xl px-4 py-2 mb-3">
                  <NotebookPen className="w-4 h-4 inline-block" /> {r.note}
                </p>
              )}

              <div className="flex gap-2 mt-4 flex-wrap">
                {r.status === "confirmed" && (
                  <Button
                    onClick={() => updateStatus(r.id, "seated")}
                    variant="success"
                    size="sm"
                    className="flex-1"
                  >
                    Seat
                  </Button>
                )}
                {r.status === "confirmed" && (
                  <Button
                    onClick={() => updateStatus(r.id, "no_show")}
                    variant="warning"
                    size="sm"
                  >
                    No-show
                  </Button>
                )}
                {(r.status === "confirmed" || r.status === "seated") && (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="bg-sales-light text-sales hover:bg-sales/15 dark:bg-sales-light/20 dark:text-sales dark:hover:bg-sales/30"
                      onClick={() => openEdit(r)}
                    >
                      Edit
                    </Button>
                    <Button
                      onClick={() => updateStatus(r.id, "cancelled")}
                      variant="danger-soft"
                      size="sm"
                    >
                      Cancel
                    </Button>
                  </>
                )}
                {r.status !== "completed" && r.status !== "cancelled" && r.status !== "no_show" && (
                  <Button
                    onClick={() => handleDelete(r.id)}
                    variant="ghost"
                    size="sm"
                    className="text-red-500 hover:text-red-700 dark:text-red-400"
                  >
                    Delete
                  </Button>
                )}
              </div>
            </CardBody>
          </Card>
        ))}
        {filteredReservations.length === 0 && (
          <div className="col-span-full">
            <EmptyState icon={<Calendar className="w-8 h-8" />} title="No reservations found." />
          </div>
        )}
      </div>
    </div>
  );
}

export default function ReservationsPage() {
  return <FeatureGate route="/reservations"><ReservationsPageInner /></FeatureGate>;
}
