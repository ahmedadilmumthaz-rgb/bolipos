"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, RefreshCcw, Sparkles, Users, Wallet } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { useToast } from "@/components/Toast";
import { InsightCard, type Insight } from "@/app/(dashboard)/analytics/_components/AiInsightsTab";
import {
  Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, FilterChip, Modal, Skeleton, StatCard,
  Table, TableContainer, TableScroll, TBody, THead, Tr, Th, Td,
} from "@/components/ui";

interface CustomerRow {
  id: string; name: string; phone: string | null;
  creditLimit: number; outstanding: number; recordedBalance: number; available: number;
  overLimit: boolean; utilizationPct: number;
  current: number; d31: number; d61: number; d90: number; overdue: number;
}

interface ArCustomerDetail {
  customer: { id: string; name: string; phone?: string | null; email?: string | null; creditLimit: number; outstandingBalance: number };
  aging: { current: number; d31: number; d61: number; d90: number; overdue: number; total: number };
  available: number;
  sales: { id: string; total: number; status: string; createdAt: string; note?: string | null }[];
  payments: { id: string; amount: number; paymentMethod: string; note?: string | null; createdAt: string }[];
}

interface Overview {
  generatedAt: string;
  summary: {
    totalAR: number; current: number; d31: number; d61: number; d90: number;
    overdue: number; overduePct: number;
    customersWithBalance: number; overdueCustomers: number; overLimitCustomers: number;
  };
  aging: { current: number; d31: number; d61: number; d90: number };
  customers: CustomerRow[];
  topDebtors: CustomerRow[];
  overdueCustomers: CustomerRow[];
  riskCustomers: CustomerRow[];
  insights: Insight[];
}

const BUCKETS = [
  { key: "current", label: "Current (0-30d)", tone: "bg-emerald-500" },
  { key: "d31", label: "31-60 days", tone: "bg-amber-500" },
  { key: "d61", label: "61-90 days", tone: "bg-orange-500" },
  { key: "d90", label: "90+ days", tone: "bg-red-500" },
] as const;

