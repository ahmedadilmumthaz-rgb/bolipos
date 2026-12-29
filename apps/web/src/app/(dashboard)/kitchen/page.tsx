"use client";

import FeatureGate from "@/components/FeatureGate";

import { useEffect, useState, useCallback, useRef } from "react";
import { ChefHat, NotebookPen, Volume2, VolumeX } from "lucide-react";

import {api} from "@/lib/api";
import {useToast} from "@/components/Toast";
import {useSocketEvent} from "@/lib/socket";
import { Button, Badge, Input, Modal, ConfirmDialog, EmptyState, LoadingText } from "@/components/ui";

function playChime() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1320, ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.3);
  } catch {}
}

interface KitchenStation {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
}

interface KitchenOrder {
  id: string;
  saleId?: string;
  stationId?: string;
  tableName?: string;
  items: string;
  status: string;
  priority: string;
  estimatedPrepMinutes?: number;
  startedAt?: string | null;
  completedAt?: string | null;
  assignedTo?: string;
  note?: string;
  createdAt: string;
  station?: KitchenStation | null;
}

type OrderStatus = "new" | "preparing" | "ready" | "served" | "cancelled";

const STATUS_COLUMNS: { key: OrderStatus; label: string; bg: string; border: string }[] = [
  { key: "new", label: "New Orders", bg: "bg-blue-50 dark:bg-blue-950/40", border: "border-blue-200 dark:border-blue-800" },
  { key: "preparing", label: "Preparing", bg: "bg-yellow-50 dark:bg-yellow-950/40", border: "border-yellow-200 dark:border-yellow-800" },
  { key: "ready", label: "Ready to Serve", bg: "bg-green-50 dark:bg-green-950/40", border: "border-green-200 dark:border-green-800" },
  { key: "served", label: "Served", bg: "bg-slate-50 dark:bg-slate-800/60", border: "border-slate-200 dark:border-slate-700" },
  { key: "cancelled", label: "Cancelled", bg: "bg-red-50 dark:bg-red-950/40", border: "border-red-200 dark:border-red-800" },
];

type PriorityBadgeVariant = "success" | "info" | "warning" | "danger";

const PRIORITY_CONFIG: Record<string, { label: string; bg: string; text: string; icon: string; badge: PriorityBadgeVariant }> = {
  low: { label: "Low", bg: "bg-green-100 dark:bg-green-950/50", text: "text-green-700 dark:text-green-400", icon: "â†“", badge: "success" },
  normal: { label: "Normal", bg: "bg-blue-100 dark:bg-blue-950/50", text: "text-blue-700 dark:text-blue-400", icon: "â€•", badge: "info" },
  high: { label: "High", bg: "bg-orange-100 dark:bg-orange-950/50", text: "text-orange-700 dark:text-orange-400", icon: "â†‘", badge: "warning" },
  urgent: { label: "Urgent", bg: "bg-red-100 dark:bg-red-950/50", text: "text-red-700 dark:text-red-400", icon: "!!", badge: "danger" },
};

const NEXT_STATUS: Record<string, string> = {
  new: "preparing",
  preparing: "ready",
  ready: "served",
};

const ACTION_LABELS: Record<string, string> = {
  new: "Accept & Start Prep",
  preparing: "Mark Ready",
  ready: "Serve",
};

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ${min % 60}m ago`;
}

function prepTimer(startedAt: string | null | undefined, estimatedMin: number | undefined): { display: string; color: string; progress: number } {
  if (!startedAt) return { display: "â€”", color: "text-slate-400 dark:text-slate-500", progress: 0 };
  const elapsed = (Date.now() - new Date(startedAt).getTime()) / 60000;
  const max = estimatedMin || 15;
  const remaining = Math.max(0, max - elapsed);
  const display = remaining > 0
    ? `${Math.floor(remaining)}m ${Math.floor((remaining % 1) * 60)}s`
    : `${Math.abs(Math.floor(remaining))}m overdue`;
  const color = remaining > max * 0.5 ? "text-green-600 dark:text-green-400" : remaining > max * 0.25 ? "text-orange-500 dark:text-orange-400" : "text-red-600 dark:text-red-400";
  const progress = Math.min(100, (elapsed / max) * 100);
  return { display, color, progress };
}

function TimerBar({ startedAt, estimatedPrepMinutes }: { startedAt?: string | null; estimatedPrepMinutes?: number }) {
  const timer = prepTimer(startedAt, estimatedPrepMinutes);
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${timer.progress > 75 ? "bg-red-500" : timer.progress > 50 ? "bg-orange-400" : "bg-green-400"}`}
          style={{ width: `${timer.progress}%` }} />
      </div>
      <span className={`text-xs font-medium whitespace-nowrap ${timer.color}`}>{timer.display}</span>
    </div>
  );
}

