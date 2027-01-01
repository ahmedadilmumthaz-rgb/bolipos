"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Store, UtensilsCrossed, Coffee, ShoppingCart, Wrench, Truck, Briefcase, Sparkles, Package } from "lucide-react";

import { api } from "@/lib/api";
import { useToast } from "@/components/Toast";
import { Badge, Button, Card, CardBody, Skeleton } from "@/components/ui";

interface Preset { label: string; businessMode: string; modules: string[]; description: string }
interface ChecklistItem { key: string; label: string; done: boolean }
interface Status {
  businessType: string | null; onboardingCompleted: boolean; tenantName: string;
  presets: Record<string, Preset>;
  checklist: { items: ChecklistItem[]; progress: number; done: number; total: number };
}

const ICONS: Record<string, React.ReactNode> = {
  restaurant: <UtensilsCrossed className="w-6 h-6" />,
  cafe: <Coffee className="w-6 h-6" />,
  retail: <ShoppingCart className="w-6 h-6" />,
  hardware: <Wrench className="w-6 h-6" />,
  wholesale: <Truck className="w-6 h-6" />,
  trading: <Briefcase className="w-6 h-6" />,
  service: <Store className="w-6 h-6" />,
};

export default function OnboardingPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [data, setData] = useState<Status | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [seedDemo, setSeedDemo] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<Status>("/onboarding").then(setData).catch(() => {});
  }, []);

  const presetKeys = data ? Object.keys(data.presets) : [];

  const apply = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await api.put("/onboarding/apply", { businessType: selected, seedDemo });
      await api.post("/onboarding/complete", {});
      toast("Setup complete!", "success");
      router.replace("/");
    } catch (e) {
      toast((e as { message?: string })?.message || "Setup failed", "error");
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <Skeleton className="h-96 w-full" />;

  return (
    <div className="max-w-4xl mx-auto py-8">
      <div className="text-center mb-8">
        <img src="/icons/bolipos.svg" alt="BoliPOS" className="w-14 h-14 rounded-2xl mx-auto mb-3" />
        <h1 className="text-3xl font-bold text-slate-900 dark:text-slate-100">Welcome to BoliPOS</h1>
        <p className="text-slate-500 dark:text-slate-400 mt-2">
          What type of business do you operate? We'll tailor your workspace automatically.
        </p>
      </div>

      {data.onboardingCompleted ? (
        <Card>
          <CardBody className="text-center py-12">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-3" />
            <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Setup already completed</h2>
            <p className="text-slate-500 dark:text-slate-400 mt-2">Your workspace is ready — continue to the dashboard.</p>
            <Button className="mt-4" onClick={() => router.replace("/")}>Go to Dashboard</Button>
          </CardBody>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
            {presetKeys.map((key) => {
              const p = data.presets[key];
              const active = selected === key;
              return (
                <button
                  key={key}
                  onClick={() => setSelected(key)}
                  className={`text-left rounded-2xl border p-5 transition ${
                    active
                      ? "border-sales bg-sales-light dark:bg-sales/10 ring-2 ring-sales"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-sales/50"
                  }`}
                >
                  <div className={`w-11 h-11 rounded-xl flex items-center justify-center mb-3 ${active ? "bg-sales text-white" : "bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300"}`}>
                    {ICONS[key]}
                  </div>
                  <h3 className="font-bold text-slate-800 dark:text-slate-100">{p.label}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">{p.description}</p>
                  {active && (
                    <div className="flex flex-wrap gap-1 mt-3">
                      {p.modules.map((m) => <Badge key={m} variant="primary">{m}</Badge>)}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {selected && (
            <Card className="mb-8">
              <CardBody>
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-sales-light dark:bg-sales/20 flex items-center justify-center text-sales">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-800 dark:text-slate-100">{data.presets[selected].label} — enabled modules</h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400">Other modules are hidden from your sidebar and can be enabled later in Settings.</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 mb-4">
                  {data.presets[selected].modules.map((m) => (
                    <span key={m} className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">{m}</span>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={seedDemo} onChange={(e) => setSeedDemo(e.target.checked)} className="w-4 h-4 accent-sales" />
                  Load sample data (products, suppliers, customers)
                </label>
                <div className="flex gap-2 mt-5">
                  <Button onClick={apply} disabled={busy}>{busy ? "Setting up..." : "Apply & Continue"}</Button>
                  <Button variant="secondary" onClick={() => { router.replace("/"); }}>Skip for now</Button>
                </div>
              </CardBody>
            </Card>
          )}

          <Card>
            <CardBody>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-slate-800 dark:text-slate-100">Setup checklist</h3>
                <span className="text-sm font-semibold text-sales">{data.checklist.progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden mb-4">
                <div className="h-full rounded-full bg-sales" style={{ width: `${data.checklist.progress}%` }} />
              </div>
              <div className="space-y-2">
                {data.checklist.items.map((i) => (
                  <div key={i.key} className="flex items-center gap-2 text-sm">
                    {i.done ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Package className="w-4 h-4 text-slate-300" />}
                    <span className={i.done ? "text-slate-700 dark:text-slate-200" : "text-slate-400"}>{i.label}</span>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
