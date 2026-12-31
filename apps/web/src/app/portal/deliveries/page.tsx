"use client";

import { useEffect, useState } from "react";
import { portalApi, portalUpload } from "@/store/portal-auth";
import { assetUrl } from "@/lib/api";
import { Card, CardBody, Button, Badge, Input, Label, Textarea, EmptyState } from "@/components/ui";

interface Delivery {
  id: string;
  shipmentRef?: string | null;
  status: string;
  deliveryDate?: string | null;
  loadingDate?: string | null;
  actualArrivalDate?: string | null;
  arrivedAt?: string | null;
  collectedAt?: string | null;
  vesselName?: string | null;
  originPort?: string | null;
  destinationHarbour?: string | null;
  contactPerson?: string | null;
  contactNumber?: string | null;
  packageCount?: number | null;
  packageLabel?: string | null;
  loadingInstructions?: string | null;
  note?: string | null;
  deliveryNotes?: string | null;
  attachmentUrl?: string | null;
  shippedAt?: string | null;
  deliveredAt?: string | null;
  inspectionNotes?: string | null;
  createdAt: string;
  purchaseOrder?: { id?: string; poNumber: string; total: number; paymentStatus?: string; outlet?: { name: string } };
  items?: { id: string; purchaseOrderItemId?: string | null; productName?: string | null; product?: { id: string; name: string } | null; quantity: number }[];
}

const STATUS_MAP: Record<string, { label: string; variant: any }> = {
  draft: { label: "Draft", variant: "neutral" },
  loading_arranged: { label: "Loading arranged", variant: "info" },
  confirmed: { label: "Confirmed", variant: "info" },
  shipped: { label: "Shipped", variant: "warning" },
  arrived_harbour: { label: "Arrived at harbour", variant: "warning" },
  collected: { label: "Collected by buyer", variant: "success" },
  inspection_pending: { label: "Inspection pending", variant: "warning" },
  partially_received: { label: "Partially received", variant: "warning" },
  completed: { label: "Completed", variant: "success" },
  delivered: { label: "Delivered", variant: "success" },
  cancelled: { label: "Cancelled", variant: "neutral" },
};

interface POOption { id: string; poNumber: string }

const emptyForm = () => ({
  poId: "", deliveryDate: "", loadingDate: "", vesselName: "", originPort: "", destinationHarbour: "",
  contactPerson: "", contactNumber: "", packageCount: "", packageLabel: "", loadingInstructions: "",
  note: "", deliveryNotes: "", attachmentUrl: "",
  items: [] as { purchaseOrderItemId?: string; productId?: string; productName?: string; quantity: number }[],
});

