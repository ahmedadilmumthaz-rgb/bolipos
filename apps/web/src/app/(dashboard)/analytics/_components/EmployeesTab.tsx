"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Download, Users, Wallet } from "lucide-react";

import { api } from "@/lib/api";
import { formatCurrency } from "@/lib/currency";
import { Card, CardHeader, CardTitle, CardBody, EmptyState, Skeleton, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td } from "@/components/ui";
import { exportCsv, type EmployeesResponse, type WaiterStat, type CashierStat, type KitchenStaffStat, type CleanerStat } from "./shared";
import { InsightCard, type Insight } from "./AiInsightsTab";

interface EmployeeInsightsResponse {
  generatedAt: string;
  range: { startDate: string; endDate: string; days: number };
  employees: { waiters: number; cashiers: number; kitchen: number; cleaners: number };
  insights: Insight[];
}

function EmployeeInsightsSection({ startDate, endDate, outletQuery }: { startDate: string; endDate: string; outletQuery: string }) {
  const [data, setData] = useState<EmployeeInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api
      .get<EmployeeInsightsResponse>(`/ai-insights/employees?startDate=${startDate}&endDate=${endDate}${outletQuery}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [startDate, endDate, outletQuery]);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-40 w-full" />;
  if (!data) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Employee Insights</CardTitle>
        <span className="text-xs text-slate-400">
          {data.employees.waiters} waiters · {data.employees.cashiers} cashiers · {data.employees.kitchen} kitchen · {data.employees.cleaners} cleaners
        </span>
      </CardHeader>
      <CardBody>
        {data.insights.length === 0 ? (
          <EmptyState icon={<Users className="w-8 h-8" />} title="No employee insights" description="Insights appear once employees have enough activity in this period." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {data.insights.map((insight) => (
              <InsightCard key={insight.id} insight={insight} />
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function WaitersTable({ waiters, outletQuery, onOpen }: { waiters: WaiterStat[]; outletQuery: string; onOpen: (w: WaiterStat) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);

  const toggle = (w: WaiterStat) => {
    if (open === w.id) { setOpen(null); setDetail(null); return; }
    setOpen(w.id);
    setDetail(null);
    api.get<any>(`/analytics/employees/${w.id}${outletQuery}`).then(setDetail).catch(() => {});
    onOpen(w);
  };

  return (
    <div className="divide-y divide-slate-100">
      {waiters.map((w) => (
        <div key={w.id}>
          <button onClick={() => toggle(w)} className="w-full grid grid-cols-7 md:grid-cols-12 gap-2 py-3 px-2 text-left hover:bg-slate-50 transition items-center">
            <div className="col-span-7 md:col-span-3 flex items-center gap-2 min-w-0">
              {open === w.id ? <ChevronDown className="w-4 h-4 text-slate-300 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-700 truncate">{w.name}</p>
                <p className="text-[11px] text-slate-400">{w.orders} orders · {w.tablesServed} tables</p>
              </div>
            </div>
            <div className="col-span-2 md:col-span-2 text-right">
              <p className="text-sm font-semibold text-slate-700">{formatCurrency(w.revenue)}</p>
              <p className="text-[11px] text-slate-400">revenue</p>
            </div>
            <div className="hidden md:block col-span-1 text-center">
              <p className="text-sm text-slate-600">{formatCurrency(w.avgBill)}</p>
              <p className="text-[11px] text-slate-400">avg bill</p>
            </div>
            <div className="hidden md:block col-span-1 text-center">
              <p className="text-sm text-slate-600">{w.avgTurnoverMin}</p>
              <p className="text-[11px] text-slate-400">min/table</p>
            </div>
            <div className="hidden lg:block col-span-1 text-center">
              <p className="text-sm text-slate-600">{formatCurrency(w.discounts)}</p>
              <p className="text-[11px] text-slate-400">discounts</p>
            </div>
            <div className="hidden lg:block col-span-1 text-center">
              <p className="text-sm text-slate-600">{formatCurrency(w.tips)}</p>
              <p className="text-[11px] text-slate-400">tips</p>
            </div>
            <div className="col-span-2 md:col-span-1 text-right">
              <p className="text-sm text-slate-600">{w.refunds + w.voids}</p>
              <p className="text-[11px] text-slate-400">r/v</p>
            </div>
          </button>
          {open === w.id && (
            <div className="px-4 pb-4 bg-slate-50 rounded-xl mx-1 mb-2">
              {!detail ? (
                <Skeleton className="h-24 w-full mt-2" />
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-3">
                  <div><p className="text-[11px] text-slate-400">Refunds</p><p className="text-sm font-semibold">{detail.summary.refunds}</p></div>
                  <div><p className="text-[11px] text-slate-400">Voids</p><p className="text-sm font-semibold">{detail.summary.voids}</p></div>
                  <div className="col-span-2 md:col-span-2">
                    <p className="text-[11px] text-slate-400 mb-1">Top dishes</p>
                    {detail.summary.topDishes.length === 0 ? <p className="text-sm text-slate-500">None</p> : (
                      <div className="flex flex-wrap gap-1.5">
                        {detail.summary.topDishes.map((d: any) => (
                          <span key={d.name} className="text-xs bg-white border border-slate-200 rounded-full px-2.5 py-0.5">{d.name} ×{d.qty}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export default function EmployeesTab({ startDate, endDate, outletQuery }: { startDate: string; endDate: string; outletQuery: string }) {
  const [data, setData] = useState<EmployeesResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<EmployeesResponse>(`/analytics/employees?startDate=${startDate}&endDate=${endDate}${outletQuery}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [startDate, endDate, outletQuery]);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-72 w-full" />;
  if (!data) return <EmptyState icon={<Users className="w-8 h-8" />} title="No employee data" />;

  const waiterTotal = data.waiters.reduce((s, w) => s + w.revenue, 0);
  const cashierTotal = data.cashiers.reduce((s, c) => s + c.revenue, 0);

  const renderCashiers = (cs: CashierStat[]) => (
    <TableContainer>
      <TableScroll>
        <Table>
          <THead>
            <Tr>
              <Th>Cashier</Th><Th>Sales</Th><Th>Revenue</Th><Th>Cash</Th><Th>Card</Th><Th>Credit</Th><Th>Shifts</Th><Th>Variance</Th><Th>Avg Shift</Th><Th>Avg Checkout</Th><Th>Refunds</Th><Th>Voids</Th>
            </Tr>
          </THead>
          <TBody>
            {cs.map((c) => (
              <Tr key={c.id}>
                <Td className="font-semibold text-slate-700">{c.name}</Td>
                <Td>{c.sales}</Td>
                <Td>{formatCurrency(c.revenue)}</Td>
                <Td>{c.cashSales}</Td>
                <Td>{c.cardSales}</Td>
                <Td>{c.creditSales}</Td>
                <Td>{c.shifts}</Td>
                <Td className={c.variance !== 0 ? "text-amber-600" : ""}>{formatCurrency(c.variance)}</Td>
                <Td>{c.avgShiftMin ? `${Math.round(c.avgShiftMin)} min` : "—"}</Td>
                <Td>{c.avgCheckoutMin ? `${Math.round(c.avgCheckoutMin)} min` : "—"}</Td>
                <Td>{c.refunds}</Td>
                <Td>{c.voids}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </TableScroll>
    </TableContainer>
  );

  const renderKitchen = (ks: KitchenStaffStat[]) => (
    <TableContainer>
      <TableScroll>
        <Table>
          <THead>
            <Tr>
              <Th>Staff</Th><Th>Orders</Th><Th>Served</Th><Th>Avg Prep</Th><Th>Delayed</Th><Th>Delay %</Th><Th>Avg Ticket</Th><Th>Busiest Hour</Th><Th>Slowest Dish</Th><Th>Fastest Dish</Th>
            </Tr>
          </THead>
          <TBody>
            {ks.map((k, i) => (
              <Tr key={i}>
                <Td className="font-semibold text-slate-700">{k.name}</Td>
                <Td>{k.orders}</Td>
                <Td>{k.served}</Td>
                <Td>{k.avgPrepMin} min</Td>
                <Td className={k.delayed > 0 ? "text-amber-600" : ""}>{k.delayed}</Td>
                <Td>{k.delayRate}%</Td>
                <Td>{k.avgTicketSize} items</Td>
                <Td>{k.busiestHour}</Td>
                <Td className="max-w-[120px] truncate">{k.slowestDish || "—"}</Td>
                <Td className="max-w-[120px] truncate">{k.fastestDish || "—"}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </TableScroll>
    </TableContainer>
  );

  const renderCleaners = (cs: CleanerStat[]) => (
    <TableContainer>
      <TableScroll>
        <Table>
          <THead>
            <Tr>
              <Th>Cleaner</Th><Th>Tasks Done</Th><Th>Open</Th><Th>Overdue</Th><Th>Avg Cleaning</Th><Th>Tables Cleaned</Th>
            </Tr>
          </THead>
          <TBody>
            {cs.map((c, i) => (
              <Tr key={i}>
                <Td className="font-semibold text-slate-700">{c.name}</Td>
                <Td>{c.tasksCompleted}</Td>
                <Td>{c.openTasks}</Td>
                <Td className={c.overdue > 0 ? "text-amber-600" : ""}>{c.overdue}</Td>
                <Td>{c.avgCleaningMin ? `${Math.round(c.avgCleaningMin)} min` : "—"}</Td>
                <Td>{c.tablesCleaned}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </TableScroll>
    </TableContainer>
  );

  return (
    <div className="space-y-8">
      <EmployeeInsightsSection startDate={startDate} endDate={endDate} outletQuery={outletQuery} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-5 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Waiter Revenue</p>
          <p className="text-2xl font-bold mt-1">{formatCurrency(waiterTotal)}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{data.waiters.length} waiters</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-5 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Cashier Revenue</p>
          <p className="text-2xl font-bold mt-1">{formatCurrency(cashierTotal)}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{data.cashiers.length} cashiers</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-5 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Kitchen Orders</p>
          <p className="text-2xl font-bold mt-1">{data.kitchen.reduce((s, k) => s + k.orders, 0)}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{data.kitchen.length} staff</p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-800 p-5 shadow-sm border border-slate-100">
          <p className="text-xs text-slate-500 font-medium">Cleaning Tasks</p>
          <p className="text-2xl font-bold mt-1">{data.cleaners.reduce((s, c) => s + c.tasksCompleted, 0)}</p>
          <p className="text-[11px] text-slate-400 mt-0.5">{data.cleaners.reduce((s, c) => s + c.overdue, 0)} overdue</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Waiter Performance</CardTitle>
          <button
            onClick={() => exportCsv("waiters.csv", [
              { key: "name", label: "Name" }, { key: "orders", label: "Orders" }, { key: "tablesServed", label: "Tables" },
              { key: "revenue", label: "Revenue" }, { key: "avgBill", label: "Avg Bill" }, { key: "avgTurnoverMin", label: "Avg Table Min" },
              { key: "avgServiceMin", label: "Avg Service Min" },
              { key: "discounts", label: "Discounts" }, { key: "tips", label: "Tips" }, { key: "refunds", label: "Refunds" }, { key: "voids", label: "Voids" },
            ], data.waiters)}
            className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </CardHeader>
        <CardBody>
          {data.waiters.length === 0 ? (
            <EmptyState icon={<Users className="w-8 h-8" />} title="No waiters" description="Assign sales to waiters to track performance." />
          ) : (
            <WaitersTable waiters={data.waiters} outletQuery={outletQuery} onOpen={() => {}} />
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cashier Performance</CardTitle>
          <button
            onClick={() => exportCsv("cashiers.csv", [
              { key: "name", label: "Name" }, { key: "sales", label: "Sales" }, { key: "revenue", label: "Revenue" },
              { key: "cashSales", label: "Cash" }, { key: "cardSales", label: "Card" }, { key: "creditSales", label: "Credit" },
              { key: "shifts", label: "Shifts" }, { key: "variance", label: "Variance" }, { key: "avgShiftMin", label: "Avg Shift Min" },
              { key: "avgCheckoutMin", label: "Avg Checkout Min" },
            ], data.cashiers)}
            className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </CardHeader>
        <CardBody>
          {data.cashiers.length === 0 ? (
            <EmptyState icon={<Wallet className="w-8 h-8" />} title="No cashiers" description="No register activity in this period." />
          ) : renderCashiers(data.cashiers)}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Kitchen Staff Performance</CardTitle>
        </CardHeader>
        <CardBody>
          {data.kitchen.length === 0 ? (
            <EmptyState icon={<Users className="w-8 h-8" />} title="No kitchen staff" description="Kitchen orders must be assigned to staff." />
          ) : renderKitchen(data.kitchen)}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Cleaner Performance</CardTitle>
        </CardHeader>
        <CardBody>
          {data.cleaners.length === 0 ? (
            <EmptyState icon={<Users className="w-8 h-8" />} title="No cleaning tasks" description="Cleaning assignments will appear here." />
          ) : renderCleaners(data.cleaners)}
        </CardBody>
      </Card>
    </div>
  );
}
