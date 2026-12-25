"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { portalApi } from "@/store/portal-auth";
import { Card, CardBody, Button, Badge, Input, Label, Textarea, EmptyState } from "@/components/ui";

interface ProductRef { id: string; name: string; sku?: string | null }
interface RfqItem { id: string; productId: string; product: ProductRef; quantity: number; budgetCost?: number | null; notes?: string | null }
interface QuoteItem { id: string; productId: string; quantity: number; unitCost: number; totalCost: number; leadTimeDays?: number | null }
interface MyQuote { id: string; status: string; totalAmount: number; notes?: string | null; alternatives?: string | null; leadTimeDays?: number | null; submittedAt?: string | null; items: QuoteItem[] }
interface MyRfqDetail {
  id: string; rfqNumber: string; title: string; description?: string | null; status: string; round: number;
  dueDate?: string | null; notes?: string | null; createdAt: string;
  items: RfqItem[];
  myStatus: string;
  myQuote: MyQuote | null;
}

const STATUS_MAP: Record<string, { label: string; variant: any }> = {
  draft: { label: "Draft", variant: "neutral" },
  sent: { label: "Open", variant: "success" },
  responded: { label: "Open", variant: "success" },
  closed: { label: "Closed", variant: "neutral" },
  awarded: { label: "Awarded", variant: "info" },
  cancelled: { label: "Cancelled", variant: "danger" },
};

