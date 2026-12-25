"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePortalAuth, portalApi } from "@/store/portal-auth";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui";

interface DashboardData {
  openOrders: number;
  openOrderValue: number;
  deliveredThisMonth: number;
  outstandingCredits: number;
  outstandingCreditsCount: number;
  pendingInvoices: number;
  pendingInvoicesValue: number;
  performance: number | null;
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone: string }) {
  return (
    <div className={`rounded-2xl p-6 card-shadow ${tone}`}>
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-2xl font-bold mt-2 text-slate-800 dark:text-slate-100">{value}</p>
      {sub && <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{sub}</p>}
    </div>
  );
}

export default function PortalDashboardPage() {
  const { supplier } = usePortalAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    portalApi
      .get<DashboardData>("/portal/dashboard")
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load dashboard"));
  }, []);

  const perfTone =
    data?.performance == null ? "bg-slate-50" :
    data.performance >= 80 ? "bg-green-50" :
    data.performance >= 60 ? "bg-amber-50" : "bg-red-50";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">
          Welcome, {supplier?.name}
        </h1>
        <p className="text-slate-500 dark:text-slate-400 mt-1">Your orders, deliveries and invoices at a glance</p>
      </div>

      {error && <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat
          label="Open Orders"
          value={data ? String(data.openOrders) : "—"}
          sub={data ? `Value ${data.openOrderValue.toLocaleString()}` : undefined}
          tone="bg-white dark:bg-slate-800"
        />
        <Stat
          label="Delivered This Month"
          value={data ? String(data.deliveredThisMonth) : "—"}
          tone="bg-white dark:bg-slate-800"
        />
        <Stat
          label="Outstanding Credits"
          value={data ? String(data.outstandingCreditsCount) : "—"}
          sub={data ? `${data.outstandingCredits.toLocaleString()} owed` : undefined}
          tone="bg-white dark:bg-slate-800"
        />
        <Stat
          label="Pending Invoices"
          value={data ? String(data.pendingInvoices) : "—"}
          sub={data ? `${data.pendingInvoicesValue.toLocaleString()} awaiting approval` : undefined}
          tone="bg-white dark:bg-slate-800"
        />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className={`rounded-2xl p-6 card-shadow ${perfTone} lg:col-span-1`}>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Performance Score</p>
          <p className="text-4xl font-bold mt-2 text-slate-800 dark:text-slate-100">
            {data?.performance == null ? "—" : `${data.performance}`}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            Based on lead time, fill rate, returns and on-time delivery.
          </p>
          <Link href="/portal/performance" className="inline-block mt-4 text-sm font-medium text-green-700 dark:text-green-500 hover:underline">
            View details →
          </Link>
        </div>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Quick actions</CardTitle>
          </CardHeader>
          <CardBody>
            <div className="grid sm:grid-cols-2 gap-3">
              <Link href="/portal/orders" className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 hover:border-green-400 hover:bg-green-50/40 dark:hover:bg-green-900/10 transition">
                <div className="font-medium text-slate-800 dark:text-slate-100">Manage orders</div>
                <div className="text-sm text-slate-500 dark:text-slate-400 mt-1">Acknowledge, accept, reject or request changes</div>
              </Link>
              <Link href="/portal/deliveries" className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 hover:border-green-400 hover:bg-green-50/40 dark:hover:bg-green-900/10 transition">
                <div className="font-medium text-slate-800 dark:text-slate-100">Confirm a delivery</div>
                <div className="text-sm text-slate-500 dark:text-slate-400 mt-1">Share shipment dates and delivery notes</div>
              </Link>
              <Link href="/portal/invoices" className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 hover:border-green-400 hover:bg-green-50/40 dark:hover:bg-green-900/10 transition">
                <div className="font-medium text-slate-800 dark:text-slate-100">Submit an invoice</div>
                <div className="text-sm text-slate-500 dark:text-slate-400 mt-1">Upload invoices linked to your purchase orders</div>
              </Link>
              <Link href="/portal/messages" className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 hover:border-green-400 hover:bg-green-50/40 dark:hover:bg-green-900/10 transition">
                <div className="font-medium text-slate-800 dark:text-slate-100">Message the buyer</div>
                <div className="text-sm text-slate-500 dark:text-slate-400 mt-1">Discuss order details in per-order threads</div>
              </Link>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}