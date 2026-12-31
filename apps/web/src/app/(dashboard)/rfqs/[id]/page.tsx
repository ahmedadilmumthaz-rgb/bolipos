"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Sparkles, Trophy, AlertTriangle, Scale } from "lucide-react";
import { api, assetUrl } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { Button, Card, CardBody, Badge, EmptyState } from "@/components/ui";

interface ProductRef { id: string; name: string; sku?: string | null; unit?: { name: string } | null }
interface RfqItem { id: string; productId: string; product: ProductRef; quantity: number; budgetCost?: number | null; notes?: string | null }
interface QuoteRef { id: string; status: string; totalAmount: number; notes?: string | null; alternatives?: string | null; leadTimeDays?: number | null; submittedAt?: string | null }
interface RfqSupplierRow { id: string; supplierId: string; status: string; acceptedAt?: string | null; respondedAt?: string | null; supplier: { id: string; name: string }; quote: QuoteRef | null }
interface PoRef { id: string; poNumber: string; status: string; total: number }

interface Cell { supplierId: string; unitCost: number | null; leadTimeDays: number | null; hasQuote: boolean; isLowest: boolean }
interface Row { productId: string; productName: string; quantity: number; budgetCost: number | null; cells: Cell[] }
interface Column { supplierId: string; supplierName: string; rfqSupplierStatus: string; hasQuote: boolean; totalAmount: number | null; leadTimeDays: number | null; score: number | null; attachmentUrl?: string | null }
interface Highlight { supplierId: string; lowestTotal: boolean; bestLeadTime: boolean; highestScore: boolean }
interface Comparison { rows: Row[]; columns: Column[]; highlighted: { columns: Highlight[] } }

interface Insight {
  id: string; type: string; severity: string; title: string; body: string; confidence?: number;
  recommendation?: string; risk?: string; basis?: string; metrics?: { label: string; value: string }[];
}
interface AdvisorResponse { generatedAt: string; rfqId: string; rfqNumber: string; insights: Insight[] }

interface RfqDetail {
  id: string; rfqNumber: string; title: string; description?: string | null; status: string; round: number;
  dueDate?: string | null; notes?: string | null; sentAt?: string | null; awardedAt?: string | null;
  awardedSupplierId?: string | null; createdAt: string;
  items: RfqItem[]; suppliers: RfqSupplierRow[]; purchaseOrders: PoRef[];
  parent?: { rfqNumber: string; round: number } | null;
  comparison: Comparison;
}

const STATUS_MAP: Record<string, { label: string; variant: any }> = {
  draft: { label: "Draft", variant: "neutral" },
  sent: { label: "Sent", variant: "primary" },
  responded: { label: "Responded", variant: "info" },
  closed: { label: "Closed", variant: "neutral" },
  awarded: { label: "Awarded", variant: "success" },
  cancelled: { label: "Cancelled", variant: "danger" },
};

