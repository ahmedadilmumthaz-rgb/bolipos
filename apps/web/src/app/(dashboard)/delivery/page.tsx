"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bike, Camera, CheckCircle2, MapPin, Package, Plus, RefreshCcw, Sparkles, Truck, User, XCircle } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { useToast } from "@/components/Toast";
import SignaturePad from "@/components/SignaturePad";
import { InsightCard, type Insight } from "@/app/(dashboard)/analytics/_components/AiInsightsTab";
import {
  Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, FilterChip, Input, Label, Modal, Skeleton, StatCard,
  Table, TableContainer, TableScroll, TBody, THead, Tr, Th, Td, statusVariant,
} from "@/components/ui";

interface Driver { id: string; name: string; phone?: string; vehicle?: string; active: boolean }
interface DriverPerf { id: string; name: string; phone?: string; vehicle?: string; active: boolean; assigned: number; delivered: number; failed: number; inTransit: number; successPct: number | null; avgMinutes: number | null }
interface DeliveryOrder {
  id: string; deliveryNumber: string; customerName: string; contactPerson?: string; phone: string; address: string;
  status: string; total: number; deliveryFee: number; createdAt: string;
  driver?: { id: string; name: string; vehicle?: string } | null;
}
interface Dashboard {
  generatedAt: string;
  summary: { pending: number; assigned: number; inTransit: number; deliveredToday: number; failed: number; total: number };
  drivers: DriverPerf[];
  insights: Insight[];
}

const STATUSES = ["", "pending", "assigned", "picked_up", "out_for_delivery", "delivered", "failed", "cancelled", "returned"];

