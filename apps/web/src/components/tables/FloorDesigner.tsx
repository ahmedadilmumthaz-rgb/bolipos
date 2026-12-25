"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Armchair, Building2, ChefHat, Circle, Clock, DoorOpen, Landmark, Move,
  RotateCw, Rows3, Square, Trash2, Users, BrickWall,
} from "lucide-react";

import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { useSocketEvent } from "@/lib/socket";

export interface FloorTable {
  id: string;
  name: string;
  seats: number;
  status: string;
  assignedWaiter?: string;
  qrHash?: string;
  occupiedAt?: string | null;
  sectionId?: string | null;
  floorId?: string | null;
  posX?: number;
  posY?: number;
  shape?: string;
  width?: number;
  height?: number;
}

export interface FloorSection {
  id: string;
  name: string;
  color: string;
  floorId?: string | null;
}

export interface FloorData {
  id: string;
  name: string;
  sortOrder: number;
  width: number;
  height: number;
}

export interface FloorObject {
  id: string;
  type: string;
  label?: string | null;
  color?: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface FloorReservation {
  id: string;
  customerName: string;
  customerPhone?: string | null;
  guestCount: number;
  time: string;
  status: string;
  tableId?: string | null;
  note?: string | null;
}

export interface WaitingParty {
  id: string;
  partyName: string;
  partySize: number;
  phone?: string | null;
  status: string;
  estimatedWaitMin?: number | null;
}

export const STATUS_COLORS: Record<string, string> = {
  available: "bg-emerald-500",
  occupied: "bg-rose-500",
  reserved: "bg-sky-500",
  cleaning: "bg-yellow-500",
  waiting_payment: "bg-orange-500",
  bill_requested: "bg-red-500",
  food_preparing: "bg-purple-500",
  disabled: "bg-slate-400",
  closed: "bg-slate-400",
};

export const STATUS_LABELS: Record<string, string> = {
  available: "Available",
  occupied: "Occupied",
  reserved: "Reserved",
  cleaning: "Cleaning",
  waiting_payment: "Waiting Payment",
  bill_requested: "Bill Requested",
  food_preparing: "Food Preparing",
  disabled: "Disabled",
  closed: "Closed",
};

const OBJECT_META: Record<string, { label: string; icon: any; color: string; defaultW: number; defaultH: number }> = {
  wall: { label: "Wall", icon: BrickWall, color: "#64748b", defaultW: 200, defaultH: 12 },
  kitchen: { label: "Kitchen", icon: ChefHat, color: "#94a3b8", defaultW: 180, defaultH: 90 },
  bar: { label: "Bar", icon: Rows3, color: "#a16207", defaultW: 260, defaultH: 36 },
  cashier: { label: "Cashier", icon: Landmark, color: "#0f766e", defaultW: 90, defaultH: 60 },
  entrance: { label: "Entrance", icon: DoorOpen, color: "#0369a1", defaultW: 60, defaultH: 24 },
  waiting: { label: "Waiting Area", icon: Users, color: "#7c3aed", defaultW: 140, defaultH: 90 },
  partition: { label: "Partition", icon: Building2, color: "#57534e", defaultW: 120, defaultH: 10 },
  other: { label: "Object", icon: Square, color: "#64748b", defaultW: 100, defaultH: 60 },
};

const TABLE_SHAPE_STYLE: Record<string, string> = {
  rect: "rounded-lg",
  circle: "rounded-full",
  square: "rounded-lg",
  booth: "rounded-3xl",
  counter: "rounded-md",
  outdoor: "rounded-lg border-2 border-dashed border-white/60",
};

interface FloorDesignerProps {
  tables: FloorTable[];
  sections: FloorSection[];
  reservations?: FloorReservation[];
  waitlist?: WaitingParty[];
  onSelectTable: (id: string) => void;
  onPositionSaved: () => void;
  onReservationClick?: (reservation: FloorReservation) => void;
  onMoveReservation?: (reservationId: string, tableId: string) => void;
  onSeatWaitlist?: (entryId: string, tableId: string) => void;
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
  peakHours: { hour: number; orders: number }[];
}

export default function FloorDesigner({ tables, sections, reservations, waitlist, onSelectTable, onPositionSaved, onReservationClick, onMoveReservation, onSeatWaitlist }: FloorDesignerProps) {
  const { toast } = useToast();
  const [floors, setFloors] = useState<FloorData[]>([]);
  const [currentFloorId, setCurrentFloorId] = useState<string | null>(null);
  const [objects, setObjects] = useState<FloorObject[]>([]);
  const [floorLoading, setFloorLoading] = useState(true);
  const [occupancy, setOccupancy] = useState<Occupancy | null>(null);
  const [heatmap, setHeatmap] = useState(false);

  const [activeTool, setActiveTool] = useState<string | null>(null);
  const [selectedObject, setSelectedObject] = useState<FloorObject | null>(null);
  const [dragOverTableId, setDragOverTableId] = useState<string | null>(null);

  const [dragging, setDragging] = useState<{ kind: "table" | "object"; id: string; grabX: number; grabY: number } | null>(null);
  const [resizing, setResizing] = useState<{ kind: "table" | "object"; id: string; startW: number; startH: number; startX: number; startY: number } | null>(null);
  const [rotating, setRotating] = useState<{ kind: "object"; id: string; startX: number; startY: number; startRot: number } | null>(null);

  const movedRef = useRef(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const localTables = useRef<FloorTable[]>([]);
  const localObjects = useRef<FloorObject[]>([]);
  const [preview, setPreview] = useState<{ x: number; y: number } | null>(null);

  localTables.current = tables;
  localObjects.current = objects;

  const resByTable = useMemo(() => {
    const map = new Map<string, FloorReservation[]>();
    for (const r of reservations || []) {
      if (r.status !== "confirmed" || !r.tableId) continue;
      const arr = map.get(r.tableId) || [];
      arr.push(r);
      map.set(r.tableId, arr);
    }
    return map;
  }, [reservations]);

  const unassigned = useMemo(
    () => (reservations || []).filter((r) => r.status === "confirmed" && !r.tableId),
    [reservations]
  );

  const waiting = useMemo(() => (waitlist || []).filter((w) => w.status === "waiting"), [waitlist]);

  const currentFloor = useMemo(() => floors.find((f) => f.id === currentFloorId), [floors, currentFloorId]);

  const fetchFloors = useCallback(async () => {
    try {
      const list = await api.get<FloorData[]>("/tables/floors");
      setFloors(list);
      setCurrentFloorId((prev) => {
        if (prev && list.some((f) => f.id === prev)) return prev;
        return list[0]?.id || null;
      });
    } catch { /* offline */ }
    setFloorLoading(false);
  }, []);

  const fetchObjects = useCallback(async (floorId: string) => {
    try {
      const full = await api.get<{ objects: FloorObject[] }>(`/tables/floors/${floorId}/full`);
      setObjects(full.objects || []);
    } catch { setObjects([]); }
  }, []);

  const fetchOccupancy = useCallback(async () => {
    try {
      const data = await api.get<Occupancy>("/tables/occupancy");
      setOccupancy(data);
    } catch { /* optional */ }
  }, []);

  useEffect(() => { fetchFloors(); }, [fetchFloors]);
  useEffect(() => { fetchOccupancy(); }, [fetchOccupancy]);

  useEffect(() => {
    if (currentFloorId) fetchObjects(currentFloorId);
    else setObjects([]);
  }, [currentFloorId, fetchObjects]);

  useSocketEvent("floor:updated", () => { fetchFloors(); if (currentFloorId) fetchObjects(currentFloorId); });
  useSocketEvent("table:updated", () => { fetchObjects(currentFloorId || ""); fetchOccupancy(); });

  const addFloor = async () => {
    const name = prompt("Floor name (e.g. Ground Floor):");
    if (!name) return;
    try {
      await api.post("/tables/floors", { name });
      fetchFloors();
      toast("Floor added!", "success");
    } catch { toast("Failed to add floor", "error"); }
  };

  const renameFloor = async () => {
    if (!currentFloorId) return;
    const name = prompt("Rename floor:", currentFloor?.name || "");
    if (!name || name === currentFloor?.name) return;
    try {
      await api.put(`/tables/floors/${currentFloorId}`, { name });
      fetchFloors();
      toast("Floor renamed!", "success");
    } catch { toast("Failed to rename floor", "error"); }
  };

  const deleteFloor = async () => {
    if (!currentFloorId) return;
    if (!confirm(`Delete "${currentFloor?.name}"? This only works if it has no tables.`)) return;
    try {
      await api.delete(`/tables/floors/${currentFloorId}`);
      setCurrentFloorId(null);
      fetchFloors();
      toast("Floor deleted", "success");
    } catch { toast("Failed to delete floor", "error"); }
  };

  const placeObject = (e: React.MouseEvent, type: string) => {
    const meta = OBJECT_META[type];
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(0, e.clientX - rect.left - (meta.defaultW / 2));
    const y = Math.max(0, e.clientY - rect.top - (meta.defaultH / 2));
    if (!currentFloorId) return;
    api.post(`/tables/floors/${currentFloorId}/objects`, {
      type, label: meta.label, color: meta.color,
      x, y, width: meta.defaultW, height: meta.defaultH, rotation: 0,
    }).then(() => { fetchObjects(currentFloorId); setActiveTool(null); toast("Object placed", "success"); })
      .catch(() => toast("Failed to place object", "error"));
  };

  const handleTableDragStart = (e: React.PointerEvent, table: FloorTable) => {
    e.preventDefault();
    e.stopPropagation();
    movedRef.current = false;
    const rect = boardRef.current?.getBoundingClientRect();
    const grabX = e.clientX - ((table.posX || 0) + (rect?.left || 0));
    const grabY = e.clientY - ((table.posY || 0) + (rect?.top || 0));
    setDragging({ kind: "table", id: table.id, grabX, grabY });
  };

  const handleObjectDragStart = (e: React.PointerEvent, obj: FloorObject) => {
    e.preventDefault();
    e.stopPropagation();
    movedRef.current = false;
    setSelectedObject(obj);
    const rect = boardRef.current?.getBoundingClientRect();
    const grabX = e.clientX - (obj.x + (rect?.left || 0));
    const grabY = e.clientY - (obj.y + (rect?.top || 0));
    setDragging({ kind: "object", id: obj.id, grabX, grabY });
  };

  const handleDragMove = (e: React.PointerEvent) => {
    if (!dragging || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    const maxW = currentFloor?.width || 1200;
    const maxH = currentFloor?.height || 800;
    const x = Math.max(0, Math.min(maxW, e.clientX - rect.left - dragging.grabX));
    const y = Math.max(0, Math.min(maxH, e.clientY - rect.top - dragging.grabY));
    if (dragging.kind === "table") {
      const prev = localTables.current.find((t) => t.id === dragging.id);
      if (prev && (Math.abs(x - (prev.posX || 0)) > 2 || Math.abs(y - (prev.posY || 0)) > 2)) movedRef.current = true;
      // optimistic local render
      const idx = localTables.current.findIndex((t) => t.id === dragging.id);
      if (idx >= 0) localTables.current[idx] = { ...localTables.current[idx], posX: x, posY: y };
      setPreview({ x, y });
    } else {
      const prev = localObjects.current.find((o) => o.id === dragging.id);
      if (prev && (Math.abs(x - prev.x) > 2 || Math.abs(y - prev.y) > 2)) movedRef.current = true;
      const idx = localObjects.current.findIndex((o) => o.id === dragging.id);
      if (idx >= 0) localObjects.current[idx] = { ...localObjects.current[idx], x, y };
      setPreview({ x, y });
    }
  };

  const handleDragEnd = async () => {
    if (!dragging) return;
    const d = dragging;
    setDragging(null);
    setPreview(null);
    if (!movedRef.current) return;
    try {
      if (d.kind === "table") {
        const t = localTables.current.find((x) => x.id === d.id);
        if (t) await api.put(`/tables/${t.id}`, { posX: t.posX, posY: t.posY });
      } else {
        const o = localObjects.current.find((x) => x.id === d.id);
        if (o) await api.put(`/tables/objects/${o.id}`, { x: o.x, y: o.y });
      }
      onPositionSaved();
      fetchObjects(currentFloorId || "");
    } catch { toast("Failed to save position", "error"); }
  };

  const handleResizeStart = (e: React.PointerEvent, kind: "table" | "object", id: string) => {
    e.preventDefault();
    e.stopPropagation();
    const target = kind === "table" ? localTables.current.find((t) => t.id === id) : localObjects.current.find((o) => o.id === id);
    if (!target) return;
    const w = kind === "table" ? (target as any).width || 120 : (target as any).width;
    const h = kind === "table" ? (target as any).height || 72 : (target as any).height;
    setResizing({ kind, id, startW: w, startH: h, startX: e.clientX, startY: e.clientY });
  };

  const handleResizeMove = (e: React.PointerEvent) => {
    if (!resizing) return;
    const dx = e.clientX - resizing.startX;
    const dy = e.clientY - resizing.startY;
    const minW = resizing.kind === "table" ? 60 : 20;
    const minH = resizing.kind === "table" ? 40 : 10;
    const nw = Math.max(minW, resizing.startW + dx);
    const nh = Math.max(minH, resizing.startH + dy);
    if (resizing.kind === "table") {
      const idx = localTables.current.findIndex((t) => t.id === resizing.id);
      if (idx >= 0) localTables.current[idx] = { ...localTables.current[idx], width: nw, height: nh };
      setPreview({ x: nw, y: nh });
    } else {
      const idx = localObjects.current.findIndex((o) => o.id === resizing.id);
      if (idx >= 0) localObjects.current[idx] = { ...localObjects.current[idx], width: nw, height: nh };
      setPreview({ x: nw, y: nh });
    }
  };

  const handleResizeEnd = async () => {
    if (!resizing) return;
    const r = resizing;
    setResizing(null);
    setPreview(null);
    try {
      if (r.kind === "table") {
        const t = localTables.current.find((x) => x.id === r.id);
        if (t) await api.put(`/tables/${t.id}`, { width: t.width, height: t.height });
      } else {
        const o = localObjects.current.find((x) => x.id === r.id);
        if (o) await api.put(`/tables/objects/${o.id}`, { width: o.width, height: o.height });
      }
      fetchObjects(currentFloorId || "");
    } catch { toast("Failed to save size", "error"); }
  };

  const handleRotateStart = (e: React.PointerEvent, obj: FloorObject) => {
    e.preventDefault();
    e.stopPropagation();
    setRotating({ kind: "object", id: obj.id, startX: e.clientX, startY: e.clientY, startRot: obj.rotation || 0 });
  };

  const handleRotateMove = (e: React.PointerEvent) => {
    if (!rotating || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    const obj = localObjects.current.find((o) => o.id === rotating.id);
    if (!obj) return;
    const cx = obj.x + (obj.width / 2);
    const cy = obj.y + (obj.height / 2);
    const a1 = Math.atan2(rotating.startY - rect.top - cy, rotating.startX - rect.left - cx);
    const a2 = Math.atan2(e.clientY - rect.top - cy, e.clientX - rect.left - cx);
    let deg = rotating.startRot + Math.round(((a2 - a1) * 180) / Math.PI);
    deg = ((deg % 360) + 360) % 360;
    const idx = localObjects.current.findIndex((o) => o.id === rotating.id);
    if (idx >= 0) localObjects.current[idx] = { ...localObjects.current[idx], rotation: deg };
  };

  const handleRotateEnd = async () => {
    if (!rotating) return;
    const r = rotating;
    setRotating(null);
    const o = localObjects.current.find((x) => x.id === r.id);
    if (!o) return;
    try {
      await api.put(`/tables/objects/${o.id}`, { rotation: o.rotation });
    } catch { toast("Failed to save rotation", "error"); }
  };

  const deleteObject = async () => {
    if (!selectedObject) return;
    try {
      await api.delete(`/tables/objects/${selectedObject.id}`);
      setSelectedObject(null);
      fetchObjects(currentFloorId || "");
      toast("Object deleted", "success");
    } catch { toast("Failed to delete object", "error"); }
  };

  if (floorLoading) {
    return <div className="py-20 text-center text-sm text-slate-400">Loading floors...</div>;
  }

  const sectionZones = sections
    .filter((s) => s.floorId === currentFloorId)
    .map((section) => {
      const sectionTables = localTables.current.filter((t) => t.sectionId === section.id);
      if (sectionTables.length === 0) return null;
      const xs = sectionTables.map((t) => t.posX || 0);
      const ys = sectionTables.map((t) => t.posY || 0);
      const minX = Math.min(...xs) - 20;
      const maxX = Math.max(...xs) + (sectionTables[0].width || 120) + 20;
      const minY = Math.min(...ys) - 34;
      const maxY = Math.max(...ys) + (sectionTables[0].height || 72) + 30;
      return (
        <div
          key={section.id}
          className="absolute rounded-2xl border-2 pointer-events-none"
          style={{
            left: minX, top: minY,
            width: maxX - minX, height: maxY - minY,
            borderColor: section.color + "66",
            backgroundColor: section.color + "14",
          }}
        >
          <span className="absolute -top-3 left-3 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white" style={{ backgroundColor: section.color }}>
            {section.name}
          </span>
        </div>
      );
    });

  const canvasW = currentFloor?.width || 1200;
  const canvasH = currentFloor?.height || 800;

  return (
    <div className="space-y-4">
      {/* Floor tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {floors.map((f) => (
          <button
            key={f.id}
            onClick={() => setCurrentFloorId(f.id)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition flex items-center gap-2 ${
              currentFloorId === f.id
                ? "bg-slate-800 text-white dark:bg-slate-700"
                : "bg-white border border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            <Building2 className="w-4 h-4" /> {f.name}
          </button>
        ))}
        <button onClick={addFloor} className="px-3 py-2 rounded-xl text-sm font-medium bg-sales/10 text-sales hover:bg-sales/20 transition">+ Floor</button>
        {currentFloorId && (
          <>
            <button onClick={renameFloor} className="px-2 py-2 rounded-xl text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300" title="Rename">✎</button>
            <button onClick={deleteFloor} className="px-2 py-2 rounded-xl text-xs text-rose-500 hover:text-rose-700 flex items-center gap-1" title="Delete floor"><Trash2 className="w-3.5 h-3.5" /> Delete</button>
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-400 dark:text-slate-500 mr-1">Add objects:</span>
        {Object.entries(OBJECT_META).map(([type, meta]) => {
          const Icon = meta.icon;
          return (
            <button
              key={type}
              onClick={() => setActiveTool(activeTool === type ? null : type)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-1.5 border ${
                activeTool === type
                  ? "bg-sales text-white border-sales"
                  : "bg-white border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"
              }`}
            >
              <Icon className="w-3.5 h-3.5" style={activeTool === type ? undefined : { color: meta.color }} /> {meta.label}
            </button>
          );
        })}
        {activeTool && <span className="text-xs text-sales">Click on the plan to place</span>}
        <span className="ml-auto flex items-center gap-3">
          {selectedObject && (
            <button onClick={deleteObject} className="text-xs text-rose-500 hover:text-rose-700 flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" /> Delete object</button>
          )}
          <span className="text-xs text-slate-400 dark:text-slate-500 hidden sm:flex items-center gap-1"><Move className="w-3.5 h-3.5" /> Drag tables to arrange · drag corner to resize</span>
        </span>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3">
        {Object.entries(STATUS_COLORS).map(([status, dot]) => (
          <span key={status} className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className={`w-2.5 h-2.5 rounded-full ${dot}`} /> {STATUS_LABELS[status]}
          </span>
        ))}
      </div>

      {/* Occupancy stat strip */}
      {occupancy && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3">
            <p className="text-xs text-slate-400 dark:text-slate-500">Occupied</p>
            <p className="text-2xl font-bold text-rose-500">{occupancy.occupiedCount}<span className="text-sm font-medium text-slate-400">/{occupancy.totalTables}</span></p>
          </div>
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3">
            <p className="text-xs text-slate-400 dark:text-slate-500">Available</p>
            <p className="text-2xl font-bold text-emerald-500">{occupancy.statusCounts["available"] || 0}</p>
          </div>
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3">
            <p className="text-xs text-slate-400 dark:text-slate-500">Reserved</p>
            <p className="text-2xl font-bold text-sky-500">{occupancy.statusCounts["reserved"] || 0}</p>
          </div>
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3">
            <p className="text-xs text-slate-400 dark:text-slate-500">Cleaning</p>
            <p className="text-2xl font-bold text-yellow-500">{occupancy.statusCounts["cleaning"] || 0}</p>
          </div>
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3">
            <p className="text-xs text-slate-400 dark:text-slate-500">Seat Utilization</p>
            <p className="text-2xl font-bold text-sales">{occupancy.utilizationPct}%</p>
          </div>
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3">
            <p className="text-xs text-slate-400 dark:text-slate-500">Avg Turnover</p>
            <p className="text-2xl font-bold">{occupancy.avgTurnoverMin}<span className="text-sm font-medium text-slate-400"> min</span></p>
          </div>
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-400 dark:text-slate-500">Heatmap</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">by revenue today</p>
            </div>
            <button
              onClick={() => setHeatmap(!heatmap)}
              className={`relative w-10 h-5 rounded-full transition ${heatmap ? "bg-sales" : "bg-slate-300 dark:bg-slate-600"}`}
            >
              <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition ${heatmap ? "left-5" : "left-0.5"}`} />
            </button>
          </div>
        </div>
      )}

      {waiting.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-3 py-2">
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Waiting ({waiting.length})</span>
          {waiting.map((w) => (
            <span
              key={w.id}
              draggable
              onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.setData("text/waitlist-id", w.id); e.dataTransfer.effectAllowed = "move"; }}
              onDragEnd={() => setDragOverTableId(null)}
              className="cursor-grab select-none inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500 text-white text-[10px] font-semibold shadow hover:bg-emerald-600"
              title="Drag onto an available table to seat"
            >
              <Users className="w-2.5 h-2.5" /> {w.partyName} · {w.partySize}
              {w.estimatedWaitMin != null && <span className="text-white/80 font-normal">· {w.estimatedWaitMin}m</span>}
            </span>
          ))}
          <span className="text-[10px] text-emerald-600/70 dark:text-emerald-400/70">drag onto an available table to seat</span>
        </div>
      )}

      {unassigned.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-sky-200 dark:border-sky-500/30 bg-sky-50 dark:bg-sky-500/10 px-3 py-2">
          <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">Walk-ins / Unassigned</span>
          {unassigned.map((r) => (
            <span
              key={r.id}
              draggable
              onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.setData("text/reservation-id", r.id); e.dataTransfer.effectAllowed = "move"; }}
              onDragEnd={() => setDragOverTableId(null)}
              onClick={(e) => { e.stopPropagation(); onReservationClick?.(r); }}
              className="cursor-grab select-none inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-500 text-white text-[10px] font-semibold shadow hover:bg-sky-600"
              title="Click for actions · drag onto a table to assign"
            >
              <Clock className="w-2.5 h-2.5" /> {r.time} · {r.customerName}{r.guestCount ? ` · ${r.guestCount}` : ""}
            </span>
          ))}
          <span className="text-[10px] text-sky-500/70 dark:text-sky-400/70">click for actions · drag onto a table to assign</span>
        </div>
      )}

      <div className="bg-grid-floor rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700">
        <div
          ref={boardRef}
          className="relative touch-none"
          style={{ width: canvasW, height: canvasH }}
          onPointerMove={(e) => { handleDragMove(e); handleResizeMove(e); handleRotateMove(e); }}
          onPointerUp={(e) => { handleDragEnd(); handleResizeEnd(); handleRotateEnd(); }}
          onPointerLeave={(e) => { handleDragEnd(); handleResizeEnd(); handleRotateEnd(); }}
          onClick={(e) => {
            if (activeTool) placeObject(e, activeTool);
            else if (!movedRef.current && !(e.target as HTMLElement).closest("[data-table]")) setSelectedObject(null);
          }}
        >
          {sectionZones}

          {/* Objects */}
          {localObjects.current.map((obj) => {
            const meta = OBJECT_META[obj.type] || OBJECT_META.other;
            const Icon = meta.icon;
            const isSelected = selectedObject?.id === obj.id;
            return (
              <div
                key={obj.id}
                className={`absolute cursor-grab active:cursor-grabbing touch-none select-none ${isSelected ? "ring-2 ring-sales" : ""}`}
                style={{ left: obj.x, top: obj.y, width: obj.width, height: obj.height, transform: `rotate(${obj.rotation || 0}deg)`, transformOrigin: "center" }}
                onPointerDown={(e) => handleObjectDragStart(e, obj)}
                onClick={(e) => { e.stopPropagation(); if (!movedRef.current) setSelectedObject(obj); }}
              >
                <div className="w-full h-full flex items-center justify-center gap-1 rounded-md overflow-hidden"
                  style={{ backgroundColor: (obj.color || "#64748b") + "cc", border: `1.5px solid ${obj.color || "#64748b"}` }}>
                  <Icon className="w-4 h-4 text-white/90 shrink-0" />
                  <span className="text-[10px] font-semibold text-white truncate">{obj.label}</span>
                </div>
                {isSelected && (
                  <>
                    <button
                      className="absolute -bottom-4 right-0 w-4 h-4 bg-sales text-white rounded-full text-[9px] leading-none flex items-center justify-center cursor-se-resize"
                      onPointerDown={(e) => handleResizeStart(e, "object", obj.id)}
                    >◢</button>
                    <button
                      className="absolute -top-3 -right-3 w-5 h-5 bg-slate-700 text-white rounded-full flex items-center justify-center cursor-pointer"
                      onPointerDown={(e) => handleRotateStart(e, obj)}
                    ><RotateCw className="w-3 h-3" /></button>
                  </>
                )}
              </div>
            );
          })}

          {/* Tables */}
          {localTables.current.filter((t) => t.floorId === currentFloorId).map((table) => {
            const statusColor = STATUS_COLORS[table.status] || STATUS_COLORS.available;
            const shapeStyle = TABLE_SHAPE_STYLE[table.shape || "rect"];
            const w = table.width || 120;
            const h = table.height || 72;
            const tableRes = resByTable.get(table.id);
            const heat = heatmap && occupancy ? (occupancy.byTable.find((b) => b.tableId === table.id)) : undefined;
            let heatStyle: React.CSSProperties | undefined;
            if (heat && heat.revenue > 0) {
              const max = Math.max(...occupancy!.byTable.map((b) => b.revenue), 1);
              const intensity = Math.min(0.85, 0.15 + (heat.revenue / max) * 0.7);
              heatStyle = { background: `rgba(220, 38, 38, ${intensity})` };
            }
            return (
              <div
                key={table.id}
                data-table
                onPointerDown={(e) => handleTableDragStart(e, table)}
                onClick={(e) => { e.stopPropagation(); if (!movedRef.current) onSelectTable(table.id); }}
                onDragOver={(e) => {
                  const types = Array.from(e.dataTransfer.types || []);
                  const isWaitlist = types.includes("text/waitlist-id");
                  if (isWaitlist && table.status !== "available") return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setDragOverTableId(table.id);
                }}
                onDragLeave={(e) => { e.preventDefault(); setDragOverTableId((prev) => (prev === table.id ? null : prev)); }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverTableId(null);
                  const rid = e.dataTransfer.getData("text/reservation-id");
                  if (rid) { onMoveReservation?.(rid, table.id); return; }
                  const wid = e.dataTransfer.getData("text/waitlist-id");
                  if (wid) onSeatWaitlist?.(wid, table.id);
                }}
                className={`absolute cursor-grab active:cursor-grabbing touch-none select-none p-3 text-white text-center transition shadow-md hover:shadow-lg ${heatStyle ? "" : statusColor} ${shapeStyle} ${table.status === "disabled" ? "opacity-50" : ""} ${tableRes?.length ? "ring-2 ring-sky-400" : ""} ${dragOverTableId === table.id ? "ring-4 ring-emerald-300" : ""} group`}
                style={{ left: table.posX || 0, top: table.posY || 0, width: w, height: h, ...heatStyle }}
                title={heat ? `${table.name} — ${heat.orders} orders · ${formatMoney(heat.revenue)}` : table.name}
              >
                <p className={`font-bold leading-none ${w < 80 ? "text-xs" : "text-lg"}`}>{table.name}</p>
                <p className="text-[10px] opacity-80 leading-tight">{table.seats} seats</p>
                {table.status === "occupied" && table.occupiedAt && (
                  <p className="text-[10px] opacity-80 leading-tight">{duration(table.occupiedAt)}</p>
                )}
                <span className="inline-block mt-0.5 text-[9px] bg-white/20 rounded-full px-2 py-0.5">{STATUS_LABELS[table.status] || table.status}</span>
                {tableRes && tableRes.length > 0 && (
                  <span
                    draggable
                    onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.setData("text/reservation-id", tableRes[0].id); e.dataTransfer.effectAllowed = "move"; }}
                    onDragEnd={() => setDragOverTableId(null)}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); onReservationClick?.(tableRes[0]); }}
                    className="absolute -top-3 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-md bg-sky-500 text-white text-[9px] font-semibold whitespace-nowrap shadow-lg cursor-pointer hover:bg-sky-600 z-10"
                    title="Click for actions · drag onto another table to move"
                  >
                    <Clock className="w-2.5 h-2.5 inline-block mr-0.5 -mt-0.5" />
                    {tableRes[0].time} · {tableRes[0].customerName}
                    {tableRes.length > 1 ? ` +${tableRes.length - 1}` : ""}
                  </span>
                )}
                {heat && heat.revenue > 0 && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-md bg-slate-900 text-white text-[9px] font-semibold whitespace-nowrap shadow-lg opacity-0 group-hover:opacity-100 pointer-events-none">
                    {formatMoney(heat.revenue)} · {heat.orders} orders
                  </span>
                )}
                <button
                  className="absolute -bottom-3 -right-3 w-5 h-5 bg-slate-800 text-white rounded-full text-[10px] leading-none flex items-center justify-center cursor-se-resize shadow"
                  onPointerDown={(e) => handleResizeStart(e, "table", table.id)}
                  title="Resize"
                >◢</button>
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-xs text-slate-400 dark:text-slate-500">
        Table: click to open · drag to move · corner handle to resize. Reservation badge: click for actions · drag to another table. Waiting party: drag onto a table to seat. Objects: drag to move · rotate handle · corner to resize.
      </p>
    </div>
  );
}

function duration(occupiedAt?: string | null): string {
  if (!occupiedAt) return "";
  const ms = Date.now() - new Date(occupiedAt).getTime();
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function formatMoney(n: number): string {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}
