"use client";

import { useCallback, useEffect, useState } from "react";
import { Sparkles, Truck } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { Card, CardHeader, CardTitle, CardBody, EmptyState, Skeleton, TableScroll, TableContainer, Table, THead, TBody, Tr, Th, Td } from "@/components/ui";
import { InsightCard, type Insight } from "./AiInsightsTab";

export interface PurchasingInsightsResponse {
  generatedAt: string;
  range: { startDate: string; endDate: string; days: number };
  suppliers: number;
  totalSpend: number;
  insights: Insight[];
}

export default function PurchasingTab({ startDate, endDate, outletQuery }: { startDate: string; endDate: string; outletQuery: string }) {
  const [data, setData] = useState<PurchasingInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api
      .get<PurchasingInsightsResponse>(`/ai-insights/purchasing?startDate=${startDate}&endDate=${endDate}${outletQuery}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [startDate, endDate, outletQuery]);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-72 w-full" />;
  if (!data) return <EmptyState icon={<Sparkles className="w-8 h-8" />} title="No supplier insights available" />;

  const warnings = data.insights.filter((i) => i.severity === "warning").length;
  const credits = data.insights.find((i) => i.type === "credit_recovery")?.metrics?.[0]?.value;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Suppliers</p>
          <p className="text-2xl font-bold mt-0.5">{data.suppliers}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Total spend (period)</p>
          <p className="text-2xl font-bold mt-0.5">{formatCurrency(data.totalSpend)}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Warnings</p>
          <p className="text-2xl font-bold mt-0.5 text-amber-600">{warnings}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Credits available</p>
          <p className="text-2xl font-bold mt-0.5">{credits ?? "—"}</p>
        </div>
      </div>

      {data.insights.length === 0 ? (
        <EmptyState icon={<Truck className="w-8 h-8" />} title="Nothing to report yet" description="No supplier signals could be derived from this period's purchase data." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {data.insights.map((insight) => (
            <InsightCard key={insight.id} insight={insight} />
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Supplier signal methodology</CardTitle>
        </CardHeader>
        <CardBody>
          <TableContainer>
            <TableScroll>
              <Table>
                <THead>
                  <Tr><Th>Signal</Th><Th>Rule</Th></Tr>
                </THead>
                <TBody>
                  <Tr><Td>Supplier risk score</Td><Td>Weighted score per supplier from delivery lead time, order fill rate and return rate; 45+ is elevated, 60+ is critical.</Td></Tr>
                  <Tr><Td>Price increase</Td><Td>Average unit cost this period vs the prior equal-length period; rises of 10%+ are flagged with projected annual impact.</Td></Tr>
                  <Tr><Td>Dependence risk</Td><Td>Suppliers that are the sole source (on record) for 3+ products.</Td></Tr>
                  <Tr><Td>Reorder intelligence</Td><Td>Days left = current stock ÷ daily net sales (net of refunds); restock alerts when within 7 days (CRITICAL ≤3d).</Td></Tr>
                  <Tr><Td>Supplier ranking</Td><Td>Score = 40% fill rate + 30% lead time + 20% return rate + 10% manual rating.</Td></Tr>
                  <Tr><Td>Credit recovery</Td><Td>Pending supplier credit notes net of already-applied amounts; older than 60 days is flagged.</Td></Tr>
                  <Tr><Td>Spend concentration</Td><Td>Share of total spend held by the top-3 suppliers; 60%+ is a concentration warning.</Td></Tr>
                </TBody>
              </Table>
            </TableScroll>
          </TableContainer>
        </CardBody>
      </Card>
    </div>
  );
}