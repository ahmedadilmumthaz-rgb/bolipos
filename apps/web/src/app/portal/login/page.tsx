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
            <div className="w-16 h-16 bg-green-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
              </svg>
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