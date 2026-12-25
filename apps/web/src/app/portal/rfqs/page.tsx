"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { portalApi } from "@/store/portal-auth";
import { Card, CardBody, Badge, EmptyState } from "@/components/ui";

interface PortalQuote {
  id: string; status: string; totalAmount: number; submittedAt?: string | null;
}
interface PortalRfqRow {
  id: string; rfqNumber: string; title: string; status: string; round: number;
  dueDate?: string | null; sentAt?: string | null; createdAt: string; itemCount: number;
  myStatus: string; quote: PortalQuote | null;
}

const RFQ_STATUS: Record<string, { label: string; variant: any }> = {
  draft: { label: "Draft", variant: "neutral" },
  sent: { label: "Open", variant: "success" },
  responded: { label: "Open", variant: "success" },
  closed: { label: "Closed", variant: "neutral" },
  awarded: { label: "Awarded", variant: "info" },
  cancelled: { label: "Cancelled", variant: "danger" },
};

const MY_STATUS: Record<string, { label: string; variant: any }> = {
  invited: { label: "Invited", variant: "neutral" },
  accepted: { label: "Accepted", variant: "info" },
  quoted: { label: "Quoted", variant: "success" },
  declined: { label: "Declined", variant: "danger" },
};

export default function PortalRfqsPage() {
  const [rows, setRows] = useState<PortalRfqRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    portalApi
      .get<PortalRfqRow[]>("/portal/rfqs")
      .then(setRows)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load RFQs"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Requests for Quote</h1>
        <p className="text-slate-500 dark:text-slate-400 mt-1">Respond to quote requests and submit your best offer</p>
      </div>

      {error && <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>}

      {loading ? (
        <div className="text-slate-400 text-sm">Loading RFQs…</div>
      ) : rows.length === 0 ? (
        <EmptyState title="No RFQs" description="When a buyer requests a quote from you, it will appear here." />
      ) : (
        <div className="grid gap-3">
          {rows.map((r) => {
            const rfqSt = RFQ_STATUS[r.status] || { label: r.status, variant: "neutral" };
            const mySt = MY_STATUS[r.myStatus] || { label: r.myStatus, variant: "neutral" };
            const open = ["sent", "responded"].includes(r.status);
            return (
              <Card key={r.id} padding="md">
                <CardBody className="p-0 flex flex-wrap items-center gap-x-6 gap-y-2">
                  <div className="min-w-44">
                    <Link href={`/portal/rfqs/${r.id}`} className="font-mono font-semibold text-green-700 dark:text-green-500 hover:underline">
                      {r.rfqNumber}
                    </Link>
                    <div className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{r.title}</div>
                  </div>
                  <div className="min-w-24">
                    <Badge variant={rfqSt.variant}>{rfqSt.label}</Badge>
                  </div>
                  <div className="min-w-24">
                    <Badge variant={mySt.variant}>{mySt.label}</Badge>
                  </div>
                  <div className="min-w-24 text-sm text-slate-500 dark:text-slate-400">
                    {r.itemCount} unit(s)
                  </div>
                  <div className="min-w-24 text-sm text-slate-500 dark:text-slate-400">
                    {r.dueDate ? `Due ${new Date(r.dueDate).toLocaleDateString()}` : ""}
                  </div>
                  <div className="min-w-28 text-right">
                    {r.quote ? (
                      <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        Quote: {r.quote.totalAmount.toLocaleString()}
                      </div>
                    ) : open ? (
                      <span className="text-sm font-medium text-green-700 dark:text-green-500">Needs response</span>
                    ) : (
                      <span className="text-sm text-slate-400">No quote</span>
                    )}
                  </div>
                  <div className="ml-auto">
                    <Link href={`/portal/rfqs/${r.id}`}>
                      <span className="px-3 py-2 rounded-xl text-sm font-medium bg-green-600 text-white inline-block">
                        {r.quote ? "View / revise" : open ? "Respond" : "View"}
                      </span>
                    </Link>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}