export default function AccountsReceivablePage() {
  const { toast } = useToast();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "overdue" | "overlimit">("all");
  const [detailTarget, setDetailTarget] = useState<CustomerRow | null>(null);
  const [detail, setDetail] = useState<ArCustomerDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api.get<Overview>("/accounts-receivable").then(setData).catch(() => toast("Failed to load receivables", "error")).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const openDetail = (c: CustomerRow) => {
    setDetailTarget(c);
    setDetail(null);
    setDetailLoading(true);
    api.get<ArCustomerDetail>(`/accounts-receivable/customers/${c.id}`)
      .then(setDetail)
      .catch(() => toast("Failed to load customer detail", "error"))
      .finally(() => setDetailLoading(false));
  };

  const customers = useMemo(() => {
    if (!data) return [];
    if (filter === "overdue") return data.customers.filter((c) => c.overdue > 0);
    if (filter === "overlimit") return data.customers.filter((c) => c.overLimit);
    return data.customers.filter((c) => c.outstanding > 0 || c.creditLimit > 0);
  }, [data, filter]);

  if (loading && !data) return <Skeleton className="h-96 w-full" />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Accounts Receivable</h2>
          <p className="page-subtitle">Credit control, aging analysis, and collections.</p>
        </div>
        <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
      </div>

      {!data ? (
        <EmptyState icon={<Wallet className="w-8 h-8" />} title="Could not load receivables" />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <StatCard label="Total outstanding" value={formatCurrency(data.summary.totalAR)} icon={<Wallet className="w-4 h-4" />} />
            <StatCard label="Overdue (>30d)" value={formatCurrency(data.summary.overdue)} icon={<AlertTriangle className="w-4 h-4" />} variant={data.summary.overdue > 0 ? "warning" : "default"} />
            <StatCard label="90+ bucket" value={formatCurrency(data.summary.d90)} icon={<AlertTriangle className="w-4 h-4" />} variant={data.summary.d90 > 0 ? "danger" : "default"} />
            <StatCard label="Over credit limit" value={data.summary.overLimitCustomers} icon={<Users className="w-4 h-4" />} variant={data.summary.overLimitCustomers > 0 ? "danger" : "default"} />
          </div>

          {/* Aging buckets */}
          <Card className="mb-6">
            <CardHeader><CardTitle>Aging analysis</CardTitle></CardHeader>
            <CardBody>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {BUCKETS.map((b) => {
                  const total = data.summary.totalAR;
                  const pct = total > 0 ? Math.round((data.aging[b.key] / total) * 100) : 0;
                  return (
                    <div key={b.key} className="rounded-2xl border border-slate-100 dark:border-slate-700 p-4">
                      <p className="text-xs text-slate-500 dark:text-slate-400">{b.label}</p>
                      <p className="text-lg font-bold mt-1">{formatCurrency(data.aging[b.key])}</p>
                      <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                        <div className={`h-full rounded-full ${b.tone}`} style={{ width: `${pct}%` }} />
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{pct}% of receivables</p>
                    </div>
                  );
                })}
              </div>
            </CardBody>
          </Card>

          {/* AI Credit Advisor */}
          {data.insights.length > 0 && (
            <Card className="mb-6">
              <CardHeader><CardTitle><Sparkles className="w-4 h-4 inline mr-1 text-sales" /> AI Credit Advisor</CardTitle></CardHeader>
              <CardBody>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {data.insights.map((insight) => <InsightCard key={insight.id} insight={insight} />)}
                </div>
              </CardBody>
            </Card>
          )}

          {/* Customer ledger */}
          <Card className="mb-6">
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle>Customer receivables</CardTitle>
              <div className="flex gap-2">
                {([["all", "All"], ["overdue", "Overdue"], ["overlimit", "Over limit"]] as const).map(([k, label]) => (
                  <FilterChip key={k} active={filter === k} onClick={() => setFilter(k)}>{label}</FilterChip>
                ))}
              </div>
            </CardHeader>
            <CardBody>
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead>
                      <Tr>
                        <Th className="p-4">Customer</Th>
                        <Th className="p-4">Credit limit</Th>
                        <Th className="p-4">Outstanding</Th>
                        <Th className="p-4">Available</Th>
                        <Th className="p-4">Current</Th>
                        <Th className="p-4">31-60</Th>
                        <Th className="p-4">61-90</Th>
                        <Th className="p-4">90+</Th>
                        <Th className="p-4">Detail</Th>
                      </Tr>
                    </THead>
                    <TBody>
                      {customers.map((c) => (
                        <Tr key={c.id}>
                          <Td className="p-4">
                            <p className="font-medium">{c.name}</p>
                            <p className="text-xs text-slate-400">{c.phone || "—"}</p>
                          </Td>
                          <Td className="p-4">{formatCurrency(c.creditLimit)}</Td>
                          <Td className="p-4">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold">{formatCurrency(c.outstanding)}</span>
                              {c.overLimit && <Badge variant="danger">Over limit</Badge>}
                            </div>
                            {c.creditLimit > 0 && (
                              <div className="mt-1 h-1.5 w-24 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                                <div className={`h-full rounded-full ${c.utilizationPct >= 100 ? "bg-red-500" : c.utilizationPct >= 80 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, c.utilizationPct)}%` }} />
                              </div>
                            )}
                          </Td>
                          <Td className={`p-4 ${c.available < 0 ? "text-red-600 font-semibold" : ""}`}>{formatCurrency(c.available)}</Td>
                          <Td className="p-4">{formatCurrency(c.current)}</Td>
                          <Td className="p-4">{formatCurrency(c.d31)}</Td>
                          <Td className="p-4">{formatCurrency(c.d61)}</Td>
                          <Td className={`p-4 ${c.d90 > 0 ? "text-red-600 font-semibold" : ""}`}>{formatCurrency(c.d90)}</Td>
                          <Td className="p-4"><Button variant="ghost" size="xs" className="text-sales hover:text-sales" onClick={() => openDetail(c)}>Ledger</Button></Td>
                        </Tr>
                      ))}
                      {customers.length === 0 && (
                        <Tr><Td colSpan={9}><EmptyState icon={<Users className="w-8 h-8" />} title="No receivables" description="Credit sales will appear here once customers purchase on credit." /></Td></Tr>
                      )}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            </CardBody>
          </Card>

          {/* Top debtors + risk */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <Card>
              <CardHeader><CardTitle>Top debtors</CardTitle></CardHeader>
              <CardBody>
                {data.topDebtors.length === 0 ? (
                  <p className="text-sm text-slate-400">No outstanding balances.</p>
                ) : (
                  <div className="space-y-3">
                    {data.topDebtors.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-3">
                        <span className="text-sm font-medium truncate">{c.name}</span>
                        <span className="text-sm font-semibold">{formatCurrency(c.outstanding)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
            <Card>
              <CardHeader><CardTitle>Risk accounts</CardTitle></CardHeader>
              <CardBody>
                {data.riskCustomers.length === 0 ? (
                  <p className="text-sm text-slate-400">No risk accounts identified.</p>
                ) : (
                  <div className="space-y-3">
                    {data.riskCustomers.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-3">
                        <span className="text-sm font-medium truncate">{c.name}</span>
                        <span className="flex items-center gap-2 shrink-0">
                          {c.overLimit && <Badge variant="danger">Over limit</Badge>}
                          {c.d90 > 0 && <Badge variant="warning">90+ {formatCurrency(c.d90)}</Badge>}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardBody>
            </Card>
          </div>

          <p className="text-xs text-slate-400">
            Aging derived from credit sales settled against payments (FIFO). Generated {new Date(data.generatedAt).toLocaleString()}.
          </p>
        </>
      )}

      {/* Customer AR ledger drill-down */}
      <Modal
        open={!!detailTarget}
        onClose={() => setDetailTarget(null)}
        title={detailTarget ? `Ledger — ${detailTarget.name}` : ""}
        size="lg"
        footer={<Button variant="secondary" className="flex-1" onClick={() => setDetailTarget(null)}>Close</Button>}
      >
        {detailLoading && <p className="text-sm text-slate-500 dark:text-slate-400">Loading ledger…</p>}
        {detail && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-sm">
              <div><p className="text-xs text-slate-500 dark:text-slate-400">Credit limit</p><p className="font-semibold">{formatCurrency(detail.customer.creditLimit)}</p></div>
              <div><p className="text-xs text-slate-500 dark:text-slate-400">Outstanding</p><p className="font-semibold">{formatCurrency(detail.aging.total)}</p></div>
              <div><p className="text-xs text-slate-500 dark:text-slate-400">Overdue</p><p className={`font-semibold ${detail.aging.overdue > 0 ? "text-red-600" : ""}`}>{formatCurrency(detail.aging.overdue)}</p></div>
              <div><p className="text-xs text-slate-500 dark:text-slate-400">Available credit</p><p className={`font-semibold ${detail.available < 0 ? "text-red-600" : ""}`}>{formatCurrency(detail.available)}</p></div>
            </div>

            <h4 className="font-semibold mb-2 text-sm">Credit sales</h4>
            <div className="max-h-40 overflow-y-auto mb-4">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-slate-500 border-b dark:border-slate-700 dark:text-slate-400"><th className="pb-1">Date</th><th className="pb-1">Amount</th><th className="pb-1">Status</th></tr></thead>
                <tbody className="divide-y dark:divide-slate-700">
                  {detail.sales.map((s) => (
                    <tr key={s.id}>
                      <td className="py-1.5">{new Date(s.createdAt).toLocaleDateString()}</td>
                      <td className="py-1.5">{formatCurrency(s.total)}</td>
                      <td className="py-1.5 text-slate-500 dark:text-slate-400 capitalize">{s.status.replace(/_/g, " ")}</td>
                    </tr>
                  ))}
                  {detail.sales.length === 0 && <tr><td colSpan={3} className="py-2 text-slate-500 dark:text-slate-400">No credit sales</td></tr>}
                </tbody>
              </table>
            </div>

            <h4 className="font-semibold mb-2 text-sm">Payments received</h4>
            <div className="max-h-40 overflow-y-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-slate-500 border-b dark:border-slate-700 dark:text-slate-400"><th className="pb-1">Date</th><th className="pb-1">Amount</th><th className="pb-1">Method</th></tr></thead>
                <tbody className="divide-y dark:divide-slate-700">
                  {detail.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-1.5">{new Date(p.createdAt).toLocaleDateString()}</td>
                      <td className="py-1.5 text-emerald-600">{formatCurrency(p.amount)}</td>
                      <td className="py-1.5 text-slate-500 dark:text-slate-400 capitalize">{p.paymentMethod.replace(/_/g, " ")}</td>
                    </tr>
                  ))}
                  {detail.payments.length === 0 && <tr><td colSpan={3} className="py-2 text-slate-500 dark:text-slate-400">No payments recorded</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
