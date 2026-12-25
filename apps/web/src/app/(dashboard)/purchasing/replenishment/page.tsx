"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeftRight, ArrowRight, BarChart3, NotebookPen, Package, RefreshCcw, Scale, Sparkles, Store, Truck, Wallet } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { useToast } from "@/components/Toast";
import { useCurrentOutlet } from "@/components/OutletDropdown";
import { InsightCard, type Insight } from "@/app/(dashboard)/analytics/_components/AiInsightsTab";
import {
  Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, FilterChip, Modal, Skeleton,
  Table, TableContainer, TableScroll, TBody, THead, Tr, Th, Td, StatCard,
} from "@/components/ui";

interface Suggestion {
  productId: string;
  name: string;
  sku: string | null;
  category: string | null;
  stock: number;
  velocity: number;
  daysLeft: number | null;
  level: "CRITICAL" | "HIGH" | "MEDIUM" | "OK" | "OVERSTOCK";
  confidence: number;
  supplierId: string | null;
  supplierName: string | null;
  leadTimeDays: number | null;
  targetStock: number;
  suggestedQty: number;
  unitCost: number;
  orderValue: number;
}

interface TransferOpportunity {
  productId: string;
  name: string;
  fromOutletId: string;
  fromOutletName: string;
  toOutletId: string;
  toOutletName: string;
  qty: number;
  fromDays: number | null;
  toDays: number | null;
}

interface SupplierShare {
  supplierId: string;
  supplierName: string;
  value: number;
}

interface PlanResponse {
  generatedAt: string;
  windowDays: number;
  outlet: string | null;
  outlets: number;
  summary: {
    products: number;
    critical: number;
    atRisk7d: number;
    estimatedRequirement30d: number;
    transferOpportunities: number;
    suppliersInvolved: number;
  };
  suggestions: Suggestion[];
  transferOpportunities: TransferOpportunity[];
  supplierShare: SupplierShare[];
  insights: Insight[];
}

const LEVEL_TONE: Record<string, string> = {
  CRITICAL: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400",
  HIGH: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400",
  MEDIUM: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
};

const levelOrder = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };

