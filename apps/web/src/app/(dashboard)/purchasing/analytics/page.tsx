"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3, Star, TrendingUp, PackageCheck, RotateCcw, Clock, RefreshCw } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import {
  Card, CardHeader, CardTitle, CardBody, Badge, EmptyState, StatCard,
  Table, TableScroll, TableContainer, THead, TBody, Tr, Th, Td,
} from "@/components/ui";
import { BarChartCard, LineChartCard, HorizontalBarCard, ScatterChartCard } from "@/components/analytics/charts";

interface SupplierMetric {
  supplierId: string;
  supplierName: string;
  rating: number | null;
  isActive: boolean;
  spend: number;
  orderCount: number;
  leadTimeDays: number | null;
  fillRate: number | null;
  returnRate: number | null;
  score: number | null;
}

interface Analytics {
  summary: {
    totalSpend: number;
    avgLeadTimeDays: number | null;
    avgFillRate: number | null;
    avgReturnRate: number | null;
  };
  bySupplier: SupplierMetric[];
  monthlySpend: { month: string; spend: number }[];
}

type SortKey = "supplierName" | "rating" | "spend" | "leadTimeDays" | "fillRate" | "returnRate" | "score";

function fmtPct(v: number | null): string {
  return v === null ? "—" : `${v.toFixed(1)}%`;
}

export default function PurchasingAnalyticsPage() {
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [sortKey, setSortKey] = useState<SortKey>("spend");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  useEffect(() => {
    api
      .get<Analytics>("/purchasing/analytics")
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const list = [...data.bySupplier];
    list.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === "string" && typeof bv === "string") {
        return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      return sortDir === "asc" ? (av as number) - (bv as number) : (bv as number) - (av as number);
    });
    return list;
  }, [data, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir(sortDir === "asc" ? "desc" : "asc");
    } else {
      setSortKey(key);
      setSortDir(key === "supplierName" ? "asc" : "desc");
    }
  };

  const spendBySupplier = useMemo(
    () => (data ? data.bySupplier.map((s) => ({ name: s.supplierName, spend: s.spend })) : []),
    [data]
  );

  const scoreBySupplier = useMemo(
    () =>
      data
        ? data.bySupplier
            .filter((s) => s.score !== null)
            .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
            .map((s) => ({ name: s.supplierName, score: s.score ?? 0 }))
        : [],
    [data]
  );

  const fillVsReturn = useMemo(
    () =>
      data
        ? data.bySupplier
            .filter((s) => s.fillRate !== null && s.returnRate !== null)
            .map((s) => ({
              name: s.supplierName,
              fillRate: s.fillRate as number,
              returnRate: s.returnRate as number,
            }))
        : [],
    [data]
  );

  if (loading) return <p className="text-slate-500">Loading supplier analytics...</p>;
  if (!data) return <EmptyState title="No data" description="Could not load supplier analytics." />;

  const { summary } = data;

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Supplier Performance</h2>
        <Badge variant="primary">{data.bySupplier.length} suppliers</Badge>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard label="Total Spend" value={formatCurrency(summary.totalSpend)} variant="primary" icon={<BarChart3 className="w-5 h-5" />} />
        <StatCard label="Avg Lead Time" value={summary.avgLeadTimeDays === null ? "—" : `${summary.avgLeadTimeDays} days`} variant="info" icon={<Clock className="w-5 h-5" />} />
        <StatCard label="Avg Fill Rate" value={fmtPct(summary.avgFillRate)} variant="success" icon={<PackageCheck className="w-5 h-5" />} />
        <StatCard label="Avg Return Rate" value={fmtPct(summary.avgReturnRate)} variant="danger" icon={<RotateCcw className="w-5 h-5" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <BarChartCard title="Spend by Supplier" data={spendBySupplier} xKey="name" currency
          series={[{ key: "spend", name: "Spend" }]} color="#6366f1" />
        <LineChartCard title="Monthly Procurement Spend" data={data.monthlySpend} xKey="month" currency
          series={[{ key: "spend", name: "Spend", kind: "area" }]} color="#22c55e" />
        <HorizontalBarCard title="Supplier Score Comparison" data={scoreBySupplier} xKey="name" valueKey="score"
          color="#f59e0b" />
        <ScatterChartCard title="Fill Rate vs Return Rate" data={fillVsReturn}
          xKey="fillRate" yKey="returnRate" xName="Fill Rate" yName="Return Rate" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Supplier Details</CardTitle>
        </CardHeader>
        <CardBody>
          <TableContainer>
            <TableScroll>
              <Table>
                <THead>
                  <Tr>
                    <Th onClick={() => toggleSort("supplierName")} className="cursor-pointer">Supplier</Th>
                    <Th onClick={() => toggleSort("rating")} className="cursor-pointer">Rating</Th>
                    <Th onClick={() => toggleSort("spend")} className="cursor-pointer text-right">Spend</Th>
                    <Th onClick={() => toggleSort("leadTimeDays")} className="cursor-pointer text-right">Lead Time</Th>
                    <Th onClick={() => toggleSort("fillRate")} className="cursor-pointer text-right">Fill Rate</Th>
                    <Th onClick={() => toggleSort("returnRate")} className="cursor-pointer text-right">Return Rate</Th>
                    <Th onClick={() => toggleSort("score")} className="cursor-pointer text-right">Score</Th>
                  </Tr>
                </THead>
                <TBody>
                  {rows.map((s) => (
                    <Tr key={s.supplierId}>
                      <Td>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{s.supplierName}</span>
                          {!s.isActive && <Badge variant="danger">Inactive</Badge>}
                        </div>
                      </Td>
                      <Td>
                        {s.rating ? (
                          <span className="flex text-amber-400" aria-label={`${s.rating} stars`}>
                            {"★".repeat(s.rating)}<span className="text-slate-300">{"★".repeat(5 - s.rating)}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </Td>
                      <Td className="text-right font-medium">{formatCurrency(s.spend)}</Td>
                      <Td className="text-right text-slate-500">{s.leadTimeDays === null ? "—" : `${s.leadTimeDays} d`}</Td>
                      <Td className="text-right text-slate-500">{fmtPct(s.fillRate)}</Td>
                      <Td className="text-right text-slate-500">{fmtPct(s.returnRate)}</Td>
                      <Td className="text-right">
                        {s.score === null ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <Badge variant={s.score >= 80 ? "success" : s.score >= 60 ? "warning" : "danger"}>{s.score}/100</Badge>
                        )}
                      </Td>
                    </Tr>
                  ))}
                  {rows.length === 0 && (
                    <Tr><Td colSpan={7}><EmptyState icon={<TrendingUp className="w-8 h-8" />} title="No supplier activity yet" description="Create purchase orders to start tracking performance." /></Td></Tr>
                  )}
                </TBody>
              </Table>
            </TableScroll>
          </TableContainer>
        </CardBody>
      </Card>
    </div>
  );
}