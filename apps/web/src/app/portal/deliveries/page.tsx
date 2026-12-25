"use client";

import { useEffect, useState } from "react";
import { portalApi } from "@/store/portal-auth";
import { Card, CardBody, Button, Badge, Input, Label, Textarea, EmptyState } from "@/components/ui";

interface Delivery {
  id: string;
  status: string;
  deliveryDate?: string | null;
  note?: string | null;
  attachmentUrl?: string | null;
  shippedAt?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  purchaseOrder?: { poNumber: string; total: number; outlet?: { name: string } };
}

const STATUS_MAP: Record<string, { label: string; variant: any }> = {
  confirmed: { label: "Confirmed", variant: "info" },
  shipped: { label: "Shipped", variant: "warning" },
  delivered: { label: "Delivered", variant: "success" },
  cancelled: { label: "Cancelled", variant: "neutral" },
};

interface POOption {
  id: string;
  poNumber: string;
}

export default function PortalDeliveriesPage() {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [pos, setPos] = useState<POOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [poId, setPoId] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [actingId, setActingId] = useState("");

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
      setError(err instanceof Error ? err.message : "Failed to load deliveries");
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const createDelivery = async () => {
    if (!poId) {
      setError("Select a purchase order");
      return;
    }
    setSaving(true);
    try {
      await portalApi.post("/portal/deliveries", { purchaseOrderId: poId, deliveryDate: deliveryDate || undefined, note: note || undefined });
      setShowNew(false);
      setPoId("");
      setDeliveryDate("");
      setNote("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to confirm delivery");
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
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Deliveries</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">Confirm shipments and keep the buyer updated</p>
        </div>
        <Button onClick={() => setShowNew(true)}>New delivery</Button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>}

      {loading ? (
        <div className="text-slate-400 text-sm">Loading deliveries…</div>
      ) : deliveries.length === 0 ? (
        <EmptyState title="No deliveries" description="Confirm a delivery against one of your accepted orders." />
      ) : (
        <div className="grid gap-3">
          {deliveries.map((d) => {
            const st = STATUS_MAP[d.status] || { label: d.status, variant: "neutral" };
            return (
              <Card key={d.id} padding="md">
                <CardBody className="p-0 flex flex-wrap items-center gap-x-6 gap-y-2">
                  <div className="min-w-32">
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {d.purchaseOrder?.poNumber || "—"}
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      {d.deliveryDate ? `ETA ${new Date(d.deliveryDate).toLocaleDateString()}` : "No ETA set"}
                    </div>
                  </div>
                  <div className="min-w-24">
                    <Badge variant={st.variant}>{st.label}</Badge>
                  </div>
                  <div className="min-w-32 text-sm text-slate-600 dark:text-slate-300">
                    {d.purchaseOrder?.total ? `Value ${d.purchaseOrder.total.toLocaleString()}` : ""}
                  </div>
                  {d.attachmentUrl && (
                    <a href={d.attachmentUrl} target="_blank" rel="noreferrer" className="text-sm font-medium text-green-700 dark:text-green-500 hover:underline">
                      Delivery note
                    </a>
                  )}
                  <div className="ml-auto flex gap-2">
                    {d.status === "confirmed" && (
                      <Button size="sm" disabled={actingId === d.id} onClick={() => doAction(d.id, "ship")}>
                        Mark shipped
                      </Button>
                    )}
                    {(d.status === "confirmed" || d.status === "shipped") && (
                      <Button size="sm" variant="success" disabled={actingId === d.id} onClick={() => doAction(d.id, "delivered")}>
                        Mark delivered
                      </Button>
                    )}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {showNew && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-md rounded-2xl">
            <CardBody className="p-6 space-y-4">
              <div className="flex items-start justify-between">
                <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">Confirm a delivery</h3>
                <button onClick={() => setShowNew(false)} className="text-slate-400 hover:text-slate-600 text-xl leading-none">×</button>
              </div>
              <div>
                <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Purchase order</Label>
                <select
                  value={poId}
                  onChange={(e) => setPoId(e.target.value)}
                  className="w-full h-11 px-4 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100"
                >
                  <option value="">Select an accepted order…</option>
                  {pos.map((p) => (
                    <option key={p.id} value={p.id}>{p.poNumber}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Expected delivery date</Label>
                <Input type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} />
              </div>
              <div>
                <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Note</Label>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="e.g. Morning delivery, call on arrival" />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setShowNew(false)}>Cancel</Button>
                <Button disabled={saving} onClick={createDelivery}>{saving ? "Saving…" : "Confirm delivery"}</Button>
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}