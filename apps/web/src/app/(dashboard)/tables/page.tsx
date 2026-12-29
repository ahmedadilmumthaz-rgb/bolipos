"use client";

import FeatureGate from "@/components/FeatureGate";

import { useEffect, useState, useCallback } from "react";
import { Timer, User, Users, Move, Clock } from "lucide-react";

import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {useAuth} from "@/store/auth";
import {useSocketEvent} from "@/lib/socket";
import QRCode from "qrcode";
import { Button, Card, Input, Select, Label, Modal, LoadingText } from "@/components/ui";
import FloorDesigner, { FloorReservation, WaitingParty } from "@/components/tables/FloorDesigner";
import WaitlistPanel from "@/components/tables/WaitlistPanel";
import PromotionPanel from "@/components/tables/PromotionPanel";

interface TableSection {
  id: string;
  name: string;
  color: string;
  floorId?: string | null;
}

interface Table {
  id: string;
  name: string;
  seats: number;
  status: TableStatus;
  assignedWaiter?: string;
  qrHash?: string;
  occupiedAt?: string | null;
  section?: TableSection | null;
  sectionId?: string | null;
  floorId?: string | null;
  posX?: number;
  posY?: number;
  shape?: string;
  width?: number;
  height?: number;
  minSpend?: number | null;
  mergeGroup?: string | null;
  notes?: string | null;
  defaultWaiterId?: string | null;
  cleanerName?: string | null;
}

interface TableActivity {
  id: string;
  type: string;
  message: string;
  waiterName?: string | null;
  createdAt: string;
}

interface Waiter {
  id: string;
  name: string;
}

type TableStatus =
  | "available"
  | "occupied"
  | "reserved"
  | "cleaning"
  | "waiting_payment"
  | "bill_requested"
  | "food_preparing"
  | "disabled"
  | "closed";

