"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, CreditCard, RefreshCcw } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Input, Label, Skeleton, StatCard } from "@/components/ui";

interface Plan { id: string; name: string; maxUsers: number; maxOutlets: number; monthlyPrice: number; modules: string[] }
interface Billing {
  status: string; expiryDate: string | null; trialDaysLeft: number | null;
  plan: Plan | null; latestSubscription: any | null;
  usage: { users: number; outlets: number; products: number; sales: number; maxUsers: number | null; maxOutlets: number | null };
}
interface FeatureRow { feature: string; starter: boolean; business: boolean; enterprise: boolean }

const STATUS_TONE: Record<string, { badge: string; label: string }> = {
  active: { badge: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400", label: "Active" },
  trial: { badge: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400", label: "Trial" },
  expired: { badge: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400", label: "Expired" },
  suspended: { badge: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400", label: "Suspended" },
  archived: { badge: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300", label: "Archived" },
};

export default function BillingPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [billing, setBilling] = useState<Billing | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [features, setFeatures] = useState<FeatureRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPlan, setSelectedPlan] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([api.get<Billing>("/billing"), api.get<Plan[]>("/billing/plans"), api.get<{ matrix: FeatureRow[] }>("/billing/features")])
      .then(([b, p, f]) => { setBilling(b); setPlans(p); setFeatures(f.matrix); })
      .catch(() => toast("Failed to load billing", "error"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const activate = async () => {
    if (!selectedPlan) { toast("Select a plan", "error"); return; }
    if (!reference.trim()) { toast("Enter your bank transfer reference", "error"); return; }
    setBusy(true);
    try {
      await api.post("/billing/activate", { planId: selectedPlan, paymentReference: reference, paymentMethod: "bank_transfer" });
      setReference("");
      toast("Activation request submitted for verification", "success");
      load();
    } catch (e) {
      toast((e as { message?: string })?.message || "Failed to submit", "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading && !billing) return <Skeleton className="h-96 w-full" />;

  const tone = STATUS_TONE[billing?.status || ""] || STATUS_TONE.archived;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2 className="page-title">Billing & Plan</h2>
          <p className="page-subtitle">Subscription, plan limits, and activation.</p>
        </div>
        <Button variant="ghost" onClick={load} disabled={loading}><RefreshCcw className="w-4 h-4 mr-1" /> Refresh</Button>
      </div>

      {!billing ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <StatCard label="Plan" value={billing.plan?.name || "Trial"} icon={<CreditCard className="w-4 h-4" />} />
            <StatCard label="Monthly price" value={formatCurrency(billing.plan?.monthlyPrice || 0)} icon={<CreditCard className="w-4 h-4" />} />
            <StatCard label="Users" value={`${billing.usage.users} / ${billing.usage.maxUsers ?? "∞"}`} />
            <StatCard label="Outlets" value={`${billing.usage.outlets} / ${billing.usage.maxOutlets ?? "∞"}`} />
          </div>

          <div className={`rounded-2xl p-5 mb-6 border ${billing.status === "active" ? "border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30" : billing.status === "trial" ? "border-amber-200 bg-amber-50 dark:bg-amber-950/30" : "border-red-300 bg-red-50 dark:bg-red-950/30"}`}>
            <div className="flex items-center gap-3">
              {billing.status === "active" ? <CheckCircle2 className="w-6 h-6 text-emerald-600" /> : <AlertTriangle className="w-6 h-6 text-amber-600" />}
              <div>
                <p className="font-bold text-slate-800 dark:text-slate-100">
                  Status: <Badge className={tone.badge}>{tone.label}</Badge>
                </p>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  {billing.status === "trial" && billing.trialDaysLeft != null && `Trial expires in ${billing.trialDaysLeft} day${billing.trialDaysLeft !== 1 ? "s" : ""} (${billing.expiryDate ? new Date(billing.expiryDate).toLocaleDateString() : ""}).`}
                  {billing.status === "active" && billing.expiryDate && `Active until ${new Date(billing.expiryDate).toLocaleDateString()}.`}
                  {billing.status === "expired" && "Your plan has expired. Submit an activation request to reactivate."}
                  {billing.latestSubscription?.status === "pending_payment" && " Your activation request is pending verification."}
                </p>
              </div>
            </div>
          </div>

          <Card className="mb-6">
            <CardHeader><CardTitle>Activate or upgrade</CardTitle></CardHeader>
            <CardBody>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
                {plans.filter((p) => p.monthlyPrice > 0).map((p) => (
                  <button key={p.id} onClick={() => setSelectedPlan(p.id)}
                    className={`text-left rounded-xl border p-4 transition ${selectedPlan === p.id ? "border-sales bg-sales-light dark:bg-sales/10 ring-2 ring-sales" : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-sales/50"}`}>
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-slate-800 dark:text-slate-100">{p.name}</h4>
                      <span className="font-bold text-sales">{formatCurrency(p.monthlyPrice)}/mo</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{p.maxUsers} users · {p.maxOutlets} outlets</p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {p.modules.slice(0, 6).map((m) => <Badge key={m}>{m}</Badge>)}
                    </div>
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Bank transfer reference (MIB / BML)</Label>
                  <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. MIB-TRF-123456" />
                </div>
                <div className="flex items-end">
                  <Button onClick={activate} disabled={busy || !selectedPlan}>{busy ? "Submitting..." : "Submit Activation Request"}</Button>
                </div>
              </div>
              <p className="text-xs text-slate-400 mt-3">Pay by bank transfer and submit your reference — an administrator will verify and activate your plan.</p>
            </CardBody>
          </Card>

          {features.length > 0 && (
            <Card className="mb-6">
              <CardHeader><CardTitle>Feature matrix</CardTitle></CardHeader>
              <CardBody>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left border-b dark:border-slate-700">
                        <th className="py-2 pr-4 text-slate-500 font-medium">Feature</th>
                        <th className="py-2 px-4 text-center text-slate-500 font-medium">Starter</th>
                        <th className="py-2 px-4 text-center text-slate-500 font-medium">Business</th>
                        <th className="py-2 px-4 text-center text-slate-500 font-medium">Enterprise</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y dark:divide-slate-700">
                      {features.map((f) => (
                        <tr key={f.feature}>
                          <td className="py-2 pr-4 text-slate-700 dark:text-slate-200">{f.feature}</td>
                          <td className="py-2 px-4 text-center">{f.starter ? <CheckCircle2 className="w-4 h-4 text-emerald-500 inline" /> : <span className="text-slate-300">—</span>}</td>
                          <td className="py-2 px-4 text-center">{f.business ? <CheckCircle2 className="w-4 h-4 text-emerald-500 inline" /> : <span className="text-slate-300">—</span>}</td>
                          <td className="py-2 px-4 text-center">{f.enterprise ? <CheckCircle2 className="w-4 h-4 text-emerald-500 inline" /> : <span className="text-slate-300">—</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardBody>
            </Card>
          )}

          {billing.latestSubscription && (
            <Card>
              <CardHeader><CardTitle>Subscription history</CardTitle></CardHeader>
              <CardBody>
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-500 dark:text-slate-400">Plan</span>
                    <span className="font-medium">{billing.latestSubscription.plan?.name || billing.plan?.name}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-500 dark:text-slate-400">Status</span>
                    <Badge variant={billing.latestSubscription.status === "active" ? "success" : billing.latestSubscription.status === "rejected" ? "danger" : "pending"}>{billing.latestSubscription.status}</Badge>
                  </div>
                  {billing.latestSubscription.invoiceNumber && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-slate-500 dark:text-slate-400">Invoice</span>
                      <span className="font-mono">{billing.latestSubscription.invoiceNumber}</span>
                    </div>
                  )}
                  {billing.latestSubscription.paymentReference && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-slate-500 dark:text-slate-400">Reference</span>
                      <span className="font-mono">{billing.latestSubscription.paymentReference}</span>
                    </div>
                  )}
                </div>
              </CardBody>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