export default function RfqDetailPage() {
  const params = useParams<{ id: string }>();
  const { toast } = useToast();
  const [rfq, setRfq] = useState<RfqDetail | null>(null);
  const [advisor, setAdvisor] = useState<AdvisorResponse | null>(null);
  const [error, setError] = useState("");
  const [loadingAdvisor, setLoadingAdvisor] = useState(false);
  const [acting, setActing] = useState(false);

  const load = async () => {
    try {
      const data = await api.get<RfqDetail>(`/rfqs/${params.id}`);
      setRfq(data);
      setError("");
      if (["sent", "responded", "closed", "awarded"].includes(data.status)) {
        setLoadingAdvisor(true);
        api.get<AdvisorResponse>(`/ai-insights/quote/${params.id}`)
          .then(setAdvisor)
          .catch(() => {})
          .finally(() => setLoadingAdvisor(false));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load RFQ");
    }
  };

  useEffect(() => {
    load();
  }, [params.id]);

  const award = async (rfqSupplierId: string, sendNow = false) => {
    setActing(true);
    try {
      await api.post(`/rfqs/${params.id}/award`, { rfqSupplierId, sendNow });
      toast(sendNow ? "RFQ awarded — purchase order created and sent" : "RFQ awarded — purchase order created", "success");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Award failed", "error");
    }
    setActing(false);
  };

  if (error) return <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>;
  if (!rfq) return <div className="text-slate-400 text-sm">Loading RFQ…</div>;

  const st = STATUS_MAP[rfq.status] || { label: rfq.status, variant: "neutral" };
  const awardedSupplier = rfq.awardedSupplierId
    ? rfq.suppliers.find((s) => s.supplierId === rfq.awardedSupplierId)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Scale className="w-6 h-6 text-sales" /> {rfq.rfqNumber}
            </h1>
            <Badge variant={st.variant}>{st.label}</Badge>
            {rfq.round > 1 && <Badge variant="warning">Round {rfq.round}</Badge>}
          </div>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            {rfq.title} · created {new Date(rfq.createdAt).toLocaleDateString()}
            {rfq.dueDate ? ` · due ${new Date(rfq.dueDate).toLocaleDateString()}` : ""}
          </p>
        </div>
        <a href="/rfqs" className="text-sm font-medium text-sales hover:underline">← Back</a>
      </div>

      {rfq.description && <p className="text-sm text-slate-500 dark:text-slate-400">{rfq.description}</p>}

      {/* Items */}
      <Card>
        <CardBody className="p-5">
          <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-2">Requested items</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-400 border-b border-slate-200 dark:border-slate-700">
                <th className="py-2">Item</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 text-right">Budget cost</th>
              </tr>
            </thead>
            <tbody>
              {rfq.items.map((i) => (
                <tr key={i.id} className="border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <td className="py-2 text-slate-800 dark:text-slate-100">
                    {i.product.name} {i.product.unit ? <span className="text-slate-400">({i.product.unit.name})</span> : ""}
                  </td>
                  <td className="py-2 text-right text-slate-600 dark:text-slate-300">{i.quantity}</td>
                  <td className="py-2 text-right text-slate-600 dark:text-slate-300">
                    {i.budgetCost != null ? i.budgetCost.toLocaleString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      {/* Award banner */}
      {rfq.status === "awarded" && (
        <div className="bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-900 rounded-2xl p-5">
          <div className="flex items-center gap-3">
            <Trophy className="w-6 h-6 text-green-700 dark:text-green-400" />
            <div>
              <div className="font-semibold text-green-800 dark:text-green-300">
                Awarded to {awardedSupplier?.supplier.name || "—"}
              </div>
              {rfq.purchaseOrders.map((po) => (
                <div key={po.id} className="text-sm text-green-700 dark:text-green-400">
                  <a href={`/purchasing`} className="font-mono underline">{po.poNumber}</a> · {po.total.toLocaleString()} · {po.status}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* AI Quote Advisor */}
      {["sent", "responded", "closed", "awarded"].includes(rfq.status) && (
        <div>
          <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2 mb-3">
            <Sparkles className="w-5 h-5 text-purple-600" /> AI Quote Advisor
          </h2>
          {loadingAdvisor && !advisor ? (
            <div className="text-slate-400 text-sm">Analysing quotes…</div>
          ) : advisor && advisor.insights.length ? (
            <div className="grid md:grid-cols-2 gap-3">
              {advisor.insights.map((ins) => {
                const tone =
                  ins.severity === "warning" ? "bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900" :
                  ins.severity === "positive" ? "bg-green-50 dark:bg-green-950/40 border-green-200 dark:border-green-900" :
                  "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700";
                return (
                  <Card key={ins.id} className={tone}>
                    <CardBody className="p-5">
                      <div className="flex items-start gap-2">
                        {ins.severity === "warning" ? <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" /> : <Trophy className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />}
                        <div>
                          <div className="font-semibold text-slate-800 dark:text-slate-100">{ins.title}</div>
                          <div className="text-sm text-slate-600 dark:text-slate-300 mt-1">{ins.body}</div>
                          {ins.recommendation && <div className="text-sm text-slate-700 dark:text-slate-200 mt-2"><b>Recommendation:</b> {ins.recommendation}</div>}
                          {ins.risk && <div className="text-xs text-amber-700 dark:text-amber-400 mt-1"><b>Risk:</b> {ins.risk}</div>}
                          {ins.metrics && ins.metrics.length > 0 && (
                            <div className="flex gap-3 mt-2 text-xs text-slate-500 dark:text-slate-400">
                              {ins.metrics.map((m) => <span key={m.label}>{m.label}: <b>{m.value}</b></span>)}
                            </div>
                          )}
                          {ins.basis && <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">Basis: {ins.basis}</div>}
                        </div>
                      </div>
                    </CardBody>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card><CardBody className="p-5"><EmptyState title="Not enough quotes" description="The advisor needs at least two quotes to compare." /></CardBody></Card>
          )}
        </div>
      )}

      {/* Comparison matrix */}
      {rfq.comparison && rfq.comparison.columns.length > 0 && (
        <div>
          <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-3">Quote comparison</h2>
          <Card>
            <CardBody className="p-0 overflow-x-auto">
              <table className="w-full text-sm min-w-[640px]">
                <thead>
                  <tr className="text-left text-xs text-slate-400 border-b border-slate-200 dark:border-slate-700">
                    <th className="px-4 py-3">Item</th>
                    {rfq.comparison.columns.map((c) => (
                      <th key={c.supplierId} className="px-4 py-3 text-center">
                        {c.supplierName}
                        {rfq.comparison.highlighted.columns.find((h) => h.supplierId === c.supplierId && h.lowestTotal) && (
                          <div className="text-[10px] text-green-600 font-semibold mt-1">LOWEST TOTAL</div>
                        )}
                        {c.attachmentUrl && (
                          <div className="mt-1"><a href={assetUrl(c.attachmentUrl)} target="_blank" rel="noreferrer" className="text-[10px] text-sales underline">Quote attachment</a></div>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rfq.comparison.rows.map((row) => (
                    <tr key={row.productId} className="border-b border-slate-100 dark:border-slate-800">
                      <td className="px-4 py-3 text-slate-800 dark:text-slate-100">
                        {row.productName}
                        <span className="text-slate-400 text-xs"> × {row.quantity}</span>
                      </td>
                      {row.cells.map((cell) => (
                        <td key={cell.supplierId} className="px-4 py-3 text-center">
                          {cell.unitCost != null ? (
                            <span className={cell.isLowest ? "font-bold text-green-700 dark:text-green-400" : "text-slate-600 dark:text-slate-300"}>
                              {cell.unitCost.toLocaleString()}{cell.isLowest ? " ▼" : ""}
                            </span>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600">—</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-200">Total</td>
                    {rfq.comparison.columns.map((c) => (
                      <td key={c.supplierId} className="px-4 py-3 text-center font-bold text-slate-800 dark:text-slate-100">
                        {c.totalAmount != null ? c.totalAmount.toLocaleString() : "—"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">Lead time (days)</td>
                    {rfq.comparison.columns.map((c) => {
                      const hl = rfq.comparison.highlighted.columns.find((h) => h.supplierId === c.supplierId && h.bestLeadTime);
                      return (
                        <td key={c.supplierId} className={`px-4 py-3 text-center ${hl ? "font-bold text-green-700 dark:text-green-400" : "text-slate-600 dark:text-slate-300"}`}>
                          {c.leadTimeDays != null ? c.leadTimeDays : "—"}{hl ? " ▼" : ""}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">Supplier score</td>
                    {rfq.comparison.columns.map((c) => {
                      const hl = rfq.comparison.highlighted.columns.find((h) => h.supplierId === c.supplierId && h.highestScore);
                      return (
                        <td key={c.supplierId} className={`px-4 py-3 text-center ${hl ? "font-bold text-green-700 dark:text-green-400" : "text-slate-600 dark:text-slate-300"}`}>
                          {c.score != null ? c.score : "—"}{hl ? " ▼" : ""}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">Status</td>
                    {rfq.comparison.columns.map((c) => (
                      <td key={c.supplierId} className="px-4 py-3 text-center">
                        <Badge variant={c.rfqSupplierStatus === "quoted" ? "success" : c.rfqSupplierStatus === "declined" ? "danger" : "neutral"}>
                          {c.rfqSupplierStatus}
                        </Badge>
                      </td>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </CardBody>
          </Card>
        </div>
      )}

      {/* Award */}
      {["sent", "responded", "closed"].includes(rfq.status) && (
        <Card>
          <CardBody className="p-5">
            <h3 className="font-semibold text-slate-800 dark:text-slate-100 mb-3 flex items-center gap-2">
              <Trophy className="w-5 h-5 text-green-600" /> Award supplier
            </h3>
            {rfq.suppliers.filter((s) => s.quote).length === 0 ? (
              <p className="text-sm text-slate-400">No quotes submitted yet. Wait for suppliers to respond.</p>
            ) : (
              <div className="grid gap-2 max-w-md">
                {rfq.suppliers.filter((s) => s.quote).map((s) => (
                  <div key={s.id} className="flex items-center justify-between border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3">
                    <div>
                      <div className="font-medium text-slate-800 dark:text-slate-100">{s.supplier.name}</div>
                      <div className="text-xs text-slate-400">
                        Quote {s.quote?.totalAmount.toLocaleString()}
                        {s.quote?.leadTimeDays != null ? ` · ${s.quote.leadTimeDays}d` : ""}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="success" disabled={acting} onClick={() => award(s.id, false)}>
                        Award &amp; create PO
                      </Button>
                      <Button size="sm" variant="outline" disabled={acting} onClick={() => award(s.id, true)}>
                        Award &amp; send PO
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}