"use client";

import { useCallback, useEffect, useState } from "react";
import { BadgePercent, Download, ShieldAlert, UserPlus, Users, Wallet } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { StatCard, Card, CardHeader, CardTitle, CardBody, EmptyState, Skeleton, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td } from "@/components/ui";
import { HorizontalBarCard } from "@/components/analytics/charts";
import { exportCsv, type CustomersResponse } from "./shared";

export default function CustomersTab({ startDate, endDate, outletQuery }: { startDate: string; endDate: string; outletQuery: string }) {
  const [data, setData] = useState<CustomersResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<CustomersResponse>(`/analytics/customers?startDate=${startDate}&endDate=${endDate}${outletQuery}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [startDate, endDate, outletQuery]);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-72 w-full" />;
  if (!data) return <EmptyState icon={<Users className="w-8 h-8" />} title="No customer data" />;

  const s = data.summary;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Total Customers" value={s.totalCustomers} icon={<Users className="w-5 h-5" />} />
        <StatCard label="New (period)" value={s.newCustomers} icon={<UserPlus className="w-5 h-5" />} variant="success" />
        <StatCard label="Returning" value={s.returning} icon={<Users className="w-5 h-5" />} />
        <StatCard label="Repeat Rate" value={`${s.repeatRate}%`} icon={<BadgePercent className="w-5 h-5" />} />
        <StatCard label="Avg Lifetime Value" value={formatCurrency(s.averageLifetimeValue)} icon={<Wallet className="w-5 h-5" />} />
        <StatCard label="Credit Outstanding" value={formatCurrency(s.creditOutstanding)} icon={<Wallet className="w-5 h-5" />} variant={s.creditOutstanding > 0 ? "warning" : "default"} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <HorizontalBarCard title="Top Customers by Revenue" data={data.topCustomers.map((c) => ({ name: c.name, value: c.revenue }))}
          xKey="name" valueKey="value" currency height={280} />
        <Card>
          <CardHeader>
            <CardTitle>Loyalty Activity</CardTitle>
          </CardHeader>
          <CardBody>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-indigo-50 py-4"><p className="text-2xl font-bold text-indigo-700">{s.pointsEarned}</p><p className="text-xs text-slate-500">Points Earned</p></div>
              <div className="rounded-xl bg-amber-50 py-4"><p className="text-2xl font-bold text-amber-700">{s.pointsRedeemed}</p><p className="text-xs text-slate-500">Points Redeemed</p></div>
              <div className="rounded-xl bg-slate-50 py-4"><p className="text-2xl font-bold text-slate-700">{s.redeems}</p><p className="text-xs text-slate-500">Redemptions</p></div>
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Top Customers</CardTitle>
          <button
            onClick={() => exportCsv("top-customers.csv", [
              { key: "name", label: "Name" }, { key: "phone", label: "Phone" }, { key: "orders", label: "Orders" },
              { key: "revenue", label: "Revenue" }, { key: "avg", label: "Avg Order" },
            ], data.topCustomers)}
            className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </CardHeader>
        <CardBody>
          {data.topCustomers.length === 0 ? (
            <EmptyState icon={<Users className="w-8 h-8" />} title="No customer sales" description="Customers appear once they have sales." />
          ) : (
            <TableContainer>
              <TableScroll>
                <Table>
                  <THead>
                    <Tr>
                      <Th>Customer</Th><Th>Phone</Th><Th>Orders</Th><Th>Revenue</Th><Th>Avg Order</Th>
                    </Tr>
                  </THead>
                  <TBody>
                    {data.topCustomers.map((c) => (
                      <Tr key={c.id}>
                        <Td className="font-semibold text-slate-700">{c.name}</Td>
                        <Td className="text-slate-500">{c.phone || "—"}</Td>
                        <Td>{c.orders}</Td>
                        <Td>{formatCurrency(c.revenue)}</Td>
                        <Td>{formatCurrency(c.avg)}</Td>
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
          <CardTitle>Most Frequent</CardTitle>
        </CardHeader>
        <CardBody>
          {data.mostFrequent.length === 0 ? (
            <EmptyState icon={<Users className="w-8 h-8" />} title="No frequent customers" />
          ) : (
            <TableContainer>
              <TableScroll>
                <Table>
                  <THead>
                    <Tr>
                      <Th>Customer</Th><Th>Orders</Th><Th>Revenue</Th>
                    </Tr>
                  </THead>
                  <TBody>
                    {data.mostFrequent.map((c) => (
                      <Tr key={c.id}>
                        <Td className="font-semibold text-slate-700">{c.name}</Td>
                        <Td>{c.orders}</Td>
                        <Td>{formatCurrency(c.revenue)}</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              </TableScroll>
            </TableContainer>
          )}
        </CardBody>
      </Card>

      {data.customersAtRisk.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Customers At Risk</CardTitle>
            <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1"><ShieldAlert className="w-3 h-3" /> no purchase in 30+ days</p>
          </CardHeader>
          <CardBody>
            <ul className="divide-y divide-slate-100">
              {data.customersAtRisk.map((c) => (
                <li key={c.id} className="py-2.5 flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-700">{c.name}</p>
                  <p className="text-xs text-slate-400">last purchase {new Date(c.lastPurchase).toLocaleDateString()}</p>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
