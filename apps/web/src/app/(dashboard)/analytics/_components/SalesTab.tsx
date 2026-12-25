"use client";

import { useCallback, useEffect, useState } from "react";
import { Banknote, Download, Percent, ReceiptText, RotateCcw, TrendingUp, Wallet } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { StatCard, Card, CardHeader, CardTitle, CardBody, EmptyState, Skeleton, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td } from "@/components/ui";
import { LineChartCard, BarChartCard, DonutChartCard, HorizontalBarCard } from "@/components/analytics/charts";
import { exportCsv, type SalesResponse } from "./shared";

export default function SalesTab({ startDate, endDate, outletQuery }: { startDate: string; endDate: string; outletQuery: string }) {
  const [data, setData] = useState<SalesResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<SalesResponse>(`/analytics/sales?startDate=${startDate}&endDate=${endDate}${outletQuery}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [startDate, endDate, outletQuery]);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-72 w-full" />;
  if (!data) return <EmptyState icon={<TrendingUp className="w-8 h-8" />} title="No sales data" />;

  const s = data.summary;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Revenue" value={formatCurrency(s.revenue)} icon={<Wallet className="w-5 h-5" />} variant="primary" />
        <StatCard label="Credit" value={formatCurrency(s.credit)} icon={<Wallet className="w-5 h-5" />} />
        <StatCard label="Orders" value={s.orders} icon={<ReceiptText className="w-5 h-5" />} />
        <StatCard label="Avg Order" value={formatCurrency(s.avgOrder)} icon={<TrendingUp className="w-5 h-5" />} />
        <StatCard label="Discounts" value={formatCurrency(s.discount)} icon={<Percent className="w-5 h-5" />} />
        <StatCard label="Refunds" value={formatCurrency(s.refunds)} icon={<RotateCcw className="w-5 h-5" />} variant={s.refunds > 0 ? "warning" : "default"} />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Tax Collected</p><p className="text-lg font-bold mt-0.5">{formatCurrency(s.tax)}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Refund Transactions</p><p className="text-lg font-bold mt-0.5">{s.refundTransactions}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Voided Sales</p><p className="text-lg font-bold mt-0.5">{s.voided}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Refunded Items</p><p className="text-lg font-bold mt-0.5">{s.refundedItems}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <LineChartCard title="Revenue Trend" subtitle="Revenue vs credit per day"
          data={data.revenueByDay} xKey="date"
          series={[
            { key: "revenue", name: "Revenue", color: "#6366f1" },
            { key: "credit", name: "Credit", color: "#f59e0b" },
          ]} currency height={280} />
        <BarChartCard title="Sales by Hour" subtitle="Orders and revenue per hour"
          data={data.revenueByHour} xKey="label"
          series={[
            { key: "orders", name: "Orders", color: "#6366f1" },
            { key: "revenue", name: "Revenue", color: "#f59e0b" },
          ]} height={280} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <DonutChartCard title="Revenue by Category" data={data.salesByCategory} currency height={280} />
        <DonutChartCard title="Revenue by Payment Method" data={data.salesByMethod.map((m) => ({ name: m.method, value: m.revenue }))} currency height={280} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sales by Category</CardTitle>
          <button
            onClick={() => exportCsv("sales-categories.csv", [
              { key: "name", label: "Category" }, { key: "revenue", label: "Revenue" },
            ], data.salesByCategory)}
            className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </CardHeader>
        <CardBody>
          {data.salesByCategory.length === 0 ? (
            <EmptyState icon={<Banknote className="w-8 h-8" />} title="No category data" />
          ) : (
            <TableContainer>
              <TableScroll>
                <Table>
                  <THead>
                    <Tr>
                      <Th>Category</Th><Th>Revenue</Th><Th>Share</Th>
                    </Tr>
                  </THead>
                  <TBody>
                    {data.salesByCategory.map((c) => {
                      const total = data.salesByCategory.reduce((sum, x) => sum + x.revenue, 0) || 1;
                      return (
                        <Tr key={c.name}>
                          <Td className="font-semibold text-slate-700">{c.name}</Td>
                          <Td>{formatCurrency(c.revenue)}</Td>
                          <Td>
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-24 bg-slate-100 rounded-full overflow-hidden">
                                <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${(c.revenue / total) * 100}%` }} />
                              </div>
                              <span className="text-xs text-slate-400">{Math.round((c.revenue / total) * 100)}%</span>
                            </div>
                          </Td>
                        </Tr>
                      );
                    })}
                  </TBody>
                </Table>
              </TableScroll>
            </TableContainer>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
