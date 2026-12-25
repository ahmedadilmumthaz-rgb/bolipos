"use client";

import { useCallback, useEffect, useState } from "react";
import { Award, Sparkles } from "lucide-react";

import { api } from "@/lib/api";
import { Card, CardHeader, CardTitle, CardBody, EmptyState, Skeleton, TableScroll, TableContainer, Table, THead, TBody, Tr, Th, Td } from "@/components/ui";
import { InsightCard, type Insight } from "./AiInsightsTab";

export interface LoyaltyInsightsResponse {
  generatedAt: string;
  range: { startDate: string; endDate: string; days: number };
  tiers: string[];
  insights: Insight[];
}

export default function LoyaltyTab({ startDate, endDate }: { startDate: string; endDate: string; outletQuery: string }) {
  const [data, setData] = useState<LoyaltyInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api
      .get<LoyaltyInsightsResponse>(`/ai-insights/loyalty?startDate=${startDate}&endDate=${endDate}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [startDate, endDate]);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-72 w-full" />;
  if (!data) return <EmptyState icon={<Sparkles className="w-8 h-8" />} title="No loyalty insights available" />;

  const warnings = data.insights.filter((i) => i.severity === "warning").length;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Tiers</p>
          <p className="text-2xl font-bold mt-0.5">{data.tiers.length}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Warnings</p>
          <p className="text-2xl font-bold mt-0.5 text-amber-600">{warnings}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Period</p>
          <p className="text-lg font-bold mt-0.5">{data.range.days} days</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{data.range.startDate} to {data.range.endDate}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Insights</p>
          <p className="text-2xl font-bold mt-0.5">{data.insights.length}</p>
        </div>
      </div>

      {data.insights.length === 0 ? (
        <EmptyState icon={<Award className="w-8 h-8" />} title="Nothing to report yet" description="No loyalty signals could be derived from this period's customer data." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {data.insights.map((insight) => (
            <InsightCard key={insight.id} insight={insight} />
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Loyalty signal methodology</CardTitle>
        </CardHeader>
        <CardBody>
          <TableContainer>
            <TableScroll>
              <Table>
                <THead>
                  <Tr><Th>Signal</Th><Th>Rule</Th></Tr>
                </THead>
                <TBody>
                  <Tr><Td>Nearing next tier</Td><Td>Customers within MVR 2,000 of the next tier&apos;s minSpend threshold.</Td></Tr>
                  <Tr><Td>VIP churn risk</Td><Td>Top-2-tier customers inactive past 2× their average visit interval and ≥21 days.</Td></Tr>
                  <Tr><Td>Upgrade pipeline</Td><Td>25% of flagged customers&apos; lifetime spend as potential recurring revenue.</Td></Tr>
                </TBody>
              </Table>
            </TableScroll>
          </TableContainer>
        </CardBody>
      </Card>
    </div>
  );
}