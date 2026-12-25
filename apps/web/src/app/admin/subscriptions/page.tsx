"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CreditCard, RefreshCcw, XCircle } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Skeleton, StatCard, Table, TableContainer, TableScroll, TBody, THead, Tr, Th, Td } from "@/components/ui";

interface Subscription {
  id: string; status: string; paymentMethod: string | null; paymentReference: string | null; amount: number;
  invoiceNumber: string | null; startDate: string | null; expiryDate: string | null; createdAt: string;
  tenant: { id: string; name: string; slug: string; storeId: string };
  plan: { id: string; name: string; monthlyPrice: number } | null;
}
interface Stats { pending: number; active: number; expired: number; suspended: number; total: number; mrr: number }

const STATUS: Record<string, { variant: "success" | "danger" | "warning" | "neutral" | "pending" }> = {
  active: { variant: "success" }, trial: { variant: "neutral" }, pending_payment: { variant: "pending" },
  expired: { variant: "warning" }, suspended: { variant: "warning" }, rejected: { variant: "danger" }, cancelled: { variant: "neutral" },
};

export default function SubscriptionsPage() {
  const { toast } = useToast();
  const [stats, setStats] = useState<Stats | null>(null);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([api.get<Stats>("/platform/subscriptions/stats"), api.get<Subscription[]>("/platform/subscriptions")])
      .then(([s, x]) => { setStats(s); setSubs(x); }).catch(() => toast("Failed to load subscriptions", "error")).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const approve = async (id: string) => {
    setBusy(true);
    try { await api.post(`/platform/subscriptions/${id}/approve`, {}); toast("Subscription activated", "success"); load(); }
    catch (e) { toast((e as { message?: string })?.message || "Failed", "error"); }
    finally { setBusy(false); }
  };

  const reject = async (id: string) => {
    setBusy(true);
    try { await api.post(`/platform/subscriptions/${id}/reject`, { reason: "Payment not verified" }); toast("Subscription rejected", "success"); load(); }
    catch (e) { toast((e as { message?: string })?.message || "Failed", "error"); }
    finally { setBusy(false); }
  };

  if (loading && !stats) return <Skeleton className="h-96 w-full" />;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Subscriptions</h1>
        <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
      </div>

      {!stats ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
            <StatCard label="Pending verification" value={stats.pending} icon={<CreditCard className="w-4 h-4" />} variant={stats.pending > 0 ? "warning" : "default"} />
            <StatCard label="Active" value={stats.active} icon={<CheckCircle2 className="w-4 h-4" />} variant="success" />
            <StatCard label="Expired" value={stats.expired} icon={<XCircle className="w-4 h-4" />} />
            <StatCard label="Total" value={stats.total} icon={<CreditCard className="w-4 h-4" />} />
            <StatCard label="MRR" value={formatCurrency(stats.mrr)} icon={<CreditCard className="w-4 h-4" />} variant="primary" />
          </div>

          <Card>
            <CardHeader><CardTitle>All subscriptions</CardTitle></CardHeader>
            <CardBody>
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead>
                      <Tr><Th className="p-3">Tenant</Th><Th className="p-3">Plan</Th><Th className="p-3">Amount</Th><Th className="p-3">Reference</Th><Th className="p-3">Status</Th><Th className="p-3">Invoice</Th><Th className="p-3">Date</Th><Th className="p-3">Actions</Th></Tr>
                    </THead>
                    <TBody>
                      {subs.map((s) => (
                        <Tr key={s.id}>
                          <Td className="p-3">
                            <p className="font-medium">{s.tenant.name}</p>
                            <p className="text-xs text-slate-400">{s.tenant.storeId}</p>
                          </Td>
                          <Td className="p-3">{s.plan?.name || "—"}</Td>
                          <Td className="p-3">{formatCurrency(s.amount)}</Td>
                          <Td className="p-3 font-mono text-xs">{s.paymentReference || "—"}</Td>
                          <Td className="p-3"><Badge variant={STATUS[s.status]?.variant || "neutral"}>{s.status}</Badge></Td>
                          <Td className="p-3 font-mono text-xs">{s.invoiceNumber || "—"}</Td>
                          <Td className="p-3 text-slate-500">{new Date(s.createdAt).toLocaleDateString()}</Td>
                          <Td className="p-3 whitespace-nowrap space-x-2">
                            {s.status === "pending_payment" && (
                              <>
                                <Button variant="ghost" size="xs" className="text-green-600" onClick={() => approve(s.id)} disabled={busy}>Approve</Button>
                                <Button variant="ghost" size="xs" className="text-red-600" onClick={() => reject(s.id)} disabled={busy}>Reject</Button>
                              </>
                            )}
                          </Td>
                        </Tr>
                      ))}
                      {subs.length === 0 && (
                        <Tr><Td colSpan={8}><EmptyState icon={<CreditCard className="w-8 h-8" />} title="No subscriptions yet" /></Td></Tr>
                      )}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