export default function PortalDeliveriesPage() {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [pos, setPos] = useState<POOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [actingId, setActingId] = useState("");
  const [uploading, setUploading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [d, o] = await Promise.all([
        portalApi.get<Delivery[]>("/portal/deliveries"),
        portalApi.get<any[]>("/portal/orders?status=accepted"),
      ]);
      setDeliveries(d);
      setPos(o.map((x: any) => ({ id: x.id, poNumber: x.poNumber })));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load shipments");
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const selectPo = async (id: string) => {
    setForm((f) => ({ ...f, poId: id, items: [] }));
    if (!id) return;
    try {
      const order = await portalApi.get<any>(`/portal/orders/${id}`);
      setForm((f) => ({
        ...f,
        poId: id,
        items: (order.items || []).map((i: any) => ({
          purchaseOrderItemId: i.id,
          productId: i.productId || undefined,
          productName: i.product?.name || i.productName || "Item",
          quantity: Math.max(0, (i.quantity || 0) - (i.receivedQuantity || 0)),
        })),
      }));
    } catch { /* ignore */ }
  };

  const uploadNote = async (file: File, applyToNew = false, deliveryId?: string) => {
    setUploading(true);
    try {
      const res = await portalUpload<{ fileUrl: string }>("/portal/upload", file);
      if (applyToNew) setForm((f) => ({ ...f, attachmentUrl: res.fileUrl }));
      else if (deliveryId) {
        await portalApi.put(`/portal/deliveries/${deliveryId}`, { attachmentUrl: res.fileUrl });
        await load();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    }
    setUploading(false);
  };

  const createDelivery = async () => {
    if (!form.poId) { setError("Select a purchase order"); return; }
    setSaving(true);
    try {
      await portalApi.post("/portal/deliveries", {
        purchaseOrderId: form.poId,
        deliveryDate: form.deliveryDate || undefined,
        expectedArrivalDate: form.deliveryDate || undefined,
        loadingDate: form.loadingDate || undefined,
        vesselName: form.vesselName || undefined,
        originPort: form.originPort || undefined,
        destinationHarbour: form.destinationHarbour || undefined,
        contactPerson: form.contactPerson || undefined,
        contactNumber: form.contactNumber || undefined,
        packageCount: form.packageCount !== "" ? Number(form.packageCount) : undefined,
        packageLabel: form.packageLabel || undefined,
        loadingInstructions: form.loadingInstructions || undefined,
        note: form.note || undefined,
        deliveryNotes: form.deliveryNotes || undefined,
        attachmentUrl: form.attachmentUrl || undefined,
        items: form.items.filter((i) => Number(i.quantity) > 0),
      });
      setShowNew(false);
      setForm(emptyForm());
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to confirm shipment");
    }
    setSaving(false);
  };

  const doAction = async (id: string, action: "ship" | "delivered") => {
    setActingId(id);
    try {
      await portalApi.post(`/portal/deliveries/${id}/${action}`, {});
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
    setActingId("");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Shipments & Deliveries</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">Arrange vessel loading, update shipment status and upload delivery notes.</p>
        </div>
        <Button onClick={() => { setForm(emptyForm()); setShowNew(true); }}>New shipment</Button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>}

      {loading ? (
        <div className="text-slate-400 text-sm">Loading shipments…</div>
      ) : deliveries.length === 0 ? (
        <EmptyState title="No shipments" description="Confirm a shipment against one of your accepted orders." />
      ) : (
        <div className="grid gap-3">
          {deliveries.map((d) => {
            const st = STATUS_MAP[d.status] || { label: d.status, variant: "neutral" };
            return (
              <Card key={d.id} padding="md">
                <CardBody className="p-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                    <div className="min-w-32">
                      <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">{d.shipmentRef || d.id.slice(0, 8)}</div>
                      <div className="text-xs text-slate-400 mt-1">{d.purchaseOrder?.poNumber || "—"} · {d.purchaseOrder?.outlet?.name || ""}</div>
                    </div>
                    <div className="min-w-24"><Badge variant={st.variant}>{st.label}</Badge></div>
                    <div className="min-w-40 text-sm text-slate-600 dark:text-slate-300">
                      {d.vesselName ? `Vessel: ${d.vesselName}` : "Vessel TBD"}
                      {d.loadingDate ? ` · Loading ${new Date(d.loadingDate).toLocaleDateString()}` : ""}
                      {d.deliveryDate ? ` · ETA ${new Date(d.deliveryDate).toLocaleDateString()}` : ""}
                    </div>
                    <div className="min-w-32 text-xs text-slate-500">
                      {d.originPort || "—"} → {d.destinationHarbour || "—"}
                      {d.packageCount != null ? ` · ${d.packageCount} pkgs` : ""}
                      {d.arrivedAt ? ` · Arrived ${new Date(d.arrivedAt).toLocaleDateString()}` : ""}
                      {d.collectedAt ? ` · Collected ${new Date(d.collectedAt).toLocaleDateString()}` : ""}
                    </div>
                    <div className="ml-auto flex flex-wrap gap-2">
                      {["draft", "loading_arranged", "confirmed"].includes(d.status) && (
                        <Button size="sm" disabled={actingId === d.id} onClick={() => doAction(d.id, "ship")}>Mark shipped</Button>
                      )}
                      {["draft", "loading_arranged", "confirmed", "shipped"].includes(d.status) && (
                        <Button size="sm" variant="success" disabled={actingId === d.id} onClick={() => doAction(d.id, "delivered")}>Mark delivered</Button>
                      )}
                      <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer">
                        {uploading ? "Uploading..." : "Upload note"}
                        <input type="file" accept="image/*,application/pdf" className="hidden" disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadNote(f, false, d.id); }} />
                      </label>
                      {d.attachmentUrl && <a href={assetUrl(d.attachmentUrl)} target="_blank" rel="noreferrer" className="text-sm font-medium text-green-700 dark:text-green-500 hover:underline self-center">Delivery note</a>}
                    </div>
                  </div>
                  {(d.items || []).length > 0 && (
                    <p className="text-xs text-slate-500">Contents: {(d.items || []).map((i) => `${i.product?.name || i.productName} ×${i.quantity}`).join(", ")}</p>
                  )}
                  {(d.loadingInstructions || d.deliveryNotes || d.note) && (
                    <p className="text-xs text-slate-500">{[d.loadingInstructions && `Instructions: ${d.loadingInstructions}`, d.deliveryNotes && `Delivery notes: ${d.deliveryNotes}`, d.note && `Note: ${d.note}`].filter(Boolean).join(" · ")}</p>
                  )}
                  {d.inspectionNotes && <p className="text-xs text-slate-500">Buyer notes: {d.inspectionNotes}</p>}
                  {d.status === "collected" || d.status === "completed" ? (
                    <p className="text-xs text-emerald-600">Buyer collection confirmed — supplier delivery status does not automatically confirm collection.</p>
                  ) : null}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {showNew && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-2xl rounded-2xl max-h-[92vh] overflow-y-auto">
            <CardBody className="p-6 space-y-4">
              <div className="flex items-start justify-between">
                <div><h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">Create shipment</h3><p className="text-xs text-slate-500 mt-1">Multiple partial shipments can be created against one purchase order.</p></div>
                <button onClick={() => setShowNew(false)} className="text-slate-400 hover:text-slate-600 text-xl leading-none">×</button>
              </div>
              <div>
                <Label className="text-sm">Purchase order</Label>
                <select value={form.poId} onChange={(e) => selectPo(e.target.value)} className="w-full h-11 px-4 rounded-xl border border-slate-200 bg-white text-sm dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100">
                  <option value="">Select an accepted order…</option>
                  {pos.map((p) => <option key={p.id} value={p.id}>{p.poNumber}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                <div><Label className="text-sm">Vessel / boat name</Label><Input value={form.vesselName} onChange={(e) => setForm((f) => ({ ...f, vesselName: e.target.value }))} /></div>
                <div><Label className="text-sm">Loading date</Label><Input type="date" value={form.loadingDate} onChange={(e) => setForm((f) => ({ ...f, loadingDate: e.target.value }))} /></div>
                <div><Label className="text-sm">Expected arrival</Label><Input type="date" value={form.deliveryDate} onChange={(e) => setForm((f) => ({ ...f, deliveryDate: e.target.value }))} /></div>
                <div><Label className="text-sm">Origin port</Label><Input value={form.originPort} onChange={(e) => setForm((f) => ({ ...f, originPort: e.target.value }))} /></div>
                <div><Label className="text-sm">Destination harbour / island</Label><Input value={form.destinationHarbour} onChange={(e) => setForm((f) => ({ ...f, destinationHarbour: e.target.value }))} /></div>
                <div><Label className="text-sm">Package count</Label><Input type="number" value={form.packageCount} onChange={(e) => setForm((f) => ({ ...f, packageCount: e.target.value }))} /></div>
                <div><Label className="text-sm">Contact person</Label><Input value={form.contactPerson} onChange={(e) => setForm((f) => ({ ...f, contactPerson: e.target.value }))} /></div>
                <div><Label className="text-sm">Contact number</Label><Input value={form.contactNumber} onChange={(e) => setForm((f) => ({ ...f, contactNumber: e.target.value }))} /></div>
                <div><Label className="text-sm">Package label</Label><Input value={form.packageLabel} onChange={(e) => setForm((f) => ({ ...f, packageLabel: e.target.value }))} /></div>
              </div>
              <div><Label className="text-sm">Loading instructions</Label><Input value={form.loadingInstructions} onChange={(e) => setForm((f) => ({ ...f, loadingInstructions: e.target.value }))} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="text-sm">Note</Label><Input value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} /></div>
                <div><Label className="text-sm">Delivery notes</Label><Input value={form.deliveryNotes} onChange={(e) => setForm((f) => ({ ...f, deliveryNotes: e.target.value }))} /></div>
              </div>
              {form.items.length > 0 && (
                <div>
                  <Label className="text-sm">Shipment contents</Label>
                  <div className="space-y-1.5 mt-1">
                    {form.items.map((it, i) => (
                      <div key={i} className="flex items-center gap-3 text-sm bg-slate-50 dark:bg-slate-800/60 rounded-lg px-3 py-2">
                        <span className="flex-1 truncate">{it.productName}</span>
                        <Input type="number" step="0.0001" className="!w-24" value={it.quantity} onChange={(e) => setForm((f) => ({ ...f, items: f.items.map((x, ix) => ix === i ? { ...x, quantity: Number(e.target.value) } : x) }))} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <Label className="text-sm">Delivery note attachment</Label>
                <div className="flex items-center gap-2 mt-1">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer text-sm">
                    {uploading ? "Uploading..." : form.attachmentUrl ? "Replace note" : "Upload note"}
                    <input type="file" accept="image/*,application/pdf" className="hidden" disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadNote(f, true); }} />
                  </label>
                  {form.attachmentUrl && <span className="text-xs text-green-700">Attached</span>}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setShowNew(false)}>Cancel</Button>
                <Button disabled={saving} onClick={createDelivery}>{saving ? "Saving…" : "Create shipment"}</Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