export default function DeliveryPage() {
  const { toast } = useToast();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [busy, setBusy] = useState(false);

  const [showAddDriver, setShowAddDriver] = useState(false);
  const [driverForm, setDriverForm] = useState({ name: "", phone: "", vehicle: "", license: "" });

  const [assignTarget, setAssignTarget] = useState<DeliveryOrder | null>(null);
  const [assignDriverId, setAssignDriverId] = useState("");

  const [proofTarget, setProofTarget] = useState<DeliveryOrder | null>(null);
  const [receiverName, setReceiverName] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ saleId: "", address: "", contactPerson: "", phone: "", note: "" });
  const [sales, setSales] = useState<{ id: string; total: number; createdAt: string; customer?: { name: string; phone?: string } | null }[]>([]);
  const [salesLoading, setSalesLoading] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    const q = statusFilter ? `/delivery/orders?status=${statusFilter}` : "/delivery/orders";
    Promise.all([
      api.get<Dashboard>("/delivery/dashboard"),
      api.get<DeliveryOrder[]>(q),
      api.get<Driver[]>("/delivery/drivers"),
    ])
      .then(([d, o, dr]) => { setDashboard(d); setOrders(o); setDrivers(dr); })
      .catch(() => toast("Failed to load delivery data", "error"))
      .finally(() => setLoading(false));
  }, [statusFilter]);

  useEffect(() => { load(); }, [load]);

  const activeDrivers = useMemo(() => drivers.filter((d) => d.active), [drivers]);

  const doStatus = async (id: string, status: string) => {
    setBusy(true);
    try {
      await api.put(`/delivery/orders/${id}/status`, { status });
      toast(`Delivery ${status.replace(/_/g, " ")}`, "success");
      load();
    } catch (e) {
      toast((e as { message?: string })?.message || "Failed to update", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleAssign = async () => {
    if (!assignTarget || !assignDriverId) return;
    setBusy(true);
    try {
      await api.put(`/delivery/orders/${assignTarget.id}/assign`, { driverId: assignDriverId });
      setAssignTarget(null); setAssignDriverId("");
      toast("Driver assigned", "success");
      load();
    } catch (e) {
      toast((e as { message?: string })?.message || "Failed to assign", "error");
    } finally {
      setBusy(false);
    }
  };

  const handleProof = async () => {
    if (!proofTarget) return;
    setBusy(true);
    try {
      await api.put(`/delivery/orders/${proofTarget.id}/proof`, {
        receiverName,
        signature: signature || undefined,
        photo: photo || undefined,
        gpsLat: gps?.lat,
        gpsLng: gps?.lng,
      });
      setProofTarget(null); setReceiverName(""); setSignature(null); setPhoto(null); setGps(null);
      toast("Delivery confirmed", "success");
      load();
    } catch (e) {
      toast((e as { message?: string })?.message || "Failed to confirm", "error");
    } finally {
      setBusy(false);
    }
  };

  const captureGps = () => {
    if (!("geolocation" in navigator)) { toast("Geolocation not supported", "error"); return; }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setGpsLoading(false); },
      () => { toast("Could not get location", "error"); setGpsLoading(false); },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  const onPhotoChange = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 900;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setPhoto(canvas.toDataURL("image/jpeg", 0.75));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleAddDriver = async () => {
    if (!driverForm.name.trim()) { toast("Driver name is required", "error"); return; }
    setBusy(true);
    try {
      await api.post("/delivery/drivers", driverForm);
      setShowAddDriver(false);
      setDriverForm({ name: "", phone: "", vehicle: "", license: "" });
      toast("Driver added", "success");
      load();
    } catch (e) {
      toast((e as { message?: string })?.message || "Failed to add driver", "error");
    } finally {
      setBusy(false);
    }
  };

  const openCreate = () => {
    setShowCreate(true);
    setCreateForm({ saleId: "", address: "", contactPerson: "", phone: "", note: "" });
    setSalesLoading(true);
    api.get<{ id: string; total: number; createdAt: string; customer?: { name: string; phone?: string } | null }[]>("/sales?status=completed")
      .then((s) => setSales(s))
      .catch(() => toast("Failed to load sales", "error"))
      .finally(() => setSalesLoading(false));
  };

  const handleCreate = async () => {
    if (!createForm.saleId) { toast("Select a sale", "error"); return; }
    if (!createForm.address.trim()) { toast("Delivery address is required", "error"); return; }
    setBusy(true);
    try {
      await api.post("/delivery/orders", {
        saleId: createForm.saleId,
        address: createForm.address,
        contactPerson: createForm.contactPerson || undefined,
        phone: createForm.phone || undefined,
        note: createForm.note || undefined,
      });
      setShowCreate(false);
      toast("Delivery order created!", "success");
      load();
    } catch (e) {
      toast((e as { message?: string })?.message || "Failed to create delivery order", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Delivery Management</h2>
          <p className="page-subtitle">Assign drivers, track deliveries, and capture proof of delivery.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
          <Button onClick={openCreate}><Plus className="w-4 h-4 mr-1" /> New Delivery Order</Button>
          <Button variant="secondary" onClick={() => setShowAddDriver(true)}><Plus className="w-4 h-4 mr-1" /> Driver</Button>
        </div>
      </div>

      {!dashboard ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
            <StatCard label="Pending" value={dashboard.summary.pending} icon={<Package className="w-4 h-4" />} />
            <StatCard label="Assigned" value={dashboard.summary.assigned} icon={<User className="w-4 h-4" />} />
            <StatCard label="In transit" value={dashboard.summary.inTransit} icon={<Truck className="w-4 h-4" />} />
            <StatCard label="Delivered today" value={dashboard.summary.deliveredToday} icon={<CheckCircle2 className="w-4 h-4" />} variant="success" />
            <StatCard label="Failed" value={dashboard.summary.failed} icon={<XCircle className="w-4 h-4" />} variant={dashboard.summary.failed > 0 ? "danger" : "default"} />
          </div>

          {dashboard.insights.length > 0 && (
            <Card className="mb-6">
              <CardHeader><CardTitle><Sparkles className="w-4 h-4 inline mr-1 text-sales" /> AI Delivery Advisor</CardTitle></CardHeader>
              <CardBody>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {dashboard.insights.map((insight) => <InsightCard key={insight.id} insight={insight} />)}
                </div>
              </CardBody>
            </Card>
          )}

          {/* Drivers */}
          <Card className="mb-6">
            <CardHeader><CardTitle><User className="w-4 h-4 inline mr-1 text-sales" /> Driver performance</CardTitle></CardHeader>
            <CardBody>
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead>
                      <Tr><Th className="p-4">Driver</Th><Th className="p-4">Vehicle</Th><Th className="p-4">Assigned</Th><Th className="p-4">Delivered</Th><Th className="p-4">Failed</Th><Th className="p-4">Success</Th><Th className="p-4">Avg time</Th></Tr>
                    </THead>
                    <TBody>
                      {dashboard.drivers.map((d) => (
                        <Tr key={d.id}>
                          <Td className="p-4">
                            <p className="font-medium">{d.name}</p>
                            <p className="text-xs text-slate-400">{d.phone || "—"}</p>
                          </Td>
                          <Td className="p-4">{d.vehicle || "—"}</Td>
                          <Td className="p-4">{d.assigned}</Td>
                          <Td className="p-4">{d.delivered}</Td>
                          <Td className={`p-4 ${d.failed > 0 ? "text-red-600 font-semibold" : ""}`}>{d.failed}</Td>
                          <Td className="p-4">
                            {d.successPct != null ? (
                              <span className={`font-semibold ${d.successPct >= 80 ? "text-emerald-600" : "text-red-600"}`}>{d.successPct}%</span>
                            ) : "—"}
                          </Td>
                          <Td className="p-4">{d.avgMinutes != null ? `${d.avgMinutes}m` : "—"}</Td>
                        </Tr>
                      ))}
                      {dashboard.drivers.length === 0 && (
                        <Tr><Td colSpan={7}><EmptyState icon={<User className="w-8 h-8" />} title="No drivers yet" /></Td></Tr>
                      )}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            </CardBody>
          </Card>

          {/* Orders */}
          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>Delivery orders</CardTitle>
              <div className="flex gap-2 flex-wrap">
                {STATUSES.map((s) => (
                  <FilterChip key={s} active={statusFilter === s} onClick={() => setStatusFilter(s)}>
                    {s ? s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : "All"}
                  </FilterChip>
                ))}
              </div>
            </CardHeader>
            <CardBody>
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead>
                      <Tr><Th className="p-4">DO #</Th><Th className="p-4">Customer</Th><Th className="p-4">Address</Th><Th className="p-4">Driver</Th><Th className="p-4">Status</Th><Th className="p-4">Total</Th><Th className="p-4">Actions</Th></Tr>
                    </THead>
                    <TBody>
                      {orders.map((o) => (
                        <Tr key={o.id}>
                          <Td className="p-4 font-medium">{o.deliveryNumber || "—"}</Td>
                          <Td className="p-4">
                            <p className="font-medium">{o.customerName}</p>
                            <p className="text-xs text-slate-400">{o.phone}</p>
                          </Td>
                          <Td className="p-4 max-w-[220px] truncate">{o.address}</Td>
                          <Td className="p-4">{o.driver?.name || <span className="text-slate-400">—</span>}</Td>
                          <Td className="p-4"><Badge variant={statusVariant(o.status)}>{o.status.replace(/_/g, " ")}</Badge></Td>
                          <Td className="p-4">{formatCurrency(o.total)}</Td>
                          <Td className="p-4 whitespace-nowrap space-x-1.5">
                            {(o.status === "pending" || o.status === "failed") && (
                              <Button variant="ghost" size="xs" className="text-sales" onClick={() => { setAssignTarget(o); setAssignDriverId(""); }}>Assign</Button>
                            )}
                            {o.status === "assigned" && (
                              <Button variant="ghost" size="xs" className="text-sales" onClick={() => doStatus(o.id, "picked_up")}>Pick up</Button>
                            )}
                            {o.status === "picked_up" && (
                              <Button variant="ghost" size="xs" className="text-sales" onClick={() => doStatus(o.id, "out_for_delivery")}>Out for delivery</Button>
                            )}
                            {o.status === "out_for_delivery" && (
                              <>
                                <Button variant="ghost" size="xs" className="text-green-600" onClick={() => { setProofTarget(o); setReceiverName(""); }}>Deliver</Button>
                                <Button variant="ghost" size="xs" className="text-red-600" onClick={() => doStatus(o.id, "failed")}>Failed</Button>
                              </>
                            )}
                            {o.status === "delivered" && (
                              <Button variant="ghost" size="xs" className="text-amber-600" onClick={() => doStatus(o.id, "returned")}>Return</Button>
                            )}
                            {(o.status === "pending" || o.status === "assigned" || o.status === "failed") && (
                              <Button variant="ghost" size="xs" className="text-red-600" onClick={() => doStatus(o.id, "cancelled")}>Cancel</Button>
                            )}
                          </Td>
                        </Tr>
                      ))}
                      {orders.length === 0 && (
                        <Tr><Td colSpan={7}><EmptyState icon={<Bike className="w-8 h-8" />} title="No delivery orders" description={statusFilter ? "No orders match this status." : "Delivery orders will appear here."} /></Td></Tr>
                      )}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            </CardBody>
          </Card>
        </>
      )}

      {/* Add driver modal */}
      <Modal open={showAddDriver} onClose={() => setShowAddDriver(false)} title="Add Driver" size="md"
        footer={<>
          <Button variant="secondary" className="flex-1" onClick={() => setShowAddDriver(false)}>Cancel</Button>
          <Button variant="success" className="flex-1" onClick={handleAddDriver} disabled={busy}>{busy ? "Saving..." : "Add Driver"}</Button>
        </>}>
        <div className="space-y-3">
          <div><Label>Name</Label><Input value={driverForm.name} onChange={(e) => setDriverForm({ ...driverForm, name: e.target.value })} placeholder="Driver name" /></div>
          <div><Label>Phone</Label><Input value={driverForm.phone} onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })} placeholder="Phone" /></div>
          <div><Label>Vehicle</Label><Input value={driverForm.vehicle} onChange={(e) => setDriverForm({ ...driverForm, vehicle: e.target.value })} placeholder="e.g. Honda Activa" /></div>
          <div><Label>License</Label><Input value={driverForm.license} onChange={(e) => setDriverForm({ ...driverForm, license: e.target.value })} placeholder="License no." /></div>
        </div>
      </Modal>

      {/* Assign driver modal */}
      <Modal open={!!assignTarget} onClose={() => setAssignTarget(null)} title="Assign Driver" size="md"
        footer={<>
          <Button variant="secondary" className="flex-1" onClick={() => setAssignTarget(null)}>Cancel</Button>
          <Button variant="success" className="flex-1" onClick={handleAssign} disabled={busy || !assignDriverId}>Assign</Button>
        </>}>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">{assignTarget?.customerName} · {assignTarget?.address}</p>
        <Label>Driver</Label>
        <select className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" value={assignDriverId} onChange={(e) => setAssignDriverId(e.target.value)}>
          <option value="">Select driver…</option>
          {activeDrivers.map((d) => <option key={d.id} value={d.id}>{d.name}{d.vehicle ? ` (${d.vehicle})` : ""}</option>)}
        </select>
      </Modal>

      {/* Proof of delivery modal */}
      <Modal open={!!proofTarget} onClose={() => setProofTarget(null)} title="Confirm Delivery" size="lg"
        footer={<>
          <Button variant="secondary" className="flex-1" onClick={() => setProofTarget(null)}>Cancel</Button>
          <Button variant="success" className="flex-1" onClick={handleProof} disabled={busy || !receiverName.trim()}>Confirm Delivery</Button>
        </>}>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">{proofTarget?.customerName} · {proofTarget?.address}</p>

        <div className="space-y-4">
          <div><Label>Receiver name *</Label><Input value={receiverName} onChange={(e) => setReceiverName(e.target.value)} placeholder="Who received the delivery?" /></div>

          <div>
            <Label>Signature</Label>
            <SignaturePad onChange={setSignature} />
          </div>

          <div>
            <Label>Photo</Label>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 bg-slate-100 dark:bg-slate-700 px-4 py-2 rounded-xl text-sm font-medium cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-600 transition">
                <Camera className="w-4 h-4" /> {photo ? "Change photo" : "Take / upload photo"}
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => onPhotoChange(e.target.files?.[0])} />
              </label>
              {photo && <button type="button" onClick={() => setPhoto(null)} className="text-xs text-red-500 hover:text-red-700">Remove</button>}
            </div>
            {photo && <img src={photo} alt="proof" className="mt-2 max-h-40 rounded-xl border border-slate-200 dark:border-slate-700" />}
          </div>

          <div>
            <Label>Location</Label>
            <div className="flex items-center gap-3">
              <Button type="button" variant="secondary" size="sm" onClick={captureGps} disabled={gpsLoading}>
                <MapPin className="w-4 h-4 mr-1" /> {gpsLoading ? "Locating…" : "Capture GPS"}
              </Button>
              {gps && <span className="text-xs font-mono text-slate-500">{gps.lat.toFixed(5)}, {gps.lng.toFixed(5)}</span>}
            </div>
          </div>
        </div>
      </Modal>

      {/* New Delivery Order modal (from sale) */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="New Delivery Order" size="lg"
        footer={<>
          <Button variant="secondary" className="flex-1" onClick={() => setShowCreate(false)}>Cancel</Button>
          <Button variant="success" className="flex-1" onClick={handleCreate} disabled={busy}>Create Delivery Order</Button>
        </>}>
        <div className="space-y-4">
          <div>
            <Label>Sale</Label>
            {salesLoading ? (
              <p className="text-sm text-slate-400">Loading sales…</p>
            ) : (
              <select
                value={createForm.saleId}
                onChange={(e) => {
                  const sale = sales.find((s) => s.id === e.target.value);
                  setCreateForm((f) => ({ ...f, saleId: e.target.value, contactPerson: sale?.customer?.name || f.contactPerson, phone: sale?.customer?.phone || f.phone }));
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
              >
                <option value="">Select a completed sale…</option>
                {sales.map((s) => (
                  <option key={s.id} value={s.id}>
                    {new Date(s.createdAt).toLocaleString()} · {s.customer?.name || "Walk-in"} · {formatCurrency(s.total)}
                  </option>
                ))}
              </select>
            )}
            {sales.length === 0 && !salesLoading && <p className="text-xs text-slate-400 mt-1">No completed sales found.</p>}
          </div>
          <div><Label>Delivery address *</Label><Input value={createForm.address} onChange={(e) => setCreateForm((f) => ({ ...f, address: e.target.value }))} placeholder="Street, Island" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>Contact person</Label><Input value={createForm.contactPerson} onChange={(e) => setCreateForm((f) => ({ ...f, contactPerson: e.target.value }))} /></div>
            <div><Label>Phone</Label><Input value={createForm.phone} onChange={(e) => setCreateForm((f) => ({ ...f, phone: e.target.value }))} /></div>
          </div>
          <div><Label>Note</Label><Input value={createForm.note} onChange={(e) => setCreateForm((f) => ({ ...f, note: e.target.value }))} /></div>
        </div>
      </Modal>
    </div>
  );
}
