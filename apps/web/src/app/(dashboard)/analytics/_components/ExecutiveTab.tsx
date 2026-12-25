"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChefHat, Coins, CreditCard, Download, Package, ReceiptText, TrendingUp, Trophy, Users, Wallet } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { Card, CardHeader, CardTitle, CardBody, EmptyState, Skeleton, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td } from "@/components/ui";
import { exportCsv, type ExecutiveResponse } from "./shared";

function Delta({ d }: { d: number | null }) {
  if (d == null) return <span className="text-xs text-slate-400">no prior period</span>;
  const up = d >= 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${up ? "text-emerald-600" : "text-red-600"}`}>
      {up ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
      {Math.abs(d)}% vs prior
    </span>
  );
}

function MoneyCard({ label, value, delta, icon, tone }: { label: string; value: string; delta?: number | null; icon: React.ReactNode; tone: "default" | "success" | "warning" | "danger" | "primary" | "info" }) {
  return (
    <div className={`rounded-2xl p-5 card-shadow ${tone === "default" ? "bg-white dark:bg-slate-800" : tone === "success" ? "bg-green-50 dark:bg-green-950/40" : tone === "warning" ? "bg-amber-50 dark:bg-amber-950/40" : tone === "danger" ? "bg-red-50 dark:bg-red-950/40" : tone === "info" ? "bg-blue-50 dark:bg-blue-950/40" : "bg-sales-light dark:bg-sales/20"}`}>
      <div className="flex items-center justify-between mb-3">
        <p className="label">{label}</p>
        <div className="w-9 h-9 rounded-lg bg-white/70 dark:bg-slate-800/60 flex items-center justify-center text-slate-600 dark:text-slate-300">{icon}</div>
      </div>
      <p className="text-2xl font-bold text-slate-800 dark:text-slate-100">{value}</p>
      <div className="mt-1.5">{delta != null ? <Delta d={delta} /> : null}</div>
    </div>
  );
}

export default function ExecutiveTab({ startDate, endDate, outletQuery }: { startDate: string; endDate: string; outletQuery: string }) {
  const [data, setData] = useState<ExecutiveResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<ExecutiveResponse>(`/analytics/executive?startDate=${startDate}&endDate=${endDate}${outletQuery}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [startDate, endDate, outletQuery]);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-72 w-full" />;
  if (!data) return <EmptyState icon={<TrendingUp className="w-8 h-8" />} title="No executive data" />;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <MoneyCard label="Revenue" value={formatCurrency(data.revenue.current)} delta={data.revenue.deltaPct} icon={<Wallet className="w-4 h-4" />} tone="primary" />
        <MoneyCard label="Gross Profit" value={formatCurrency(data.grossProfit.current)} delta={data.grossProfit.deltaPct} icon={<Coins className="w-4 h-4" />} tone="success" />
        <MoneyCard label="Expenses" value={formatCurrency(data.expenses.current)} delta={data.expenses.deltaPct} icon={<ReceiptText className="w-4 h-4" />} tone="warning" />
        <MoneyCard label="Net Profit" value={formatCurrency(data.netProfit.current)} delta={data.netProfit.deltaPct} icon={<TrendingUp className="w-4 h-4" />} tone={data.netProfit.current < 0 ? "danger" : "info"} />
        <MoneyCard label="Outstanding Credit" value={formatCurrency(data.outstandingCredit)} icon={<CreditCard className="w-4 h-4" />} tone={data.outstandingCredit > 0 ? "danger" : "default"} />
        <MoneyCard label="Inventory Value" value={formatCurrency(data.inventoryValue)} icon={<Package className="w-4 h-4" />} tone="default" />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Refunds</p><p className="text-lg font-bold mt-0.5">{formatCurrency(data.refunds.current)}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Tax</p><p className="text-lg font-bold mt-0.5">{formatCurrency(data.tax)}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Discounts</p><p className="text-lg font-bold mt-0.5">{formatCurrency(data.discount)}</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-4 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Customers</p>
          <p className="text-lg font-bold mt-0.5">{data.customers.new} new</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{data.customers.returning} returning · {data.customers.repeatRate}% repeat</p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Top Products</CardTitle>
            <button
              onClick={() => exportCsv("top-products.csv", [
                { key: "name", label: "Product" }, { key: "qty", label: "Qty" }, { key: "revenue", label: "Revenue" },
              ], data.topProducts)}
              className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center gap-1">
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </CardHeader>
          <CardBody>
            {data.topProducts.length === 0 ? (
              <EmptyState icon={<Package className="w-8 h-8" />} title="No product sales in period" />
            ) : (
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead>
                      <Tr><Th>#</Th><Th>Product</Th><Th>Qty</Th><Th>Revenue</Th></Tr>
                    </THead>
                    <TBody>
                      {data.topProducts.map((p, i) => (
                        <Tr key={p.name}>
                          <Td className="text-slate-400">{i + 1}</Td>
                          <Td className="font-semibold text-slate-700">{p.name}</Td>
                          <Td>{p.qty}</Td>
                          <Td>{formatCurrency(p.revenue)}</Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Slow Products</CardTitle>
          </CardHeader>
          <CardBody>
            {data.slowProducts.length === 0 ? (
              <EmptyState icon={<Package className="w-8 h-8" />} title="No slow-moving stock" />
            ) : (
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead>
                      <Tr><Th>#</Th><Th>Product</Th><Th>Sold</Th><Th>In Stock</Th></Tr>
                    </THead>
                    <TBody>
                      {data.slowProducts.map((p, i) => (
                        <Tr key={p.name}>
                          <Td className="text-slate-400">{i + 1}</Td>
                          <Td className="font-semibold text-slate-700">{p.name}</Td>
                          <Td>{p.qty}</Td>
                          <Td>{p.stock}</Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Best Waiters</CardTitle>
          </CardHeader>
          <CardBody>
            {data.bestWaiters.length === 0 ? (
              <EmptyState icon={<Trophy className="w-8 h-8" />} title="No waiter sales" />
            ) : (
              <div className="divide-y divide-slate-100">
                {data.bestWaiters.map((w, i) => (
                  <div key={w.id} className="flex items-center gap-3 py-2.5">
                    <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${i === 0 ? "bg-amber-100 text-amber-700" : i === 1 ? "bg-slate-200 text-slate-600" : i === 2 ? "bg-orange-100 text-orange-700" : "bg-slate-100 text-slate-400"}`}>
                      {i + 1}
                    </span>
                    <p className="flex-1 text-sm font-semibold text-slate-700 truncate">{w.name}</p>
                    <p className="text-sm text-slate-500">{w.orders} orders</p>
                    <p className="text-sm font-bold text-slate-800 w-20 text-right">{formatCurrency(w.revenue)}</p>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Kitchen Performance</CardTitle>
          </CardHeader>
          <CardBody>
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-700/40 p-4">
                <p className="text-xs text-slate-500 font-medium">Orders Served</p>
                <p className="text-2xl font-bold mt-1">{data.kitchen.served}<span className="text-sm font-medium text-slate-400"> / {data.kitchen.total}</span></p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-700/40 p-4">
                <p className="text-xs text-slate-500 font-medium">Avg Prep Time</p>
                <p className="text-2xl font-bold mt-1">{data.kitchen.avgPrepMin}<span className="text-sm font-medium text-slate-400"> min</span></p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-700/40 p-4">
                <p className="text-xs text-slate-500 font-medium">Delay Rate</p>
                <p className={`text-2xl font-bold mt-1 ${data.kitchen.delayRate > 15 ? "text-red-600" : "text-slate-800"}`}>{data.kitchen.delayRate}%</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-700/40 p-4">
                <p className="text-xs text-slate-500 font-medium">Completion Rate</p>
                <p className="text-2xl font-bold mt-1 text-emerald-600">{data.kitchen.completionRate}%</p>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Expenses by Category</CardTitle>
          </CardHeader>
          <CardBody>
            {Object.keys(data.expenses.byCategory).length === 0 ? (
              <EmptyState icon={<ReceiptText className="w-8 h-8" />} title="No expenses recorded" />
            ) : (
              <TableContainer>
                <TableScroll>
                  <Table>
                    <THead><Tr><Th>Category</Th><Th>Amount</Th></Tr></THead>
                    <TBody>
                      {Object.entries(data.expenses.byCategory)
                        .sort((a, b) => b[1] - a[1])
                        .map(([cat, amt]) => (
                          <Tr key={cat}>
                            <Td className="capitalize font-semibold text-slate-700">{cat}</Td>
                            <Td>{formatCurrency(amt)}</Td>
                          </Tr>
                        ))}
                    </TBody>
                  </Table>
                </TableScroll>
              </TableContainer>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="flex items-center gap-2 text-xs text-slate-400">
        <ChefHat className="w-4 h-4" /> <Users className="w-4 h-4" />
        <span>Period: {data.range.startDate} → {data.range.endDate} · Executive overview with previous-period comparison</span>
      </div>
    </div>
  );
}
