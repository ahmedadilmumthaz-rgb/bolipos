"use client";

import { useState } from "react";
import { portalApi } from "@/store/portal-auth";
import { Button, Card, CardBody, Input, Label } from "@/components/ui";

export default function PortalForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError("");
    setMessage("");
    try {
      const res = await portalApi.post<{ message: string }>("/portal/auth/forgot-password", { email });
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
    setSending(false);
  };

  return (
    <div className="w-full max-w-md">
      <Card className="rounded-3xl">
        <CardBody className="p-8">
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-green-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Reset password</h1>
            <p className="text-slate-500 dark:text-slate-400 mt-1">Enter your supplier account email to receive a reset link</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label className="text-sm font-medium text-slate-700 dark:text-slate-200">Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="supplier@example.com" required autoFocus />
            </div>

            {error && <p className="text-red-500 text-sm text-center">{error}</p>}
            {message && <p className="text-green-600 text-sm text-center">{message}</p>}

            <Button type="submit" disabled={sending || !email.trim()} className="w-full" size="lg">
              {sending ? "Sending..." : "Send reset link"}
            </Button>
          </form>

          <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-6">
            <a href="/portal/login" className="text-green-600 font-medium">← Back to sign in</a>
          </p>
        </CardBody>
      </Card>
    </div>
  );
}