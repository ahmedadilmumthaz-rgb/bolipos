"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { portalApi, portalBlobUrl } from "@/store/portal-auth";
import { Card, CardBody, Button, Badge, Input, Label, Textarea } from "@/components/ui";

interface OrderDetail {
  id: string;
  poNumber: string;
  status: string;
  paymentStatus?: string;
  paidAmount?: number;
  total: number;
  subtotal: number;
  tax: number;
  notes?: string | null;
  createdAt: string;
  rejectionReason?: string | null;
  deliveryAddress?: string | null;
  boatName?: string | null;
  island?: string | null;
  islandCode?: string | null;
  contactNumber?: string | null;
  packageLabel?: string | null;
  packageInstructions?: string | null;
  items: { id: string; quantity: number; receivedQuantity: number; unitCost: number; totalCost: number; productId?: string | null; productName?: string | null; product?: { name: string; sku?: string } | null; unitName?: string | null; purchaseUnit?: string | null; conversionFactor?: number }[];
  outlet?: { id: string; name: string } | null;
  messages?: any[];
  deliveries?: any[];
  invoices?: any[];
  payments?: any[];
  goodsReceipts?: any[];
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

export default function PortalOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [acting, setActing] = useState(false);

  const load = async () => {
    try {
      const data = await portalApi.get<OrderDetail>(`/portal/orders/${params.id}`);
      setOrder(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load order");
    }
  };

  useEffect(() => {
    load();
  }, [params.id]);

  const doAction = async (action: "acknowledge" | "accept" | "reject" | "request-changes") => {
    if (!order) return;
    setActing(true);
    try {
      await portalApi.post(`/portal/orders/${order.id}/${action}`, {
        ...(action === "reject" ? { reason } : {}),
        ...(action === "accept" || action === "request-changes" ? { note } : {}),
      });
      setNote("");
      setReason("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
    setActing(false);
  };

  if (error) return <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>;
  if (!order) return <div className="text-slate-400 text-sm">Loading order…</div>;

  const st = STATUS_MAP[order.status] || { label: order.status, variant: "neutral" };
  const canRespond = ["sent", "acknowledged"].includes(order.status);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{order.poNumber}</h1>
            <Badge variant={st.variant}>{st.label}</Badge>
          </div>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            {order.outlet?.name || "—"} · {new Date(order.createdAt).toLocaleDateString()}
          </p>
        </div>
        <a href="/portal/orders" className="text-sm font-medium text-green-700 dark:text-green-500 hover:underline">
          ← Back
        </a>
      </div>

      <Card>
        <CardBody className="p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-400 border-b border-slate-200 dark:border-slate-700">
                <th className="px-5 py-3">Item</th>
                <th className="px-5 py-3 text-right">Qty</th>
                <th className="px-5 py-3 text-right">Received</th>
                <th className="px-5 py-3 text-right">Unit cost</th>
                <th className="px-5 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((i) => (
                <tr key={i.id} className="border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <td className="px-5 py-3 text-slate-800 dark:text-slate-100">{i.product?.name || i.productName || "—"}</td>
                  <td className="px-5 py-3 text-right text-slate-600 dark:text-slate-300">{i.quantity}{i.purchaseUnit ? ` ${i.purchaseUnit}` : ""}</td>
                  <td className="px-5 py-3 text-right text-slate-600 dark:text-slate-300">{i.receivedQuantity}</td>
                  <td className="px-5 py-3 text-right text-slate-600 dark:text-slate-300">{i.unitCost.toLocaleString()}</td>
                  <td className="px-5 py-3 text-right font-medium text-slate-800 dark:text-slate-100">{i.totalCost.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4} className="px-5 py-3 text-right text-sm text-slate-500 dark:text-slate-400">Subtotal</td>
                <td className="px-5 py-3 text-right font-medium text-slate-800 dark:text-slate-100">{order.subtotal.toLocaleString()}</td>
              </tr>
              {order.tax > 0 && (
                <tr>
                  <td colSpan={4} className="px-5 py-3 text-right text-sm text-slate-500 dark:text-slate-400">Tax</td>
                  <td className="px-5 py-3 text-right font-medium text-slate-800 dark:text-slate-100">{order.tax.toLocaleString()}</td>
                </tr>
              )}
              <tr className="bg-slate-50 dark:bg-slate-900/40">
                <td colSpan={4} className="px-5 py-3 text-right text-sm font-semibold text-slate-800 dark:text-slate-100">Total</td>
                <td className="px-5 py-3 text-right font-bold text-slate-800 dark:text-slate-100">{order.total.toLocaleString()}</td>
              </tr>
            </tfoot>
          </table>
        </CardBody>
      </Card>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Badge variant={order.paymentStatus === "paid" ? "success" : order.paymentStatus === "partial" ? "warning" : order.paymentStatus === "overpaid" ? "danger" : "neutral"}>
          Payment: {order.paymentStatus || "unpaid"}
        </Badge>
        {order.paidAmount ? <span className="text-slate-500">{order.paidAmount.toLocaleString()} paid of {order.total.toLocaleString()}</span> : null}
      </div>
      {(order.deliveryAddress || order.boatName || order.island || order.packageLabel) && (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          <b>Delivery:</b> {[order.deliveryAddress, order.boatName, order.island, order.islandCode, order.contactNumber, order.packageLabel].filter(Boolean).join(" · ")}
        </p>
      )}
      {order.notes && (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          <b>Buyer note:</b> {order.notes}
        </p>
      )}
      {order.rejectionReason && (
        <p className="text-sm text-red-600">
          <b>Rejection reason:</b> {order.rejectionReason}
        </p>
      )}

      {canRespond && (
        <Card>
          <CardBody className="p-6 space-y-4">
            <h3 className="font-semibold text-slate-800 dark:text-slate-100">Respond to this order</h3>
            <div className="grid grid-cols-4 gap-2 max-w-md">
              <Button size="sm" variant="success" disabled={acting} onClick={() => doAction("acknowledge")}>Acknowledge</Button>
              <Button size="sm" disabled={acting} onClick={() => doAction("accept")}>Accept</Button>
              <Button size="sm" variant="danger" disabled={acting} onClick={() => doAction("reject")}>Reject</Button>
              <Button size="sm" variant="outline" disabled={acting} onClick={() => doAction("request-changes")}>Request changes</Button>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Note (accept / request changes)</Label>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="e.g. Will deliver Friday morning" />
              </div>
              <div>
                <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Reject reason</Label>
                <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Item unavailable this week" />
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid sm:grid-cols-2 gap-4">
        {order.payments && order.payments.length > 0 && (
          <Card>
            <CardBody className="p-5">
              <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">Payments &amp; slips</h3>
              {order.payments.map((p: any) => (
                <div key={p.id} className="text-sm text-slate-600 dark:text-slate-300 py-2 border-b border-slate-100 dark:border-slate-800 last:border-0 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {p.paymentNumber || "Payment"} · {p.amount.toLocaleString()} {p.currency || "MVR"} · {p.method}
                    {p.reference ? ` · ${p.reference}` : ""} · {p.paymentDate ? new Date(p.paymentDate).toLocaleDateString() : ""}
                    {p.notes ? ` · ${p.notes}` : ""}
                  </span>
                  {p.slipUrl && (
                    <Button size="sm" variant="secondary" onClick={async () => {
                      try { const url = await portalBlobUrl(`/portal/payments/${p.id}/slip`); window.open(url, "_blank", "noopener,noreferrer"); }
                      catch { setError("Unable to open payment slip"); }
                    }}>View slip</Button>
                  )}
                </div>
              ))}
            </CardBody>
          </Card>
        )}
        {order.deliveries && order.deliveries.length > 0 && (
          <Card>
            <CardBody className="p-5">
              <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">Shipments &amp; vessel arrangements</h3>
              {order.deliveries.map((d: any) => (
                <div key={d.id} className="text-sm text-slate-600 dark:text-slate-300 py-2 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <p><b>{d.shipmentRef || "Shipment"}</b> · {String(d.status || "").replace(/_/g, " ")}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Vessel: {d.vesselName || "—"}
                    {d.loadingDate ? ` · Loading ${new Date(d.loadingDate).toLocaleDateString()}` : ""}
                    {d.deliveryDate ? ` · ETA ${new Date(d.deliveryDate).toLocaleDateString()}` : ""}
                    {d.arrivedAt ? ` · Arrived ${new Date(d.arrivedAt).toLocaleDateString()}` : ""}
                    {d.collectedAt ? ` · Collected ${new Date(d.collectedAt).toLocaleDateString()}` : ""}
                  </p>
                  {(d.loadingInstructions || d.note) && <p className="text-xs text-slate-500 mt-0.5">{[d.loadingInstructions, d.note].filter(Boolean).join(" · ")}</p>}
                </div>
              ))}
            </CardBody>
          </Card>
        )}
        {order.invoices && order.invoices.length > 0 && (
          <Card>
            <CardBody className="p-5">
              <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">Invoices</h3>
              {order.invoices.map((inv: any) => (
                <div key={inv.id} className="text-sm text-slate-600 dark:text-slate-300 py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  {inv.invoiceNumber} · {inv.status} · {inv.amount.toLocaleString()} · payment {inv.paymentStatus || "unpaid"}
                  {inv.rejectionReason ? <span className="text-red-500"> · {inv.rejectionReason}</span> : null}
                </div>
              ))}
            </CardBody>
          </Card>
        )}
        {order.goodsReceipts && order.goodsReceipts.length > 0 && (
          <Card>
            <CardBody className="p-5">
              <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">Buyer receiving status</h3>
              {order.goodsReceipts.map((r: any) => (
                <div key={r.id} className="text-sm text-slate-600 dark:text-slate-300 py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  {r.receiptNumber} · {new Date(r.createdAt).toLocaleDateString()} · {(r.items || []).map((i: any) => `${i.productName || "Item"} accepted ${i.acceptedQuantity ?? 0}${i.damagedQuantity ? `, damaged ${i.damagedQuantity}` : ""}${i.missingQuantity ? `, missing ${i.missingQuantity}` : ""}`).join("; ")}
                </div>
              ))}
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}