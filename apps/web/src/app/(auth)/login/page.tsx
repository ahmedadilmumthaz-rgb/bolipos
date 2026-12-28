"use client";

import {useState} from "react";
import {TriangleAlert} from "lucide-react";

import {useRouter} from "next/navigation";
import {useAuth} from "@/store/auth";
import { Button, Card, CardBody, Input, Label } from "@/components/ui";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export default function LoginPage() {
  const router = useRouter();
  const { login, loading } = useAuth();
  const [step, setStep] = useState<"store" | "login">("store");
  const [storeId, setStoreId] = useState("");
  const [storeName, setStoreName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [outletCode, setOutletCode] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [verifyBanner, setVerifyBanner] = useState(false);
  const [resending, setResending] = useState(false);

  const checkStore = async () => {
    if (!storeId.trim()) return;
    setChecking(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/auth/check-store/${encodeURIComponent(storeId.trim().toLowerCase())}`);
      let data: { name?: string; storeId?: string } | null = null;
      try { data = await res.json(); } catch { data = null; }
      if (!data) {
        setError("API unreachable — the server returned a web page instead of JSON. Check deployment configuration (NEXT_PUBLIC_API_URL and the /api reverse-proxy route).");
      } else if (!res.ok) {
        setError("Store not found. Check your store ID.");
      } else {
        setStoreName(data.name || "");
        setStoreId(data.storeId || storeId);
        setStep("login");
      }
    } catch {
      setError("Cannot reach the server. Check your connection and try again.");
    }
    setChecking(false);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setVerifyBanner(false);
    try {
      await login(email, password, storeId.trim().toLowerCase(), outletCode.trim().toUpperCase());
      const user = useAuth.getState().user;
      if (user && user.emailVerified === false) {
        setVerifyBanner(true);
      } else if (user?.role === "platform_admin") {
        router.push("/admin/tenants");
      } else {
        router.push("/");
      }
    } catch (err) {
      setError(err instanceof Error && err.message && err.message !== "Login failed" ? err.message : "Invalid email or password");
    }
  };

  const resendVerification = async () => {
    setResending(true);
    try {
      const token = localStorage.getItem("token");
      if (!token) return;
      await fetch(`${API_BASE}/auth/resend-verification`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      });
      setVerifyBanner(false);
      setError("Verification email sent! Check your inbox.");
    } catch {
      setError("Failed to resend. Try again.");
    }
    setResending(false);
  };

  return (
    <div className="w-full max-w-md">
      <Card className="rounded-3xl">
        <CardBody className="p-8">
        {step === "store" ? (
          <>
            <div className="text-center mb-8">
              <div className="w-16 h-16 bg-sales-light rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-sales" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
              </div>
              <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Welcome</h1>
              <p className="text-slate-500 dark:text-slate-400 mt-1">Enter your store ID to continue</p>
            </div>

            <div className="space-y-4">
              <div>
                <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Store ID</Label>
                <Input
                  type="text"
                  value={storeId}
                  onChange={(e) => setStoreId(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") checkStore(); }}
                  className="font-mono text-center text-lg tracking-widest"
                  placeholder="Store ID or slug"
                  autoFocus
                  required
                />
              </div>

              {error && <p className="text-red-500 text-sm text-center">{error}</p>}

              <Button
                onClick={checkStore}
                disabled={checking || !storeId.trim()}
                className="w-full"
                size="lg"
              >
                {checking ? "Checking..." : "Continue"}
              </Button>

              <Button type="button" variant="ghost" size="sm" onClick={() => { setStep("login"); setStoreName(""); setError(""); }}
                className="w-full text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300">
                Sign in with email instead
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="text-center mb-8">
              <div className="w-16 h-16 bg-green-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{storeName || "BoliPOS"}</h1>
              <p className="text-slate-500 dark:text-slate-400 mt-1">{storeName ? "Sign in to continue" : "Sign in to your account"}</p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Email</Label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com" required />
              </div>
              <div>
                <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Password</Label>
                <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••" required />
              </div>
              <div>
                <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Outlet code <span className="text-slate-400 dark:text-slate-500 font-normal">(optional — staff with a fixed outlet skip this)</span>
                </Label>
                <Input type="text" value={outletCode} onChange={(e) => setOutletCode(e.target.value)}
                  placeholder="e.g. WD6D" autoComplete="off"
                  className="font-mono text-center tracking-widest" />
              </div>

              {verifyBanner && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm dark:bg-amber-950/40 dark:border-amber-900">
                  <p className="text-amber-800 dark:text-amber-300 font-medium mb-1"><TriangleAlert className="w-4 h-4 inline-block" /> Email not verified</p>
                  <p className="text-amber-700 dark:text-amber-400 text-xs mb-2">Please verify your email address. Check your inbox (and spam folder) for the verification email.</p>
                  <button onClick={resendVerification} disabled={resending}
                    className="text-amber-800 dark:text-amber-300 font-semibold text-xs underline hover:no-underline">
                    {resending ? "Sending..." : "Resend verification email"}
                  </button>
                </div>
              )}

              {error && <p className="text-red-500 text-sm text-center">{error}</p>}

              <Button type="submit" disabled={loading} className="w-full" size="lg">
                {loading ? "Signing in..." : "Sign In"}
              </Button>

              {storeName && <Button type="button" variant="ghost" size="sm" onClick={() => { setStep("store"); setError(""); }}
                className="w-full text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200">
                ← Different store
              </Button>}
            </form>
          </>
        )}

        <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-6">
          Don&apos;t have an account?{" "}
          <a href="/register" className="text-sales dark:text-sales font-medium">Register</a>
        </p>
        <p className="text-center text-xs text-slate-400 dark:text-slate-500 mt-3">
          <a href="/home" className="hover:text-slate-600 dark:hover:text-slate-300 transition">Learn more about BoliPOS →</a>
        </p>
        </CardBody>
      </Card>
    </div>
  );
}
