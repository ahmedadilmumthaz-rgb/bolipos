"use client";

import { useEffect, useState } from "react";
import { portalApi } from "@/store/portal-auth";
import { Card, CardBody, Badge, EmptyState } from "@/components/ui";

interface Performance {
  supplier: string;
  rating: number | null;
  leadTimeDays: number | null;
  fillRate: number | null;
  returnRate: number | null;
  deliveryScore: number | null;
  score: number | null;
}

interface RiskNotification {
  type: string;
  severity: string;
  title: string;
  body: string;
  deltaPct?: number | null;
  deltaValue?: string | null;
}

interface RiskResponse {
  range: { startDate: string; endDate: string };
  notifications: RiskNotification[];
}

function ScoreRing({ value }: { value: number | null }) {
  if (value == null) {
    return (
      <div className="w-36 h-36 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto">
        <span className="text-3xl font-bold text-slate-400">—</span>
      </div>
    );
  }
  const color = value >= 80 ? "#16a34a" : value >= 60 ? "#d97706" : "#dc2626";
  const r = 62;
  const c = 2 * Math.PI * r;
  const offset = c - (value / 100) * c;
  return (
    <div className="relative w-36 h-36 mx-auto">
      <svg className="w-36 h-36 -rotate-90" viewBox="0 0 144 144">
        <circle cx="72" cy="72" r={r} fill="none" stroke="#e2e8f0" strokeWidth="10" className="dark:stroke-slate-700" />
        <circle cx="72" cy="72" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={offset} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-3xl font-bold text-slate-800 dark:text-slate-100">{value}</span>
      </div>
    </div>
  );
}

function Metric({ label, value, unit }: { label: string; value: number | null; unit?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-5 text-center">
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-2xl font-bold mt-2 text-slate-800 dark:text-slate-100">
        {value == null ? "—" : unit === "%" ? `${value}%` : value}
      </p>
    </div>
  );
}

export default function PortalPerformancePage() {
  const [perf, setPerf] = useState<Performance | null>(null);
  const [risk, setRisk] = useState<RiskResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      portalApi.get<Performance>("/portal/performance"),
      portalApi.get<RiskResponse>("/portal/risk-notifications"),
    ])
      .then(([p, r]) => {
        setPerf(p);
        setRisk(r);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load performance"));
  }, []);

  if (error) {
    return <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600">{error}</div>;
  }

  if (!perf) {
    return <div className="text-slate-400 text-sm">Loading performance…</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Performance</h1>
        <p className="text-slate-500 dark:text-slate-400 mt-1">How your deliveries and order fulfilment are tracking</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <Card>
          <CardBody className="p-6">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 text-center mb-4">Overall score</p>
            <ScoreRing value={perf.score} />
            <div className="text-center mt-4">
              {perf.rating != null && (
                <Badge variant="warning">Buyer rating: {perf.rating}/5</Badge>
              )}
            </div>
          </CardBody>
        </Card>

        <div className="lg:col-span-2 grid grid-cols-2 gap-4">
          <Metric label="Average lead time" value={perf.leadTimeDays} />
          <Metric label="Fill rate" value={perf.fillRate} unit="%" />
          <Metric label="Return rate" value={perf.returnRate} unit="%" />
          <Metric label="On-time delivery" value={perf.deliveryScore} unit="%" />
        </div>
      </div>

      <div>
        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-3">
          Risk notifications
          {risk && (
            <span className="text-xs font-normal text-slate-400 ml-2">
              {risk.range.startDate} → {risk.range.endDate}
            </span>
          )}
        </h2>
        {!risk ? (
          <div className="text-slate-400 text-sm">Loading…</div>
        ) : risk.notifications.length === 0 ? (
          <EmptyState title="No notifications" description="Nothing to report." />
        ) : (
          <div className="grid gap-3">
            {risk.notifications.map((n) => {
              const variant =
                n.severity === "positive" ? "success" : n.severity === "warning" ? "warning" : "neutral";
              return (
                <Card key={n.type} padding="md">
                  <CardBody className="p-0 flex items-start gap-4">
                    <Badge variant={variant}>{n.severity}</Badge>
                    <div>
                      <div className="font-medium text-slate-800 dark:text-slate-100">{n.title}</div>
                      <div className="text-sm text-slate-500 dark:text-slate-400 mt-1">{n.body}</div>
                      {n.deltaPct != null && (
                        <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">Change: {n.deltaPct > 0 ? "+" : ""}{n.deltaPct}%</div>
                      )}
                      {n.deltaValue != null && (
                        <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">Change: {n.deltaValue}</div>
                      )}
                    </div>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}