function KitchenPageInner() {
  const {toast} = useToast();
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [stations, setStations] = useState<KitchenStation[]>([]);
  const [loading, setLoading] = useState(true);
  const [stationFilter, setStationFilter] = useState<string | null>(null);
  const [assignNames, setAssignNames] = useState<Record<string, string>>({});
  const [showStationModal, setShowStationModal] = useState(false);
  const [newStationName, setNewStationName] = useState("");
  const [editingStation, setEditingStation] = useState<KitchenStation | null>(null);
  const [showStationDelete, setShowStationDelete] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const prevOrderCountRef = useRef(0);

  const fetchOrders = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    if (stationFilter) params.set("stationId", stationFilter);
    api.get<KitchenOrder[]>(`/kitchen?${params}`).then(setOrders).catch(() => {}).finally(() => setLoading(false));
  }, [stationFilter]);

  const fetchStations = useCallback(() => {
    api.get<KitchenStation[]>("/kitchen/stations/all").then(setStations).catch(() => {});
  }, []);

  useEffect(() => {
    fetchOrders();
    fetchStations();
    const interval = setInterval(fetchOrders, 10000);
    const tickInterval = setInterval(() => setTick((t) => t + 1), 1000);
    return () => { clearInterval(interval); clearInterval(tickInterval); };
  }, [fetchOrders, fetchStations]);

  // WebSocket listeners
  useSocketEvent("kitchen:new", useCallback((order: KitchenOrder) => {
    if (!stationFilter || order.stationId === stationFilter) {
      setOrders(prev => [order, ...prev]);
    }
    if (soundEnabled && order.status === "new") playChime();
  }, [stationFilter, soundEnabled]));

  useSocketEvent("kitchen:updated", useCallback((updated: KitchenOrder) => {
    setOrders(prev => prev.map(o => o.id === updated.id ? updated : o));
  }, []));

  useSocketEvent("station:created", fetchStations);
  useSocketEvent("station:updated", fetchStations);
  useSocketEvent("station:deleted", fetchStations);

  const advanceStatus = async (orderId: string, currentStatus: string) => {
    const next = NEXT_STATUS[currentStatus];
    if (!next) return;
    try {
      await api.put(`/kitchen/${orderId}/status`, { status: next });
      setOrders((prev) =>
        prev.map((o) => o.id === orderId ? { ...o, status: next, startedAt: next === "preparing" ? new Date().toISOString() : o.startedAt, completedAt: next === "ready" || next === "served" ? new Date().toISOString() : o.completedAt } : o)
      );
      toast("Order updated!", "success");
    } catch { toast("Failed to update order", "error"); }
  };

  const handleAssign = async (orderId: string) => {
    const name = assignNames[orderId];
    if (!name) return;
    try {
      await api.put(`/kitchen/${orderId}/assign`, { userId: name });
      setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, assignedTo: name } : o));
      setAssignNames({ ...assignNames, [orderId]: "" });
      toast("Chef assigned!", "success");
    } catch { toast("Failed to assign", "error"); }
  };

  const advanceItemStatus = async (orderId: string, itemIndex: number, currentStatus: string) => {
    const step = currentStatus === "new" ? "preparing" : currentStatus === "preparing" ? "ready" : "new";
    try {
      await api.put(`/kitchen/${orderId}/item-status`, { itemIndex, status: step });
      setOrders((prev) =>
        prev.map((o) => {
          if (o.id !== orderId) return o;
          const items = (() => { try { return typeof o.items === "string" ? JSON.parse(o.items) : o.items; } catch { return []; } })();
          if (Array.isArray(items)) items[itemIndex] = { ...items[itemIndex], status: step };
          return { ...o, items: JSON.stringify(items) };
        })
      );
    } catch { toast("Failed to update item", "error"); }
  };

  const sendBack = async (orderId: string) => {
    try {
      await api.put(`/kitchen/${orderId}/status`, { status: "new" });
      setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, status: "new" } : o));
    } catch { toast("Failed to send back", "error"); }
  };

  const cancelOrder = async (orderId: string) => {
    if (!confirm("Cancel this kitchen order?")) return;
    try {
      await api.put(`/kitchen/${orderId}/cancel`, {});
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      toast("Order cancelled", "success");
    } catch { toast("Failed to cancel", "error"); }
  };

  const updatePriority = async (orderId: string, priority: string) => {
    try {
      await api.put(`/kitchen/${orderId}/priority`, {priority});
      setOrders((prev) => prev.map((o) => o.id === orderId ? { ...o, priority } : o));
      toast(`Priority set to ${priority}`, "success");
    } catch { toast("Failed to update priority", "error"); }
  };

  const handleAddStation = async () => {
    if (!newStationName) return;
    try {
      await api.post("/kitchen/stations", { name: newStationName, color: "#6366f1" });
      setNewStationName("");
      setShowStationModal(false);
      fetchStations();
      toast("Station added!", "success");
    } catch { toast("Failed to add station", "error"); }
  };

  const handleUpdateStation = async () => {
    if (!editingStation || !newStationName) return;
    try {
      await api.put(`/kitchen/stations/${editingStation.id}`, { name: newStationName });
      setEditingStation(null);
      setNewStationName("");
      setShowStationModal(false);
      fetchStations();
      toast("Station updated!", "success");
    } catch { toast("Failed to update station", "error"); }
  };

  const handleDeleteStation = async (id: string) => {
    try {
      await api.delete(`/kitchen/stations/${id}`);
      setShowStationDelete(null);
      fetchStations();
      toast("Station deleted", "success");
    } catch { toast("Failed to delete station", "error"); }
  };

  if (loading) return <LoadingText label="Loading orders..." />;

  const filteredOrders = orders.filter(
    (o) => !stationFilter || o.stationId === stationFilter
  );

  return (
    <div className="h-[calc(100vh-140px)] overflow-hidden">
      <div className="page-header">
        <h2 className="page-title">Kitchen Display</h2>
        <div className="flex items-center gap-2">
          <span className="text-sm text-slate-500 dark:text-slate-400">
            {orders.filter((o) => o.status === "new").length} new Â· {orders.filter((o) => o.status === "preparing").length} prep
          </span>
          <button onClick={() => setSoundEnabled(!soundEnabled)}
            className={`px-3 py-2 rounded-xl text-sm font-medium transition ${soundEnabled ? "bg-sales-light text-sales dark:bg-sales/25 dark:text-sales" : "bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500"}`}
            title={soundEnabled ? "Mute alerts" : "Enable alerts"}>
            {soundEnabled ? <Volume2 className="w-4 h-4 inline" /> : <VolumeX className="w-4 h-4 inline" />}
          </button>
          <Button variant="secondary" onClick={() => { setEditingStation(null); setNewStationName(""); setShowStationModal(true); }}>
            Manage Stations
          </Button>
        </div>
      </div>

      {/* Station tabs with order counts */}
      <div className="flex flex-wrap gap-2 mb-4">
        <button onClick={() => setStationFilter(null)}
          className={`px-4 py-2 rounded-xl text-sm font-medium transition ${!stationFilter ? "bg-slate-800 text-white dark:bg-slate-700" : "bg-white border border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"}`}>
          All Stations
          {!stationFilter && <span className="ml-1.5 text-xs opacity-70">({orders.filter(o => o.status !== "served").length})</span>}
        </button>
        {stations.map((s) => {
          const active = orders.filter((o) => o.stationId === s.id && o.status !== "served").length;
          const newCount = orders.filter((o) => o.stationId === s.id && o.status === "new").length;
          return (
            <button key={s.id} onClick={() => setStationFilter(s.id)}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition flex items-center gap-2 ${stationFilter === s.id ? "bg-slate-800 text-white dark:bg-slate-700" : "bg-white border border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"}`}>
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: s.color }} />
              {s.name}
              {active > 0 && <span className={`text-xs ${stationFilter === s.id ? "text-white" : "text-slate-500 dark:text-slate-400"}`}>({active})</span>}
              {newCount > 0 && <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />}
            </button>
          );
        })}
      </div>

        {/* Kanban Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 h-full pb-8">
        {STATUS_COLUMNS.map((col) => {
          const columnOrders = filteredOrders.filter((o) => o.status === col.key);
          const displayOrders = col.key === "cancelled" ? columnOrders.slice(0, 5) : columnOrders;
          return (
            <div key={col.key} className={`rounded-3xl p-4 ${col.bg} ${col.border} border overflow-y-auto scrollbar-hide`}>
              <h3 className="font-bold text-slate-700 dark:text-slate-100 mb-4 flex items-center justify-between">
                {col.label}
                <span className="text-sm font-normal text-slate-500 dark:text-slate-400">{columnOrders.length}</span>
              </h3>

              <div className="space-y-3">
                {displayOrders.map((order) => {
                  const parsedItems = (() => {
                    try { return typeof order.items === "string" ? JSON.parse(order.items) : order.items; }
                    catch { return []; }
                  })();
                  const pc = PRIORITY_CONFIG[order.priority] || PRIORITY_CONFIG.normal;

                  return (
                    <div key={order.id} className={`bg-white dark:bg-slate-800 rounded-2xl p-4 card-shadow ${order.priority === "urgent" ? "ring-2 ring-red-300" : order.priority === "high" ? "ring-2 ring-orange-200" : ""}`}>
                      {/* Header */}
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-lg">{order.tableName || "Takeaway"}</span>
                          {order.station && (
                            <span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: order.station.color + "20", color: order.station.color }}>
                              {order.station.name}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={pc.badge} className={order.priority === "urgent" ? "animate-pulse" : ""}>
                            {pc.icon} {pc.label}
                          </Badge>
                          <span className="text-xs text-slate-400 dark:text-slate-500">{timeAgo(order.createdAt)}</span>
                        </div>
                      </div>

                      {/* Items */}
                      <div className="space-y-1 mb-3">
                        {Array.isArray(parsedItems) && parsedItems.map((item: any, i: number) => {
                          const itemStatus = item.status || "new";
                          const active = order.status === "preparing" || order.status === "new";
                          return (
                            <div key={i} className="flex items-center justify-between gap-2 text-sm">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {item.course && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 uppercase tracking-wide shrink-0">
                                    {item.course}
                                  </span>
                                )}
                                <span className="truncate"><span className="font-medium">{item.qty}x</span> {item.name}</span>
                              </div>
                              {item.modifiers && <span className="text-xs text-slate-400 dark:text-slate-500 ml-auto shrink-0">({item.modifiers})</span>}
                              {active && itemStatus !== "ready" && (
                                <button onClick={() => advanceItemStatus(order.id, i, itemStatus)}
                                  title={itemStatus === "new" ? "Start this item" : "Mark item ready"}
                                  className={`shrink-0 text-[10px] px-2 py-0.5 rounded-full transition ${itemStatus === "new" ? "bg-blue-100 text-blue-700 hover:bg-blue-200 dark:bg-blue-900/40 dark:text-blue-300" : "bg-yellow-100 text-yellow-700 hover:bg-yellow-200 dark:bg-yellow-900/40 dark:text-yellow-300"}`}>
                                  {itemStatus === "new" ? "Start" : "Ready"}
                                </button>
                              )}
                              {itemStatus === "ready" && (
                                <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300">Ready</span>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Note */}
                      {order.note && (
                        <p className="text-sm text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/30 rounded-lg px-3 py-1 mb-3"><NotebookPen className="w-4 h-4 inline-block" /> {order.note}</p>
                      )}

                      {/* Timer */}
                      {(order.status === "preparing" || order.status === "new") && (
                        <div className="mb-3">
                          <TimerBar startedAt={order.startedAt} estimatedPrepMinutes={order.estimatedPrepMinutes} />
                          {order.estimatedPrepMinutes && (
                            <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">Est. {order.estimatedPrepMinutes} min</p>
                          )}
                        </div>
                      )}

                      {/* Assigned chef */}
                      {order.assignedTo && (
                        <p className="text-xs text-slate-400 dark:text-slate-500 mb-3"><ChefHat className="w-4 h-4 inline-block" /> {order.assignedTo}</p>
                      )}

                      {/* Assign input for new orders */}
                      {order.status === "new" && !order.assignedTo && (
                        <div className="flex gap-2 mb-3">
                          <Input placeholder="Assign to..." value={assignNames[order.id] || ""}
                            onChange={(e) => setAssignNames({ ...assignNames, [order.id]: e.target.value })}
                            className="flex-1 px-3 py-2" />
                          <button onClick={() => handleAssign(order.id)} disabled={!assignNames[order.id]}
                            className="bg-slate-700 text-white px-3 py-2 rounded-xl text-sm disabled:opacity-50 dark:bg-slate-600">Assign</button>
                        </div>
                      )}

                      {/* Priority quick-set */}
                      {order.status !== "served" && (
                        <div className="flex gap-1 mb-3">
                          {Object.entries(PRIORITY_CONFIG).map(([key, cfg]) => (
                            <button key={key} onClick={() => updatePriority(order.id, key)}
                              className={`text-[10px] px-2 py-1 rounded-lg font-medium transition ${order.priority === key ? `${cfg.bg} ${cfg.text} ring-1 ring-inset ring-current` : "bg-slate-50 text-slate-400 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-500 dark:hover:bg-slate-700"}`}>
                              {cfg.icon}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Action buttons */}
                      {ACTION_LABELS[order.status] && (
                        <Button
                          onClick={() => advanceStatus(order.id, order.status)}
                          className="w-full"
                          variant={order.status === "new" ? "primary" : order.status === "preparing" ? "success" : "primary"}
                        >
                          {ACTION_LABELS[order.status]}
                        </Button>
                      )}

                      {order.status !== "new" && order.status !== "served" && order.status !== "cancelled" && (
                        <Button variant="ghost" onClick={() => sendBack(order.id)}
                          className="w-full mt-1 text-xs py-1 text-slate-500 hover:text-slate-700 hover:bg-transparent dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-transparent">
                          Send back
                        </Button>
                      )}
                      {(order.status === "new" || order.status === "preparing") && (
                        <Button variant="ghost" onClick={() => cancelOrder(order.id)}
                          className="w-full mt-0.5 text-xs py-1 text-red-500 hover:text-red-700 hover:bg-transparent dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-transparent">
                          Cancel order
                        </Button>
                      )}
                    </div>
                  );
                })}

                {columnOrders.length === 0 && (
                  <EmptyState className="py-8" title="No orders" />
                )}
                {col.key === "cancelled" && columnOrders.length > 5 && (
                  <p className="text-xs text-slate-400 dark:text-slate-500 text-center pt-2">+{columnOrders.length - 5} more</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Station Management Modal */}
      <Modal
        open={showStationModal}
        onClose={() => setShowStationModal(false)}
        title={editingStation ? "Edit Station" : "Add Station"}
        size="md"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setShowStationModal(false)}>Cancel</Button>
            <Button variant="primary" className="flex-1" onClick={editingStation ? handleUpdateStation : handleAddStation} disabled={!newStationName}>
              {editingStation ? "Update" : "Add"}
            </Button>
          </>
        }
      >
        <Input value={newStationName} onChange={(e) => setNewStationName(e.target.value)} placeholder="Station name" autoFocus className="mb-4" />

        <div className="space-y-2">
          {stations.map((s) => (
            <div key={s.id} className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/40 rounded-xl px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: s.color }} />
                <span className="text-sm font-medium dark:text-slate-200">{s.name}</span>
              </div>
              <div className="flex gap-2">
                <Button variant="ghost" size="xs" className="text-sales dark:text-sales hover:underline" onClick={() => { setEditingStation(s); setNewStationName(s.name); }}>Edit</Button>
                <Button variant="ghost" size="xs" className="text-red-600 dark:text-red-400 hover:underline" onClick={() => setShowStationDelete(s.id)}>Delete</Button>
              </div>
            </div>
          ))}
        </div>

        <ConfirmDialog
          open={!!showStationDelete}
          onClose={() => setShowStationDelete(null)}
          onConfirm={() => handleDeleteStation(showStationDelete!)}
          title="Delete Station"
          message={`Delete "${stations.find(s => s.id === showStationDelete)?.name}"? Orders will be unlinked.`}
          confirmLabel="Delete"
        />
      </Modal>
    </div>
  );
}

export default function KitchenPage() {
  return <FeatureGate route="/kitchen"><KitchenPageInner /></FeatureGate>;
}