export default function ReplenishmentPage() {
  const { toast } = useToast();
  const { current: currentOutlet } = useCurrentOutlet();
  const [data, setData] = useState<PlanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [levelFilter, setLevelFilter] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [confirm, setConfirm] = useState<null | { kind: string; title: string; body: string; items: { productId: string; name?: string; quantity: number; currentStock?: number }[]; supplierId?: string; fromOutletId?: string; toOutletId?: string }>(null);

  const load = useCallback(() => {
    setLoading(true);
    const q = currentOutlet?.id ? `?outletId=${currentOutlet.id}` : "";
    api
      .get<PlanResponse>(`/replenishment/plan${q}`)
      .then(setData)
      .catch(() => toast("Failed to load replenishment plan", "error"))
      .finally(() => setLoading(false));
  }, [currentOutlet?.id]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    if (!data) return [];
    if (!levelFilter) return data.suggestions;
    return data.suggestions.filter((s) => s.level === levelFilter);
  }, [data, levelFilter]);

  const totalOrderValue = useMemo(() => (data?.suggestions || []).reduce((s, x) => s + x.orderValue, 0), [data]);

  const runAction = async () => {
    if (!confirm) return;
    setActionBusy(true);
    try {
      if (confirm.kind === "pr") {
        const r = await api.post<{ created: number; prIds: string[] }>("/replenishment/generate-pr", { items: confirm.items });
        toast(`Created ${r.created} purchase request${r.created !== 1 ? "s" : ""}!`, "success");
      } else if (confirm.kind === "rfq") {
        const r = await api.post<{ rfqNumber: string; title: string }>("/replenishment/generate-rfq", { items: confirm.items.map((i) => ({ productId: i.productId, quantity: i.quantity })) });
        toast(`RFQ ${r.rfqNumber || r.title || ""} created — awaiting supplier quotes`, "success");
      } else if (confirm.kind === "po") {
        const r = await api.post<{ poNumber: string; total: number }>("/replenishment/generate-po", { items: confirm.items.map((i) => ({ productId: i.productId, quantity: i.quantity })), supplierId: confirm.supplierId });
        toast(`PO ${r.poNumber} created for ${formatCurrency(r.total)}`, "success");
      } else if (confirm.kind === "transfer") {
        const r = await api.post<{ id: string }>("/replenishment/transfer", { fromOutletId: confirm.fromOutletId, toOutletId: confirm.toOutletId, items: confirm.items.map((i) => ({ productId: i.productId, quantity: i.quantity })) });
        toast("Transfer initiated!", "success");
      }
      setConfirm(null);
      load();
    } catch (e: unknown) {
      const msg = (e as { message?: string })?.message;
      toast(msg || "Action failed", "error");
    } finally {
      setActionBusy(false);
    }
  };

  if (loading && !data) return <Skeleton className="h-96 w-full" />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Replenishment Planner</h2>
          <p className="page-subtitle">
            {data?.outlet ? `Focused on ${data.outlet}` : `Across ${data?.outlets ?? 0} outlets`} · {data?.windowDays ?? 30}-day sales window
          </p>
        </div>
        <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
      </div>

      {!data ? (
        <EmptyState icon={<Package className="w-8 h-8" />} title="Could not load the replenishment plan" />
      ) : (
        <>
          {/* Summary stat cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <StatCard label="Products flagged" value={data.summary.products} />
            <StatCard label="At risk (≤7 days)" value={data.summary.atRisk7d} icon={<AlertTriangle className="w-4 h-4" />} />
            <StatCard label="Critical (≤3 days)" value={data.summary.critical} icon={<AlertTriangle className="w-4 h-4" />} />
            <StatCard label="Est. requirement (30d)" value={formatCurrency(data.summary.estimatedRequirement30d)} icon={<Wallet className="w-4 h-4" />} />
          </div>

          {/* AI Planner insights */}
          {data.insights.length > 0 && (
            <Card className="mb-6">
              <CardHeader>
                <CardTitle><Sparkles className="w-4 h-4 inline mr-1 text-sales" /> AI Purchasing Planner</CardTitle>
              </CardHeader>
              <CardBody>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {data.insights.map((insight) => <InsightCard key={insight.id} insight={insight} />)}
                </div>
              </CardBody>
            </Card>
          )}

          {/* Purchase suggestions */}
          <Card className="mb-6">
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>Suggested purchases</CardTitle>
              <div className="flex gap-2">
                {["", "CRITICAL", "HIGH", "MEDIUM"].map((l) => (
                  <FilterChip key={l} active={levelFilter === l} onClick={() => setLevelFilter(l)}>
                    {l || "All"}
                  </FilterChip>
                ))}
              </div>
            </CardHeader>
            <CardBody>
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead>
                      <Tr>
                        <Th className="p-4">Product</Th>
                        <Th className="p-4">Stock</Th>
                        <Th className="p-4">Velocity /day</Th>
                        <Th className="p-4">Days left</Th>
                        <Th className="p-4">Level</Th>
                        <Th className="p-4">Supplier</Th>
                        <Th className="p-4">Lead time</Th>
                        <Th className="p-4">Suggest qty</Th>
                        <Th className="p-4">Est. cost</Th>
                      </Tr>
                    </THead>
                    <TBody>
                      {filtered.map((s) => (
                        <Tr key={s.productId}>
                          <Td className="p-4">
                            <p className="font-medium">{s.name}</p>
                            <p className="text-xs text-slate-400">{s.sku || s.category || "—"}</p>
                          </Td>
                          <Td className="p-4">{s.stock}</Td>
                          <Td className="p-4">{s.velocity.toFixed(1)}</Td>
                          <Td className="p-4">{s.daysLeft != null ? `${s.daysLeft.toFixed(1)}d` : "—"}</Td>
                          <Td className="p-4"><span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${LEVEL_TONE[s.level]}`}>{s.level}</span></Td>
                          <Td className="p-4">{s.supplierName || <span className="text-slate-400">No supplier</span>}</Td>
                          <Td className="p-4">{s.leadTimeDays != null ? `${s.leadTimeDays}d` : "—"}</Td>
                          <Td className="p-4 font-semibold">{s.suggestedQty}</Td>
                          <Td className="p-4">{formatCurrency(s.orderValue)}</Td>
                        </Tr>
                      ))}
                      {filtered.length === 0 && (
                        <Tr><Td colSpan={9}><EmptyState icon={<Package className="w-8 h-8" />} title={data.suggestions.length === 0 ? "Everything is well stocked" : "No suggestions match this filter"} description="Products are only flagged when projected stock runs low or reorder levels are breached." /></Td></Tr>
                      )}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>

              {data.suggestions.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4">
                  <Button onClick={() => setConfirm({
                    kind: "pr",
                    title: "Generate Purchase Request(s)",
                    body: `Create draft PRs grouped by preferred supplier for ${data.suggestions.length} flagged product(s).`,
                    items: data.suggestions.map((s) => ({ productId: s.productId, quantity: s.suggestedQty, currentStock: s.stock })),
                  })}>
                    <NotebookPen className="w-4 h-4 mr-1" /> Generate PRs
                  </Button>
                  <Button variant="secondary" onClick={() => setConfirm({
                    kind: "rfq",
                    title: "Generate RFQ",
                    body: `Launch a request-for-quote for ${data.suggestions.length} flagged product(s) to their preferred suppliers.`,
                    items: data.suggestions.map((s) => ({ productId: s.productId, quantity: s.suggestedQty })),
                  })}>
                    <Scale className="w-4 h-4 mr-1" /> Generate RFQ
                  </Button>
                  <Button variant="success" onClick={() => setConfirm({
                    kind: "po",
                    title: "Generate Purchase Order",
                    body: "Create a single purchase order covering all flagged items at last known unit costs.",
                    items: data.suggestions.map((s) => ({ productId: s.productId, quantity: s.suggestedQty })),
                  })}>
                    <Truck className="w-4 h-4 mr-1" /> Generate PO ({formatCurrency(totalOrderValue)})
                  </Button>
                </div>
              )}
            </CardBody>
          </Card>

          {/* Cross-outlet transfers */}
          <Card className="mb-6">
            <CardHeader>
              <CardTitle><ArrowLeftRight className="w-4 h-4 inline mr-1 text-sales" /> Cross-outlet transfer suggestions</CardTitle>
            </CardHeader>
            <CardBody>
              {data.transferOpportunities.length === 0 ? (
                <EmptyState icon={<Store className="w-8 h-8" />} title="No transfer opportunities" description="Transfers are suggested when one outlet holds >30 days of stock and another has ≤7 days for the same product." />
              ) : (
                <TableContainer>
                  <TableScroll>
                    <Table>
                      <THead>
                        <Tr><Th className="p-4">Product</Th><Th className="p-4">From</Th><Th className="p-4">To</Th><Th className="p-4">Qty</Th><Th className="p-4">Coverage</Th><Th className="p-4"></Th></Tr>
                      </THead>
                      <TBody>
                        {data.transferOpportunities.map((t, i) => (
                          <Tr key={`${t.productId}-${t.fromOutletId}-${t.toOutletId}-${i}`}>
                            <Td className="p-4 font-medium">{t.name}</Td>
                            <Td className="p-4">{t.fromOutletName}</Td>
                            <Td className="p-4">{t.toOutletName}</Td>
                            <Td className="p-4 font-semibold">{t.qty}</Td>
                            <Td className="p-4 text-xs text-slate-500">{t.fromDays != null ? `${t.fromDays.toFixed(0)}d` : ">30d"} → {t.toDays != null ? `${t.toDays.toFixed(0)}d` : "≤7d"}</Td>
                            <Td className="p-4 text-right">
                              <Button size="xs" variant="ghost" className="text-sales" onClick={() => setConfirm({
                                kind: "transfer",
                                title: "Initiate transfer",
                                body: `${t.qty} × ${t.name} from ${t.fromOutletName} to ${t.toOutletName}.`,
                                fromOutletId: t.fromOutletId,
                                toOutletId: t.toOutletId,
                                items: [{ productId: t.productId, name: t.name, quantity: t.qty }],
                              })}>
                                <ArrowRight className="w-3.5 h-3.5 mr-1" /> Transfer
                              </Button>
                            </Td>
                          </Tr>
                        ))}
                      </TBody>
                    </Table>
                  </TableScroll>
                </TableContainer>
              )}
            </CardBody>
          </Card>

          {/* Supplier share */}
          {data.supplierShare.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle><BarChart3 className="w-4 h-4 inline mr-1 text-sales" /> Upcoming spend by supplier</CardTitle>
              </CardHeader>
              <CardBody>
                <div className="space-y-3">
                  {data.supplierShare.map((s) => {
                    const total = data.supplierShare.reduce((sum, x) => sum + x.value, 0);
                    const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
                    return (
                      <div key={s.supplierId} className="flex items-center gap-3">
                        <span className="w-40 text-sm font-medium truncate">{s.supplierName}</span>
                        <div className="flex-1 h-2.5 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                          <div className="h-full rounded-full bg-sales" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-sm font-semibold w-28 text-right">{formatCurrency(s.value)}</span>
                        <span className="text-xs text-slate-400 w-10 text-right">{pct}%</span>
                      </div>
                    );
                  })}
                </div>
              </CardBody>
            </Card>
          )}

          <p className="text-xs text-slate-400 mt-4">
            Plan generated {new Date(data.generatedAt).toLocaleString()} · Suggested quantities respect minimum order qty and order multiples; unit costs use last PO cost, else product cost price.
          </p>
        </>
      )}

      <Modal
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm?.title}
        description={confirm?.body}
        size="md"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button variant={confirm?.kind === "transfer" ? "warning" : "success"} className="flex-1" onClick={runAction} disabled={actionBusy}>
              {actionBusy ? "Working..." : "Confirm"}
            </Button>
          </>
        }
      >
        {confirm && (
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-slate-500 dark:text-slate-400 border-b dark:border-slate-700"><th className="pb-2">Product</th><th className="pb-2">Qty</th></tr></thead>
              <tbody className="divide-y dark:divide-slate-700">
                {(confirm.items.length > 1 ? confirm.items.slice(0, 8) : confirm.items).map((i) => (
                  <tr key={i.productId}>
                    <td className="py-2">{confirm.kind === "transfer" ? i.name : data?.suggestions.find((s) => s.productId === i.productId)?.name || i.productId}</td>
                    <td className="py-2 font-medium">{i.quantity}</td>
                  </tr>
                ))}
                {confirm.items.length > 8 && <tr><td className="py-2 text-slate-400">…and {confirm.items.length - 8} more</td><td /></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}