export default function PortalRfqDetailPage() {
  const params = useParams<{ id: string }>();
  const [rfq, setRfq] = useState<MyRfqDetail | null>(null);
  const [error, setError] = useState("");
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [leadTimes, setLeadTimes] = useState<Record<string, string>>({});
  const [leadTime, setLeadTime] = useState("");
  const [notes, setNotes] = useState("");
  const [alternatives, setAlternatives] = useState("");
  const [saving, setSaving] = useState(false);
  const [acting, setActing] = useState(false);

  const load = async () => {
    try {
      const data = await portalApi.get<MyRfqDetail>(`/portal/rfqs/${params.id}`);
      setRfq(data);
      const p: Record<string, string> = {};
      const lt: Record<string, string> = {};
      if (data.myQuote) {
        for (const item of data.myQuote.items) {
          p[item.productId] = String(item.unitCost);
          lt[item.productId] = item.leadTimeDays != null ? String(item.leadTimeDays) : "";
        }
        setLeadTime(data.myQuote.leadTimeDays != null ? String(data.myQuote.leadTimeDays) : "");
        setNotes(data.myQuote.notes || "");
        setAlternatives(data.myQuote.alternatives || "");
      } else {
        for (const item of data.items) {
          p[item.productId] = item.budgetCost != null ? String(item.budgetCost) : "";
        }
      }
      setPrices(p);
      setLeadTimes(lt);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load RFQ");
    }
  };

  useEffect(() => {
    load();
  }, [params.id]);

  const doAction = async (action: "accept" | "decline") => {
    setActing(true);
    try {
      await portalApi.post(`/portal/rfqs/${params.id}/${action}`, {});
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
    setActing(false);
  };

  const submitQuote = async () => {
    const items = rfq!.items.map((i) => ({
      productId: i.productId,
      quantity: i.quantity,
      unitCost: Number(prices[i.productId] ?? 0),
      leadTimeDays: leadTimes[i.productId] ? Number(leadTimes[i.productId]) : undefined,
    }));
    if (items.some((i) => !i.unitCost || i.unitCost <= 0)) {
      setError("Enter a valid unit cost for every item");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await portalApi.post(`/portal/rfqs/${params.id}/quote`, {
        items,
        notes: notes || undefined,
        alternatives: alternatives || undefined,
        leadTimeDays: leadTime ? Number(leadTime) : undefined,
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit quote");
    }
    setSaving(false);
  };

  if (error) return <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>;
  if (!rfq) return <div className="text-slate-400 text-sm">Loading RFQ…</div>;

  const st = STATUS_MAP[rfq.status] || { label: rfq.status, variant: "neutral" };
  const open = ["sent", "responded"].includes(rfq.status);
  const canQuote = open && rfq.myStatus !== "declined";

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{rfq.rfqNumber}</h1>
            <Badge variant={st.variant}>{st.label}</Badge>
            {rfq.round > 1 && <Badge variant="warning">Round {rfq.round}</Badge>}
          </div>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            {rfq.title} · {rfq.dueDate ? `due ${new Date(rfq.dueDate).toLocaleDateString()}` : "no due date"}
          </p>
        </div>
        <a href="/portal/rfqs" className="text-sm font-medium text-green-700 dark:text-green-500 hover:underline">← Back</a>
      </div>

      {rfq.description && <p className="text-sm text-slate-500 dark:text-slate-400">{rfq.description}</p>}

      <Card>
        <CardBody className="p-5">
          <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-3">Items</h3>
          <div className="space-y-3">
            {rfq.items.map((i) => (
              <div key={i.id} className="grid grid-cols-12 gap-3 items-center">
                <div className="col-span-5 text-sm text-slate-800 dark:text-slate-100">{i.product.name}</div>
                <div className="col-span-2 text-sm text-slate-500">× {i.quantity}</div>
                <div className="col-span-3">
                  {canQuote ? (
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={prices[i.productId] ?? ""}
                      onChange={(e) => setPrices((p) => ({ ...p, [i.productId]: e.target.value }))}
                      placeholder="Unit cost"
                    />
                  ) : (
                    <div className="text-sm text-slate-600 dark:text-slate-300">
                      {rfq.myQuote?.items.find((qi) => qi.productId === i.productId)?.unitCost?.toLocaleString() || "—"}
                    </div>
                  )}
                </div>
                <div className="col-span-2">
                  {canQuote ? (
                    <Input
                      type="number"
                      min={0}
                      value={leadTimes[i.productId] ?? ""}
                      onChange={(e) => setLeadTimes((p) => ({ ...p, [i.productId]: e.target.value }))}
                      placeholder="Lead days"
                    />
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>

      {rfq.myQuote && (
        <div className="bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-900 rounded-2xl p-4 text-sm text-green-800 dark:text-green-300">
          <b>Your quote:</b> {rfq.myQuote.totalAmount.toLocaleString()} · submitted {rfq.myQuote.submittedAt ? new Date(rfq.myQuote.submittedAt).toLocaleString() : "—"}
          {rfq.myQuote.status === "revised" && <span> · <b>revised</b></span>}
        </div>
      )}

      {!open && (
        <p className="text-sm text-slate-400">This RFQ is no longer open for responses.</p>
      )}

      {canQuote && (
        <Card>
          <CardBody className="p-5 space-y-4">
            <h3 className="font-semibold text-slate-800 dark:text-slate-100">
              {rfq.myQuote ? "Revise your quote" : "Submit your quote"}
            </h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Overall lead time (days)</Label>
                <Input type="number" min={0} value={leadTime} onChange={(e) => setLeadTime(e.target.value)} placeholder="e.g. 3" />
              </div>
            </div>
            <div>
              <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Notes</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="e.g. Standard pricing, prices valid 30 days" />
            </div>
            <div>
              <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Proposed alternatives</Label>
              <Textarea value={alternatives} onChange={(e) => setAlternatives(e.target.value)} rows={2} placeholder="e.g. Can offer a premium brand at +10%" />
            </div>
            {error && <p className="text-red-500 text-sm">{error}</p>}
            <div className="flex gap-2">
              <Button disabled={saving} onClick={submitQuote}>
                {saving ? "Saving…" : rfq.myQuote ? "Update quote" : "Submit quote"}
              </Button>
              {rfq.myStatus === "invited" && (
                <>
                  <Button variant="success" disabled={acting} onClick={() => doAction("accept")}>Accept RFQ</Button>
                  <Button variant="danger" disabled={acting} onClick={() => doAction("decline")}>Decline</Button>
                </>
              )}
            </div>
          </CardBody>
        </Card>
      )}

      {!canQuote && rfq.myStatus === "declined" && (
        <p className="text-sm text-red-600">You declined this RFQ.</p>
      )}
      {!canQuote && !rfq.myQuote && rfq.myStatus !== "declined" && (
        <EmptyState title="RFQ closed" description="This RFQ is no longer accepting quotes." />
      )}
    </div>
  );
}