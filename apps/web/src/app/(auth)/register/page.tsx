"use client";

import {useState} from "react";
import {useRouter} from "next/navigation";
import { Briefcase, Coffee, ShoppingCart, Sparkles, Store, Truck, UtensilsCrossed, Wrench } from "lucide-react";
import {useAuth} from "@/store/auth";
import { Button, Card, CardBody, Input, Label } from "@/components/ui";

const BUSINESS_TYPES: { key: string; label: string; icon: React.ReactNode }[] = [
  { key: "restaurant", label: "Restaurant", icon: <UtensilsCrossed className="w-5 h-5" /> },
  { key: "cafe", label: "Café", icon: <Coffee className="w-5 h-5" /> },
  { key: "spa", label: "Spa & Wellness", icon: <Sparkles className="w-5 h-5" /> },
  { key: "retail", label: "Retail Store", icon: <ShoppingCart className="w-5 h-5" /> },
  { key: "hardware", label: "Hardware Store", icon: <Wrench className="w-5 h-5" /> },
  { key: "wholesale", label: "Wholesale", icon: <Truck className="w-5 h-5" /> },
  { key: "trading", label: "General Trading", icon: <Briefcase className="w-5 h-5" /> },
  { key: "service", label: "Service Business", icon: <Store className="w-5 h-5" /> },
];

export default function RegisterPage() {
  const router = useRouter();
  const { register, loading, tenant } = useAuth();
  const [form, setForm] = useState({
    tenantName: "",
    name: "",
    email: "",
    password: "",
  });
  const [businessType, setBusinessType] = useState("");
  const [error, setError] = useState("");
  const [registered, setRegistered] = useState(false);
  const [storeCode, setStoreCode] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await register({ ...form, ...(businessType ? { businessType } : {}) });
      setStoreCode(useAuth.getState().tenant?.storeId || "");
      setRegistered(true);
    } catch {
      setError("Registration failed. Try a different email.");
    }
  };

  if (registered) {
    return (
      <div className="w-full max-w-md">
        <Card className="rounded-3xl">
          <CardBody className="p-8 text-center">
            <div className="w-16 h-16 bg-green-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-2">Account Created!</h1>
            <p className="text-slate-500 dark:text-slate-400 mb-6">Your 14-day free trial is active. Store ID: <span className="font-mono font-bold text-sales">{storeCode}</span></p>
            <Button onClick={() => router.push("/onboarding")} className="w-full" size="lg">
              Continue Setup
            </Button>
            <Button onClick={() => router.push("/")} variant="secondary" className="w-full mt-2" size="lg">
              Skip to Dashboard
            </Button>
          </CardBody>
        </Card>
      </div>
    );
  }

  return (
    <div className="w-full max-w-lg">
      <Card className="rounded-3xl">
        <CardBody className="p-8">
          <div className="text-center mb-6">
            <div className="flex items-center justify-center gap-2.5 mb-2">
              <img src="/icons/bolipos.svg" alt="BoliPOS" className="w-11 h-11 rounded-2xl" />
              <h1 className="text-3xl font-bold text-slate-800 dark:text-slate-100">BoliPOS</h1>
            </div>
            <p className="text-slate-500 dark:text-slate-400 mt-2">Start your 14-day free trial</p>
          </div>

          <div className="mb-6">
            <Label className="text-sm font-medium text-slate-700 dark:text-slate-200 mb-2">What type of business?</Label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {BUSINESS_TYPES.map((b) => (
                <button key={b.key} type="button" onClick={() => setBusinessType(b.key)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition ${
                    businessType === b.key
                      ? "border-sales bg-sales-light dark:bg-sales/10 ring-2 ring-sales"
                      : "border-slate-200 dark:border-slate-700 hover:border-sales/50"
                  }`}>
                  <span className={businessType === b.key ? "text-sales" : "text-slate-400"}>{b.icon}</span>
                  <span className="text-slate-700 dark:text-slate-200 truncate">{b.label}</span>
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Business Name</Label>
              <Input type="text" value={form.tenantName}
                onChange={(e) => setForm({ ...form, tenantName: e.target.value })}
                placeholder="Ocean Cafe" required />
            </div>
            <div>
              <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Your Name</Label>
              <Input type="text" value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Ahmed" required />
            </div>
            <div>
              <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Email</Label>
              <Input type="email" value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="admin@oceancafe.com" required />
            </div>
            <div>
              <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Password</Label>
              <Input type="password" value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••" required />
            </div>

            {error && <p className="text-red-500 text-sm text-center">{error}</p>}

            <Button type="submit" disabled={loading} className="w-full" size="lg">
              {loading ? "Creating account..." : "Start Free Trial"}
            </Button>
          </form>

          <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-6">
            Already have an account?{" "}
            <a href="/login" className="text-sales dark:text-sales font-medium">Sign in</a>
          </p>
          <p className="text-center text-xs text-slate-400 dark:text-slate-500 mt-3">
            <a href="/home" className="hover:text-slate-600 dark:hover:text-slate-300 transition">Learn more about BoliPOS →</a>
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
