"use client";

import { Suspense, useEffect, useState } from "react";
import {useSearchParams} from "next/navigation";
import Link from "next/link";
import { Button, Card, CardBody } from "@/components/ui";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-gradient-to-br from-sales-light to-slate-100 flex items-center justify-center p-4"><p className="text-slate-500">Loading...</p></div>}>
      <VerifyEmailContent />
    </Suspense>
  );
}

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Missing verification token.");
      return;
    }
    fetch(`${API_BASE}/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then(async (r) => {
        if (!r.ok) {
          const err = await r.json().catch(() => ({ message: "Verification failed" }));
          throw new Error(err.message || "Verification failed");
        }
        return r.json();
      })
      .then((data) => {
        setStatus("success");
        setMessage(data.message || "Email verified successfully!");
      })
      .catch((e) => {
        setStatus("error");
        setMessage(e.message || "Invalid or expired verification link.");
      });
  }, [token]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-sales-light to-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <Card className="rounded-3xl">
          <CardBody className="p-8 text-center">
          {status === "loading" && (
            <>
              <div className="w-16 h-16 bg-sales-light rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-sales animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              </div>
              <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Verifying your email...</h1>
            </>
          )}

          {status === "success" && (
            <>
              <div className="w-16 h-16 bg-green-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">Email Verified!</h1>
              <p className="text-slate-500 dark:text-slate-400 mb-6">{message}</p>
              <Button asChild size="lg">
                <Link href="/login">Go to Login</Link>
              </Button>
            </>
          )}

          {status === "error" && (
            <>
              <div className="w-16 h-16 bg-red-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </div>
              <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100 mb-2">Verification Failed</h1>
              <p className="text-slate-500 dark:text-slate-400 mb-6">{message}</p>
              <Button asChild size="lg">
                <Link href="/login">Go to Login</Link>
              </Button>
            </>
          )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