const STATUS_CONFIG: Record<TableStatus, { label: string; dot: string }> = {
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

function TablesPageInner() {
  const {toast} = useToast();
  const [tables, setTables] = useState<Table[]>([]);
  const [sections, setSections] = useState<TableSection[]>([]);
  const [floors, setFloors] = useState<{ id: string; name: string }[]>([]);
  const [waiters, setWaiters] = useState<Waiter[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Table | null>(null);
  const [statusFilter, setStatusFilter] = useState<TableStatus | "all">("all");
  const [sectionFilter, setSectionFilter] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTableName, setNewTableName] = useState("");
  const [newTableSeats, setNewTableSeats] = useState(4);
  const [newTableSection, setNewTableSection] = useState("");
  const [newTableShape, setNewTableShape] = useState("rect");
  const [waiterName, setWaiterName] = useState("");
  const [cleanerName, setCleanerName] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [showSectionForm, setShowSectionForm] = useState(false);
  const [newSectionName, setNewSectionName] = useState("");
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState({ name: "", seats: 4, sectionId: "", shape: "rect", minSpend: 0, mergeGroup: "", notes: "", defaultWaiterId: "", floorId: "" });
  const [floorPlan, setFloorPlan] = useState(false);
  const [showWaitlist, setShowWaitlist] = useState(false);
  const [activities, setActivities] = useState<TableActivity[]>([]);
  const [reservations, setReservations] = useState<FloorReservation[]>([]);
  const [waitlist, setWaitlist] = useState<WaitingParty[]>([]);
  const [resDate, setResDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [resModal, setResModal] = useState<FloorReservation | null>(null);
  const [resForm, setResForm] = useState({ customerName: "", customerPhone: "", guestCount: 2, time: "19:00", note: "" });
  const [resMoveTableId, setResMoveTableId] = useState("");
  const [showQuickReserve, setShowQuickReserve] = useState(false);
  const [qrForm, setQrForm] = useState({ customerName: "", customerPhone: "", guestCount: 2, time: "19:00", tableId: "", note: "" });
  const [resSaving, setResSaving] = useState(false);

  const tenantSlug = useAuth((s) => s.tenant?.slug);

  const fetchData = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get<Table[]>("/tables"),
      api.get<TableSection[]>("/tables/sections"),
      api.get<Waiter[]>("/waiters").catch(() => [] as Waiter[]),
      api.get<{ id: string; name: string }[]>("/tables/floors").catch(() => [] as { id: string; name: string }[]),
    ])
      .then(([t, s, w, f]) => { setTables(t); setSections(s); setWaiters(w); setFloors(f); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const fetchReservations = useCallback(() => {
    api.get<FloorReservation[]>(`/reservations?date=${resDate}`).then(setReservations).catch(() => {});
  }, [resDate]);

  const fetchWaitlist = useCallback(() => {
    api.get<WaitingParty[]>("/waitlist").then(setWaitlist).catch(() => {});
  }, []);

  useSocketEvent("table:updated", () => { fetchData(); fetchReservations(); });
  useSocketEvent("reservation:new", () => { fetchReservations(); });
  useSocketEvent("waitlist:updated", fetchWaitlist);

  useEffect(() => { fetchReservations(); }, [fetchReservations]);
  useEffect(() => { fetchWaitlist(); }, [fetchWaitlist]);

  const seatReservation = async (id: string) => {
    try {
      await api.put(`/reservations/${id}/status`, { status: "seated" });
      fetchData();
      fetchReservations();
      setSelected(null);
      toast("Guest seated!", "success");
    } catch { toast("Failed to seat guest", "error"); }
  };

  const openReservation = (r: FloorReservation) => {
    setResForm({ customerName: r.customerName, customerPhone: r.customerPhone || "", guestCount: r.guestCount, time: r.time, note: r.note || "" });
    setResMoveTableId(r.tableId || "");
    setResModal(r);
  };

  const reservationStatus = async (id: string, status: "seated" | "cancelled" | "no_show") => {
    try {
      await api.put(`/reservations/${id}/status`, { status });
      fetchData();
      fetchReservations();
      setResModal(null);
      toast(status === "seated" ? "Guest seated!" : status === "cancelled" ? "Reservation cancelled" : "Marked as no-show", status === "seated" ? "success" : "warning");
    } catch (e: any) {
      toast(typeof e?.response?.data?.message === "string" ? e.response.data.message : "Action failed", "error");
    }
  };

  const moveReservation = async (id: string, tableId: string) => {
    if (!tableId) return;
    try {
      await api.put(`/reservations/${id}`, { tableId });
      fetchData();
      fetchReservations();
      toast("Reservation moved", "success");
    } catch (e: any) {
      toast(typeof e?.response?.data?.message === "string" ? e.response.data.message : "Failed to move reservation", "error");
    }
  };

  const saveReservation = async (id: string) => {
    if (!resForm.customerName.trim() || !resForm.time) return;
    try {
      await api.put(`/reservations/${id}`, {
        customerName: resForm.customerName,
        customerPhone: resForm.customerPhone || null,
        guestCount: resForm.guestCount,
        time: resForm.time,
        note: resForm.note || null,
      });
      fetchReservations();
      toast("Reservation updated!", "success");
    } catch (e: any) {
      toast(typeof e?.response?.data?.message === "string" ? e.response.data.message : "Failed to update reservation", "error");
    }
  };

  const quickReserve = async () => {
    if (!qrForm.customerName.trim() || !qrForm.time) return;
    setResSaving(true);
    try {
      await api.post("/reservations", {
        customerName: qrForm.customerName,
        customerPhone: qrForm.customerPhone || undefined,
        guestCount: qrForm.guestCount,
        date: resDate,
        time: qrForm.time,
        tableId: qrForm.tableId || undefined,
        status: "confirmed",
        note: qrForm.note || undefined,
      });
      setShowQuickReserve(false);
      setQrForm({ customerName: "", customerPhone: "", guestCount: 2, time: "19:00", tableId: "", note: "" });
      fetchData();
      fetchReservations();
      toast("Reservation created!", "success");
    } catch (e: any) {
      toast(typeof e?.response?.data?.message === "string" ? e.response.data.message : "Failed to create reservation", "error");
    }
    setResSaving(false);
  };

  const seatWaitlist = async (entryId: string, tableId: string) => {
    if (!tableId) { toast("No table selected", "error"); return; }
    try {
      await api.put(`/waitlist/${entryId}/status`, { status: "seated", tableId });
      fetchData();
      fetchReservations();
      fetchWaitlist();
      toast("Party seated from waitlist!", "success");
    } catch (e: any) {
      toast(typeof e?.response?.data?.message === "string" ? e.response.data.message : "Failed to seat party", "error");
    }
  };

  const loadActivities = useCallback(async (tableId: string) => {
    try {
      const list = await api.get<TableActivity[]>(`/tables/${tableId}/activities`);
      setActivities(list);
    } catch { setActivities([]); }
  }, []);

  useEffect(() => {
    if (selected) loadActivities(selected.id);
  }, [selected?.id, loadActivities]);

  const updateStatus = async (id: string, status: TableStatus) => {
    try {
      await api.put(`/tables/${id}/status`, {status});
      fetchData();
      setSelected(null);
    } catch { toast("Failed to update status", "error"); }
  };

  const requestBill = async (id: string) => {
    try {
      await api.post(`/tables/${id}/bill`, {});
      fetchData();
      setSelected(null);
      toast("Bill requested!", "success");
    } catch { toast("Failed to request bill", "error"); }
  };

  const requestCleaning = async (id: string) => {
    try {
      await api.post(`/tables/${id}/cleaning`, {});
      fetchData();
      toast("Cleaning requested!", "success");
    } catch { toast("Failed to request cleaning", "error"); }
  };

  const assignCleaner = async (id: string, cleanerName: string) => {
    if (!cleanerName) return;
    try {
      await api.put(`/tables/${id}/cleaner`, { cleanerName });
      fetchData();
      toast(`Cleaner ${cleanerName} assigned`, "success");
    } catch { toast("Failed to assign cleaner", "error"); }
  };

  const completeCleaning = async (id: string) => {
    try {
      await api.post(`/tables/${id}/cleaning/complete`, {});
      fetchData();
      setSelected(null);
      toast("Cleaning completed!", "success");
    } catch { toast("Failed to complete cleaning", "error"); }
  };

  const handleAddTable = async () => {
    if (!newTableName) return;
    try {
      const body: Record<string, any> = { name: newTableName, seats: newTableSeats, shape: newTableShape };
      if (newTableSection) body.sectionId = newTableSection;
      await api.post("/tables", body);
      fetchData();
      setShowAddForm(false);
      setNewTableName("");
      setNewTableSeats(4);
      setNewTableSection("");
      toast("Table added!", "success");
    } catch { toast("Failed to add table", "error"); }
  };

  const handleAssignWaiter = async (id: string) => {
    if (!waiterName) return;
    try {
      await api.put(`/tables/${id}/waiter`, { waiterId: waiterName });
      fetchData();
      setWaiterName("");
      setSelected(null);
      toast("Waiter assigned!", "success");
    } catch { toast("Failed to assign waiter", "error"); }
  };

  const handleGenerateQr = useCallback(async () => {
    if (!selected || !tenantSlug) return;
    setQrLoading(true);
    try {
      await api.post(`/tables/${selected.id}/generate-qr`, {});
      fetchData();
      const hash = tables.find((t) => t.id === selected.id)?.qrHash;
      const url = `${window.location.origin}/menu/${tenantSlug}/${hash}`;
      setQrDataUrl(await QRCode.toDataURL(url, { width: 256, margin: 2 }));
      toast("QR code generated!", "success");
    } catch { toast("Failed to generate QR", "error"); }
    setQrLoading(false);
  }, [selected, tenantSlug, tables, toast, fetchData]);

  const handleDeleteTable = async (id: string) => {
    if (!confirm("Delete this table?")) return;
    try {
      await api.delete(`/tables/${id}`);
      fetchData();
      setSelected(null);
      toast("Table deleted!", "success");
    } catch { toast("Failed to delete table", "error"); }
  };

  const handleMerge = async () => {
    if (!selected) return;
    const targetId = prompt("Enter target table ID to merge into:");
    if (!targetId) return;
    try {
      await api.post(`/tables/${selected.id}/merge`, {targetId});
      fetchData();
      toast("Tables merged!", "success");
    } catch { toast("Merge failed", "error"); }
  };

  const handleSplit = async () => {
    if (!selected) return;
    const name = prompt("Enter name for new table:");
    if (!name) return;
    try {
      await api.post(`/tables/${selected.id}/split`, { newTableName: name });
      fetchData();
      toast("Table split!", "success");
    } catch { toast("Split failed", "error"); }
  };

  const handleTransfer = async () => {
    if (!selected) return;
    const targetId = prompt("Enter target table ID:");
    if (!targetId) return;
    try {
      await api.post(`/tables/${selected.id}/transfer`, {targetId});
      fetchData();
      toast("Table transferred!", "success");
    } catch { toast("Transfer failed", "error"); }
  };

  const handleAddSection = async () => {
    if (!newSectionName) return;
    try {
      await api.post("/tables/sections", { name: newSectionName });
      fetchData();
      setShowSectionForm(false);
      setNewSectionName("");
      toast("Section added!", "success");
    } catch { toast("Failed to add section", "error"); }
  };

  const filtered = tables.filter(
    (t) =>
      (statusFilter === "all" || t.status === statusFilter) &&
      (!sectionFilter || t.sectionId === sectionFilter)
  );

  if (loading) return <LoadingText label="Loading tables..." />;

  const statusCounts = (Object.keys(STATUS_CONFIG) as TableStatus[]).reduce(
    (acc, s) => ({ ...acc, [s]: tables.filter((t) => t.status === s).length }),
    {} as Record<string, number>
  );

  return (
    <div className="space-y-6">
      <div className="page-header">
        <h2 className="page-title">Table Layout</h2>
        <div className="flex gap-3">
          <Input type="date" value={resDate} onChange={(e) => setResDate(e.target.value)} className="w-auto" title="Layout date (drives reservation badges)" />
          <Button variant="secondary"
            onClick={() => setShowWaitlist(!showWaitlist)}
            className={showWaitlist ? "bg-sales text-white dark:bg-sales" : ""}>
            <Timer className="w-4 h-4 mr-1.5 inline" /> Waitlist
          </Button>
          <Button variant="secondary"
            onClick={() => setFloorPlan(!floorPlan)}
            className={floorPlan ? "bg-sales text-white dark:bg-sales" : ""}>
            <Move className="w-4 h-4 mr-1.5 inline" /> {floorPlan ? "Grid View" : "Floor Plan"}
          </Button>
          <Button variant="secondary" onClick={() => setShowSectionForm(true)}>+ Section</Button>
          <Button variant="secondary" onClick={() => setShowQuickReserve(true)}>+ Reserve</Button>
          <Button variant="primary" className="px-5" onClick={() => setShowAddForm(true)}>+ Table</Button>
        </div>
      </div>

      {showWaitlist && (
        <WaitlistPanel tables={tables.map((t) => ({ id: t.id, name: t.name, status: t.status, seats: t.seats }))} />
      )}

      <PromotionPanel />

      {/* Add Table */}
      {showAddForm && (
        <Card className="p-6 flex items-end gap-4">
          <div>
            <Label>Table Name</Label>
            <Input value={newTableName} onChange={(e) => setNewTableName(e.target.value)} placeholder="e.g. Table 5" />
          </div>
          <div>
            <Label>Seats</Label>
            <Input type="number" value={newTableSeats} onChange={(e) => setNewTableSeats(Number(e.target.value))} className="w-20" />
          </div>
          <div>
            <Label>Section</Label>
            <Select value={newTableSection} onChange={(e) => setNewTableSection(e.target.value)}>
              <option value="">No section</option>
              {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </div>
          <div>
            <Label>Shape</Label>
            <Select value={newTableShape} onChange={(e) => setNewTableShape(e.target.value)}>
              <option value="rect">Rectangle</option>
              <option value="circle">Circle</option>
              <option value="square">Square</option>
              <option value="booth">Booth</option>
              <option value="counter">Counter</option>
              <option value="outdoor">Outdoor</option>
            </Select>
          </div>
          <Button variant="primary" onClick={handleAddTable} disabled={!newTableName}>Save</Button>
          <Button variant="secondary" onClick={() => setShowAddForm(false)}>Cancel</Button>
        </Card>
      )}

      {/* Sections Filter */}
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setSectionFilter(null)}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition ${!sectionFilter ? "bg-slate-800 text-white dark:bg-slate-700" : "bg-white border border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"}`}>
          All Sections
        </button>
        {sections.map((s) => (
          <button key={s.id} onClick={() => setSectionFilter(s.id)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition flex items-center gap-2 ${sectionFilter === s.id ? "bg-slate-800 text-white dark:bg-slate-700" : "bg-white border border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"}`}>
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: s.color }} />
            {s.name}
          </button>
        ))}
        <span className="w-px bg-slate-200 dark:bg-slate-700 mx-1" />
        {(Object.keys(STATUS_CONFIG) as TableStatus[]).map((status) => (
          <button key={status} onClick={() => setStatusFilter(status)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition flex items-center gap-2 ${statusFilter === status ? "bg-slate-800 text-white dark:bg-slate-700" : "bg-white border border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"}`}>
            <span className={`w-2.5 h-2.5 rounded-full ${STATUS_CONFIG[status].dot}`} />
            {STATUS_CONFIG[status].label} ({statusCounts[status]})
          </button>
        ))}
      </div>

      {/* Table Layout */}
      {floorPlan ? (
        <Card className="p-8 rounded-3xl">
          <FloorDesigner
            tables={tables}
            sections={sections}
            reservations={reservations}
            waitlist={waitlist}
            onSelectTable={(id) => setSelected(tables.find((t) => t.id === id) || null)}
            onPositionSaved={fetchData}
            onReservationClick={(r) => openReservation(r)}
            onMoveReservation={(reservationId, tableId) => moveReservation(reservationId, tableId)}
            onSeatWaitlist={(entryId, tableId) => seatWaitlist(entryId, tableId)}
          />
        </Card>
      ) : (
        <Card className="p-8 rounded-3xl">
          <div className="grid grid-cols-8 gap-6 min-h-[400px]">
            {filtered.map((table, idx) => {
              const config = STATUS_CONFIG[table.status];
              const col = ((idx % 4) * 2) + 1;
              const row = Math.floor(idx / 4) + 1;
              return (
                <button key={table.id} onClick={() => setSelected(table)}
                  style={{ gridColumn: `${col} / span 2`, gridRow: `${row} / span 1` }}
                  className={`rounded-2xl p-5 text-white text-center transition hover:scale-105 hover:shadow-lg ${config.dot}`}>
                  <p className="text-2xl font-bold">{table.name}</p>
                  <p className="text-sm opacity-80 mt-1">{table.seats} seats</p>
                  {table.assignedWaiter && <p className="text-xs opacity-70 mt-1"><User className="w-4 h-4 inline-block" /> {table.assignedWaiter}</p>}
                  {table.status === "occupied" && table.occupiedAt && (
                    <p className="text-xs opacity-70 mt-1"><Timer className="w-4 h-4 inline-block" /> {duration(table.occupiedAt)}</p>
                  )}
                  <span className="inline-block mt-2 text-xs bg-white/20 rounded-full px-3 py-0.5">{config.label}</span>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* Section Form */}
      <Modal
        open={showSectionForm}
        onClose={() => setShowSectionForm(false)}
        title="Add Section"
        size="sm"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setShowSectionForm(false)}>Cancel</Button>
            <Button variant="primary" className="flex-1" onClick={handleAddSection} disabled={!newSectionName}>Add</Button>
          </>
        }
      >
        <Input value={newSectionName} onChange={(e) => setNewSectionName(e.target.value)} placeholder="e.g. Patio" autoFocus />
      </Modal>

      {/* Quick Reserve Modal */}
      <Modal
        open={showQuickReserve}
        onClose={() => setShowQuickReserve(false)}
        title="Quick Reserve"
        description={`${resDate} Â· confirmed reservation (walk-in allowed)`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setShowQuickReserve(false)}>Cancel</Button>
            <Button variant="primary" className="flex-1" onClick={quickReserve} disabled={!qrForm.customerName.trim() || !qrForm.time || resSaving}>
              {resSaving ? "Saving..." : "Reserve"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <Label>Customer Name</Label>
            <Input value={qrForm.customerName} onChange={(e) => setQrForm({ ...qrForm, customerName: e.target.value })} placeholder="e.g. Walk-in party" autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Phone</Label>
              <Input value={qrForm.customerPhone} onChange={(e) => setQrForm({ ...qrForm, customerPhone: e.target.value })} placeholder="Optional" />
            </div>
            <div>
              <Label>Guests</Label>
              <Input type="number" min={1} value={qrForm.guestCount} onChange={(e) => setQrForm({ ...qrForm, guestCount: Number(e.target.value) })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Time</Label>
              <Input type="time" value={qrForm.time} onChange={(e) => setQrForm({ ...qrForm, time: e.target.value })} />
            </div>
            <div>
              <Label>Table</Label>
              <Select value={qrForm.tableId} onChange={(e) => setQrForm({ ...qrForm, tableId: e.target.value })}>
                <option value="">No table / Walk-in</option>
                {tables.map((t) => <option key={t.id} value={t.id}>Table {t.name}</option>)}
              </Select>
            </div>
          </div>
          <div>
            <Label>Note</Label>
            <Input value={qrForm.note} onChange={(e) => setQrForm({ ...qrForm, note: e.target.value })} placeholder="Optional" />
          </div>
        </div>
      </Modal>

      {/* Reservation Actions Modal */}
      {resModal && (
        <Modal
          open
          onClose={() => setResModal(null)}
          title={resModal.customerName}
          description={`${resDate} Â· ${resModal.time} Â· ${resModal.guestCount} guests${resModal.customerPhone ? ` Â· ${resModal.customerPhone}` : ""}`}
          size="sm"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <Button variant="success" size="sm" onClick={() => reservationStatus(resModal.id, "seated")} disabled={resModal.status !== "confirmed"}>
                Seat
              </Button>
              <Button variant="warning" size="sm" onClick={() => reservationStatus(resModal.id, "cancelled")} disabled={resModal.status !== "confirmed"}>
                Cancel
              </Button>
              <Button variant="secondary" size="sm" onClick={() => reservationStatus(resModal.id, "no_show")} disabled={resModal.status !== "confirmed"}>
                No-show
              </Button>
            </div>
            {resModal.status !== "confirmed" && (
              <p className="text-xs text-slate-400 dark:text-slate-500">Status: <span className="font-medium">{resModal.status}</span></p>
            )}
            {resModal.note && <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2">{resModal.note}</p>}

            <div className="border-t pt-4 space-y-3">
              <div>
                <Label>Customer Name</Label>
                <Input value={resForm.customerName} onChange={(e) => setResForm({ ...resForm, customerName: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Phone</Label>
                  <Input value={resForm.customerPhone} onChange={(e) => setResForm({ ...resForm, customerPhone: e.target.value })} />
                </div>
                <div>
                  <Label>Guests</Label>
                  <Input type="number" min={1} value={resForm.guestCount} onChange={(e) => setResForm({ ...resForm, guestCount: Number(e.target.value) })} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Time</Label>
                  <Input type="time" value={resForm.time} onChange={(e) => setResForm({ ...resForm, time: e.target.value })} />
                </div>
                <div>
                  <Label>Table</Label>
                  <Select value={resMoveTableId} onChange={(e) => setResMoveTableId(e.target.value)}>
                    <option value="">No table / Walk-in</option>
                    {tables.map((t) => <option key={t.id} value={t.id}>Table {t.name}</option>)}
                  </Select>
                </div>
              </div>
              <div>
                <Label>Note</Label>
                <Input value={resForm.note} onChange={(e) => setResForm({ ...resForm, note: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button variant="secondary" onClick={() => moveReservation(resModal.id, resMoveTableId)} disabled={!resMoveTableId}>
                  Move to Table
                </Button>
                <Button variant="primary" onClick={() => saveReservation(resModal.id)} disabled={!resForm.customerName.trim() || !resForm.time}>
                  Save Details
                </Button>
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* Table Detail Modal */}
      {selected && (
        <Modal
          open
          onClose={() => setSelected(null)}
          title={editMode ? "Edit Table" : selected.name}
          description={
            editMode
              ? undefined
              : `${selected.seats} seats Â· ${STATUS_CONFIG[selected.status].label}${selected.status === "occupied" && selected.occupiedAt ? ` Â· elapsed ${duration(selected.occupiedAt)}` : ""}`
          }
          size="sm"
        >
          {editMode ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className={`w-4 h-4 rounded-full ${STATUS_CONFIG[selected.status].dot}`} />
                <span className="text-xs text-slate-400 dark:text-slate-500">Table ID: {selected.id.slice(0, 8).toUpperCase()}</span>
              </div>
              <div>
                <Label>Table Name</Label>
                <Input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Seats</Label>
                  <Input type="number" min={1} value={editForm.seats} onChange={(e) => setEditForm({ ...editForm, seats: Number(e.target.value) })} />
                </div>
                <div>
                  <Label>Shape</Label>
                  <Select value={editForm.shape} onChange={(e) => setEditForm({ ...editForm, shape: e.target.value })}>
                    <option value="rect">Rectangle</option>
                    <option value="circle">Circle</option>
                    <option value="square">Square</option>
                    <option value="booth">Booth</option>
                    <option value="counter">Counter</option>
                    <option value="outdoor">Outdoor</option>
                  </Select>
                </div>
              </div>
              <div>
                <Label>Section</Label>
                <Select value={editForm.sectionId} onChange={(e) => setEditForm({ ...editForm, sectionId: e.target.value })}>
                  <option value="">No section</option>
                  {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </div>
              <div>
                <Label>Floor</Label>
                <Select value={editForm.floorId} onChange={(e) => setEditForm({ ...editForm, floorId: e.target.value })}>
                  <option value="">No floor</option>
                  {floors.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </Select>
              </div>
              <div>
                <Label>Default Waiter</Label>
                <Select value={editForm.defaultWaiterId} onChange={(e) => setEditForm({ ...editForm, defaultWaiterId: e.target.value })}>
                  <option value="">None</option>
                  {waiters.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Min. Spend</Label>
                  <Input type="number" min={0} step="0.01" value={editForm.minSpend} onChange={(e) => setEditForm({ ...editForm, minSpend: Number(e.target.value) })} />
                </div>
                <div>
                  <Label>Merge Group</Label>
                  <Input value={editForm.mergeGroup} onChange={(e) => setEditForm({ ...editForm, mergeGroup: e.target.value })} placeholder="e.g. Group A" />
                </div>
              </div>
              <div>
                <Label>Notes</Label>
                <Input value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} placeholder="e.g. near window" />
              </div>
              <div className="flex gap-3 pt-2">
                <Button variant="primary" className="flex-1" disabled={!editForm.name.trim()} onClick={async () => {
                  try {
                    const body: Record<string, any> = {
                      name: editForm.name,
                      seats: editForm.seats,
                      sectionId: editForm.sectionId || null,
                      floorId: editForm.floorId || null,
                      shape: editForm.shape,
                      minSpend: editForm.minSpend,
                      mergeGroup: editForm.mergeGroup || null,
                      notes: editForm.notes || null,
                      defaultWaiterId: editForm.defaultWaiterId || null,
                    };
                    await api.put(`/tables/${selected.id}`, body);
                    fetchData();
                    setEditMode(false);
                    toast("Table updated!", "success");
                  } catch { toast("Failed to update table", "error"); }
                }}>Save</Button>
                <Button variant="secondary" className="flex-1" onClick={() => setEditMode(false)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className={`w-4 h-4 rounded-full ${STATUS_CONFIG[selected.status].dot}`} />
                <span className="text-sm text-slate-500 dark:text-slate-400">{STATUS_CONFIG[selected.status].label}</span>
                {selected.section && (
                  <span className="text-xs text-slate-400 dark:text-slate-500 mt-1" style={{ color: selected.section.color }}>{selected.section.name}</span>
                )}
              </div>

              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Change Status</p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(STATUS_CONFIG) as TableStatus[]).map((status) => (
                  <button key={status} onClick={() => updateStatus(selected.id, status)}
                    className={`px-4 py-3 rounded-xl text-sm font-medium transition flex items-center gap-2 ${selected.status === status ? "bg-slate-800 text-white dark:bg-slate-700" : "bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-700 dark:text-slate-300"}`}>
                    <span className={`w-2.5 h-2.5 rounded-full ${STATUS_CONFIG[status].dot}`} />
                    {STATUS_CONFIG[status].label}
                  </button>
                ))}
              </div>

              {/* Today's Reservations */}
              {reservations.filter((r) => r.tableId === selected.id && r.status === "confirmed").length > 0 && (
                <div className="border-t pt-4 mt-4">
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-2">Reservations ({resDate})</p>
                  <div className="space-y-2">
                    {reservations.filter((r) => r.tableId === selected.id && r.status === "confirmed").map((r) => (
                      <div key={r.id} className="rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/30 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate">{r.customerName}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              <Clock className="w-3.5 h-3.5 inline-block mr-0.5 -mt-0.5" />
                              {r.time} Â· {r.guestCount} guests{r.customerPhone ? ` Â· ${r.customerPhone}` : ""}
                            </p>
                            {r.note && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{r.note}</p>}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Button variant="success" size="sm" onClick={() => seatReservation(r.id)}>Seat</Button>
                            <Button variant="ghost" size="sm" onClick={() => reservationStatus(r.id, "cancelled")}>Cancel</Button>
                            <Button variant="ghost" size="sm" onClick={() => reservationStatus(r.id, "no_show")}>No-show</Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Seat from Waitlist */}
              {selected.status === "available" && waitlist.filter((w) => w.status === "waiting").length > 0 && (
                <div className="border-t pt-4 mt-4">
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-2">Seat from Waitlist</p>
                  <div className="space-y-2">
                    {waitlist.filter((w) => w.status === "waiting").map((w) => (
                      <div key={w.id} className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 truncate">{w.partyName}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            <Users className="w-3.5 h-3.5 inline-block mr-0.5 -mt-0.5" />
                            {w.partySize} guests{w.estimatedWaitMin != null ? ` Â· est. ${w.estimatedWaitMin} min` : ""}
                            {w.partySize > selected.seats && <span className="text-amber-500 font-medium ml-1">(needs {w.partySize - selected.seats} more seats)</span>}
                          </p>
                        </div>
                        <Button variant="success" size="sm" className="shrink-0" onClick={() => seatWaitlist(w.id, selected.id)}>
                          Seat
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Operations */}
              {(selected.status === "occupied" || selected.status === "food_preparing" || selected.status === "waiting_payment") && (
                <div className="grid grid-cols-2 gap-2 border-t pt-4 mt-4">
                  <button onClick={() => requestBill(selected.id)} className="bg-sales-light text-sales py-2 rounded-xl text-xs font-semibold hover:bg-sales/15 transition dark:bg-sales/25 dark:text-sales dark:hover:bg-sales/35">Request Bill</button>
                  <button onClick={handleSplit} className="bg-sales-light text-sales py-2 rounded-xl text-xs font-semibold hover:bg-sales/15 transition dark:bg-sales/25 dark:text-sales dark:hover:bg-sales/35">Split</button>
                  <button onClick={handleMerge} className="bg-sales-light text-sales py-2 rounded-xl text-xs font-semibold hover:bg-sales/15 transition dark:bg-sales/25 dark:text-sales dark:hover:bg-sales/35">Merge</button>
                  <button onClick={handleTransfer} className="bg-sales-light text-sales py-2 rounded-xl text-xs font-semibold hover:bg-sales/15 transition dark:bg-sales/25 dark:text-sales dark:hover:bg-sales/35">Transfer</button>
                </div>
              )}

              <div className="border-t pt-4 mt-4 space-y-2">
                <Button variant="primary" className="w-full" onClick={() => { setEditMode(true); setEditForm({ name: selected.name, seats: selected.seats, sectionId: selected.sectionId || "", shape: selected.shape || "rect", minSpend: selected.minSpend ?? 0, mergeGroup: selected.mergeGroup || "", notes: selected.notes || "", defaultWaiterId: selected.defaultWaiterId || "", floorId: selected.floorId || "" }); }}>
                  Edit Table
                </Button>

                <Input placeholder="Waiter name/ID" value={waiterName} onChange={(e) => setWaiterName(e.target.value)} />
                <Button variant="success" className="w-full" onClick={() => handleAssignWaiter(selected.id)} disabled={!waiterName}>
                  {selected.assignedWaiter ? `Reassign (${selected.assignedWaiter})` : "Assign Waiter"}
                </Button>

                {/* Cleaning workflow */}
                <div className="border-t pt-4">
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-2">Cleaning</p>
                  {selected.status === "cleaning" ? (
                    <>
                      <div className="flex gap-2">
                        <Input placeholder="Cleaner name" value={cleanerName} onChange={(e) => setCleanerName(e.target.value)} />
                        <Button variant="success" onClick={() => assignCleaner(selected.id, cleanerName)} disabled={!cleanerName.trim()}>
                          Assign
                        </Button>
                      </div>
                      {selected.cleanerName && (
                        <p className="text-xs text-slate-400 mt-2">Assigned to <span className="font-medium text-slate-600 dark:text-slate-300">{selected.cleanerName}</span></p>
                      )}
                      <Button variant="success" className="w-full mt-3" onClick={() => completeCleaning(selected.id)}>
                        Mark Ready / Available
                      </Button>
                    </>
                  ) : (
                    <Button variant="warning" className="w-full" onClick={() => requestCleaning(selected.id)}>
                      Request Cleaning
                    </Button>
                  )}
                </div>

                <div className="border-t pt-4">
                  <Button variant="primary" className="w-full" onClick={handleGenerateQr} disabled={qrLoading}>
                    {qrLoading ? "Generating..." : selected.qrHash ? "Regenerate QR" : "Generate QR"}
                  </Button>
                  {qrDataUrl && (
                    <div className="mt-4 flex flex-col items-center">
                      <img src={qrDataUrl} alt="QR Code" className="w-48 h-48" />
                      <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">Scan to view menu & order</p>
                    </div>
                  )}
                </div>

                <Button variant="danger" className="w-full" onClick={() => handleDeleteTable(selected.id)}>
                  Delete Table
                </Button>
              </div>

              {/* Activity Timeline */}
              <div className="border-t pt-4 mt-4">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-3">Activity</p>
                {activities.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500">No activity yet</p>
                ) : (
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {activities.map((act) => (
                      <div key={act.id} className="flex items-start gap-2 text-xs">
                        <span className="w-1.5 h-1.5 rounded-full bg-sales mt-1.5 shrink-0" />
                        <div>
                          <p className="text-slate-600 dark:text-slate-300">{act.message}</p>
                          <p className="text-slate-400 dark:text-slate-500">{new Date(act.createdAt).toLocaleString()}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <Button variant="ghost" className="w-full text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-transparent dark:hover:bg-transparent" onClick={() => setSelected(null)}>
                Close
              </Button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

export default function TablesPage() {
  return <FeatureGate route="/tables"><TablesPageInner /></FeatureGate>;
}
