"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { usePortalAuth } from "@/store/portal-auth";
import { Button, Card, CardBody, Input, Label } from "@/components/ui";

export default function PortalLoginPage() {
  const router = useRouter();
  const { login, loading } = usePortalAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    try {
      await login(email, password);
      router.push("/portal");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid email or password");
    }
  };

  return (
    <div className="w-full max-w-md">
      <Card className="rounded-3xl">
        <CardBody className="p-8">
          <div className="text-center mb-8">
            <div className="flex items-center justify-center gap-2.5 mb-2">
              <img src="/icons/bolipos.svg" alt="BoliPOS" className="w-12 h-12 rounded-2xl" />
              <span className="text-2xl font-bold text-slate-800 dark:text-slate-100">BoliPOS</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Supplier Portal</h1>
            <p className="text-slate-500 dark:text-slate-400 mt-1">Sign in to manage your orders, deliveries and invoices</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="supplier@example.com" required autoFocus />
            </div>
            <div>
              <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Password</Label>
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••" required />
            </div>

            {error && <p className="text-red-500 text-sm text-center">{error}</p>}

            <Button type="submit" disabled={loading} className="w-full" size="lg">
              {loading ? "Signing in..." : "Sign In"}
            </Button>
          </form>

          <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-6">
            <a href="/portal/forgot-password" className="text-green-600 font-medium">Forgot password?</a>
          </p>
          <p className="text-center text-xs text-slate-400 dark:text-slate-500 mt-3">
            <a href="/" className="hover:text-slate-600 dark:hover:text-slate-300 transition">Back to BoliPOS →</a>
          </p>
        </CardBody>
      </Card>
    </div>
  );
}