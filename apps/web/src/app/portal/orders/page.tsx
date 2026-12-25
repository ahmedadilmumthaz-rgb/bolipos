"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { portalApi } from "@/store/portal-auth";
import { Card, CardBody, Button, Badge, Input, Label, Textarea, EmptyState } from "@/components/ui";

interface OrderItem {
  id: string;
  quantity: number;
  receivedQuantity: number;
  unitCost: number;
  totalCost: number;
  product?: { name: string; sku?: string };
}

interface Order {
  id: string;
  poNumber: string;
  status: string;
  date: string;
  outlet: string;
  amount: number;
  notes?: string | null;
  acknowledgedAt?: string | null;
  acceptedAt?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
  items: OrderItem[];
}

const STATUS_MAP: Record<string, { label: string; variant: any }> = {
  draft: { label: "Draft", variant: "neutral" },
  pending_approval: { label: "Pending approval", variant: "pending" },
  approved: { label: "Approved", variant: "info" },
  sent: { label: "Sent", variant: "primary" },
  acknowledged: { label: "Acknowledged", variant: "info" },
  accepted: { label: "Accepted", variant: "success" },
  partially_confirmed: { label: "Partially confirmed", variant: "warning" },
  rejected: { label: "Rejected", variant: "danger" },
  partial: { label: "Partial", variant: "warning" },
  received: { label: "Received", variant: "success" },
  cancelled: { label: "Cancelled", variant: "neutral" },
};

export default function PortalOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("active");
  const [selected, setSelected] = useState<Order | null>(null);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [acting, setActing] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await portalApi.get<Order[]>("/portal/orders");
      setOrders(data);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load orders");
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const ACTIVE = ["sent", "acknowledged", "accepted", "partially_confirmed", "pending_approval", "approved"];
  const filtered =
    statusFilter === "all" ? orders : statusFilter === "active" ? orders.filter((o) => ACTIVE.includes(o.status)) : orders;

  const doAction = async (action: "acknowledge" | "accept" | "reject" | "request-changes") => {
    if (!selected) return;
    setActing(true);
    try {
      await portalApi.post(`/portal/orders/${selected.id}/${action}`, {
        ...(action === "reject" ? { reason } : {}),
        ...(action === "accept" || action === "request-changes" ? { note } : {}),
      });
      setSelected(null);
      setNote("");
      setReason("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
    setActing(false);
  };

  const canRespond = selected && ["sent", "acknowledged"].includes(selected.status);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Orders</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">Review and respond to purchase orders</p>
        </div>
        <button onClick={load} className="text-sm font-medium text-green-700 dark:text-green-500 hover:underline">
          Refresh
        </button>
      </div>

      {error && <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>}

      <div className="flex gap-2">
        {[
          { key: "active", label: "Active" },
          { key: "all", label: "All" },
          { key: "received", label: "Received" },
          { key: "cancelled", label: "Cancelled" },
        ].map((f) => (
          <button
            key={f.key}
            onClick={() => setStatusFilter(f.key)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition ${
              statusFilter === f.key
                ? "bg-green-600 text-white"
                : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-slate-400 text-sm">Loading orders…</div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No orders" description="No purchase orders match this view." />
      ) : (
        <div className="grid gap-3">
          {filtered.map((o) => {
            const st = STATUS_MAP[o.status] || { label: o.status, variant: "neutral" };
            return (
              <Card key={o.id} padding="md">
                <CardBody className="p-0 flex flex-wrap items-center gap-x-6 gap-y-2">
                  <div className="min-w-40">
                    <Link href={`/portal/orders/${o.id}`} className="font-mono font-semibold text-green-700 dark:text-green-500 hover:underline">
                      {o.poNumber}
                    </Link>
                    <div className="text-xs text-slate-400 mt-1">{new Date(o.date).toLocaleDateString()}</div>
                  </div>
                  <div className="min-w-32 text-sm text-slate-600 dark:text-slate-300">{o.outlet}</div>
                  <div className="min-w-24">
                    <Badge variant={st.variant}>{st.label}</Badge>
                  </div>
                  <div className="min-w-24 text-right font-semibold text-slate-800 dark:text-slate-100">
                    {o.amount.toLocaleString()}
                  </div>
                  <div className="ml-auto flex gap-2">
                    {canRespond && o.id === selected?.id ? null : (
                      <Button size="sm" variant="outline" onClick={() => { setSelected(o); setNote(""); setReason(""); }}>
                        Respond
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => window.location.assign(`/portal/orders/${o.id}`)}>
                      Detail
                    </Button>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-lg rounded-2xl">
            <CardBody className="p-6">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">{selected.poNumber}</h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    {selected.outlet} · {new Date(selected.date).toLocaleDateString()} · {selected.items.length} line(s) ·{" "}
                    {selected.amount.toLocaleString()}
                  </p>
                </div>
                <button onClick={() => setSelected(null)} className="text-slate-400 hover:text-slate-600 text-xl leading-none">×</button>
              </div>

              {canRespond && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-2">
                    <Button size="sm" variant="success" disabled={acting} onClick={() => doAction("acknowledge")}>
                      Acknowledge
                    </Button>
                    <Button size="sm" disabled={acting} onClick={() => doAction("accept")}>
                      Accept
                    </Button>
                    <Button size="sm" variant="danger" disabled={acting} onClick={() => doAction("reject")}>
                      Reject
                    </Button>
                  </div>
                  <div>
                    <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Note (for accept / request changes)</Label>
                    <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="e.g. Will deliver Friday morning" />
                  </div>
                  <div>
                    <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Reject reason (required to reject)</Label>
                    <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Item unavailable this week" />
                  </div>
                  <Button size="sm" variant="outline" disabled={acting} onClick={() => doAction("request-changes")}>
                    Request changes
                  </Button>
                </div>
              )}

              {!canRespond && (
                <div className="text-sm text-slate-500 dark:text-slate-400 space-y-2">
                  <p>This order is <b>{STATUS_MAP[selected.status]?.label || selected.status}</b> and can no longer be responded to.</p>
                  {selected.rejectionReason && <p>Rejection reason: <b>{selected.rejectionReason}</b></p>}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}