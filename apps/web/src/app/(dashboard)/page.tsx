"use client";

import { useEffect, useState, useCallback, type ReactNode } from "react";
import { Banknote, Calendar, Flame, Package, ReceiptText, ShoppingCart, TriangleAlert, Users } from "lucide-react";

import {api, cachedGet} from "@/lib/api";
import {useSocketEvent} from "@/lib/socket";
import Link from "next/link";
import {formatCurrency} from "@/lib/currency";
import { Card, PageHeader, StatCard } from "@/components/ui";

interface DashboardStats {
  totalSales: number;
  ordersToday: number;
  completedOrdersToday: number;
  outOfStockCount: number;
  lowStockCount: number;
  expiringCount: number;
  todaySales: number;
  yesterdaySales: number;
  todayVsYesterday: number;
  monthSales: number;
  lastMonthSales: number;
  monthVsLastMonth: number;
  ytdSales: number;
  salesTargets: { daily: number; monthly: number };
}

interface ReportData {
  dailyTotals: { date: string; revenue: number; credit: number }[];
  totalRevenue: number;
  totalCredit: number;
  totalOrders: number;
}

interface RecentSale {
  id: string;
  total: number;
  paymentMethod: string;
  customer?: { name: string } | null;
  createdAt: string;
  items: { productName: string; quantity: number }[];
}

const cur = (s: number) => formatCurrency(s);

const modeWidgets: Record<string, { icon: ReactNode; label: string; get: (s: DashboardStats) => string; link?: string; alert?: boolean }[]> = {
  retail: [
    { icon: <Banknote className="w-5 h-5" />, label: "Total Revenue", get: (s) => cur(s.totalSales) },
    { icon: <ReceiptText className="w-5 h-5" />, label: "Orders Today", get: (s) => `${s.ordersToday}` },
    { icon: <Package className="w-5 h-5" />, label: "Out of Stock", get: (s) => `${s.outOfStockCount}`, link: "/stock-alerts", alert: true },
    { icon: <TriangleAlert className="w-5 h-5" />, label: "Low Stock", get: (s) => `${s.lowStockCount}`, link: "/stock-alerts", alert: true },
    { icon: <Calendar className="w-5 h-5" />, label: "Expiring Soon", get: (s) => `${s.expiringCount}`, link: "/inventory?tab=expiring", alert: true },
    { icon: <Flame className="w-5 h-5" />, label: "Avg Order", get: (s) => s.ordersToday > 0 ? cur(s.totalSales / s.ordersToday) : "—" },
  ],
  restaurant: [
    { icon: <ReceiptText className="w-5 h-5" />, label: "Orders Today", get: (s) => `${s.ordersToday}` },
    { icon: <Banknote className="w-5 h-5" />, label: "Total Revenue", get: (s) => cur(s.totalSales) },
    { icon: <Flame className="w-5 h-5" />, label: "Avg Order", get: (s) => s.ordersToday > 0 ? cur(s.totalSales / s.ordersToday) : "—" },
    { icon: <Package className="w-5 h-5" />, label: "Out of Stock", get: (s) => `${s.outOfStockCount}`, link: "/stock-alerts", alert: true },
    { icon: <TriangleAlert className="w-5 h-5" />, label: "Low Stock", get: (s) => `${s.lowStockCount}`, link: "/stock-alerts", alert: true },
    { icon: <Calendar className="w-5 h-5" />, label: "Expiring Soon", get: (s) => `${s.expiringCount}`, link: "/inventory?tab=expiring", alert: true },
  ],
  cafe: [
    { icon: <Banknote className="w-5 h-5" />, label: "Total Revenue", get: (s) => cur(s.totalSales) },
    { icon: <ReceiptText className="w-5 h-5" />, label: "Orders Today", get: (s) => `${s.ordersToday}` },
    { icon: <Flame className="w-5 h-5" />, label: "Avg Order", get: (s) => s.ordersToday > 0 ? cur(s.totalSales / s.ordersToday) : "—" },
    { icon: <Package className="w-5 h-5" />, label: "Out of Stock", get: (s) => `${s.outOfStockCount}`, link: "/stock-alerts", alert: true },
    { icon: <TriangleAlert className="w-5 h-5" />, label: "Low Stock", get: (s) => `${s.lowStockCount}`, link: "/stock-alerts", alert: true },
    { icon: <Calendar className="w-5 h-5" />, label: "Expiring Soon", get: (s) => `${s.expiringCount}`, link: "/inventory?tab=expiring", alert: true },
  ],
};

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats>({ totalSales: 0, ordersToday: 0, completedOrdersToday: 0, outOfStockCount: 0, lowStockCount: 0, expiringCount: 0, todaySales: 0, yesterdaySales: 0, todayVsYesterday: 0, monthSales: 0, lastMonthSales: 0, monthVsLastMonth: 0, ytdSales: 0, salesTargets: { daily: 0, monthly: 0 } });
  const [report, setReport] = useState<ReportData | null>(null);
  const [recentSales, setRecentSales] = useState<RecentSale[]>([]);
  const [expenses, setExpenses] = useState<{ total: number; count: number }>({ total: 0, count: 0 });
  const [pendingVerifications, setPendingVerifications] = useState(0);
  const [todaySummary, setTodaySummary] = useState({ revenue: 0, orders: 0, expenses: 0 });
  const [businessMode, setBusinessMode] = useState("retail");

  const refresh = useCallback(() => {
    const today = new Date();
    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    const start = sevenDaysAgo.toISOString().slice(0, 10);
    const end = today.toISOString().slice(0, 10);
    const todayStr = today.toISOString().slice(0, 10);
    const outletId = typeof window !== "undefined" ? localStorage.getItem("currentOutletId") : null;
    const oParam = outletId ? `&outletId=${outletId}` : "";

    Promise.all([
      api.get<DashboardStats>(`/sales/dashboard${oParam ? `?outletId=${outletId}` : ""}`),
      api.get<ReportData>(`/sales/report?startDate=${start}&endDate=${end}${oParam}`),
      api.get<RecentSale[]>("/sales"),
      cachedGet<any>("/settings").then((s) => setBusinessMode(s.businessMode)).catch(() => {}),
      api.get<any>("/expenses/summary").catch(() => ({ total: 0, count: 0 })),
      api.get<any[]>("/sales?status=pending_verification").catch(() => []),
      api.get<ReportData>(`/sales/report?startDate=${todayStr}&endDate=${todayStr}${oParam}`).catch(() => ({ totalRevenue: 0, totalOrders: 0 } as any)),
      api.get<any>(`/expenses/summary?from=${todayStr}&to=${todayStr}${oParam}`).catch(() => ({ total: 0 })),
    ]).then(([s, r, sales, _, exp, pv, tSales, tExp]) => {
      setStats(s);
      setReport(r);
      setRecentSales(sales.slice(0, 5));
      setExpenses(exp);
      setPendingVerifications(pv.length);
      setTodaySummary({ revenue: tSales?.totalRevenue || 0, orders: tSales?.totalOrders || 0, expenses: tExp?.total || 0 });
    }).catch(() => {});
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  useSocketEvent("sale:created", refresh);

  const maxTotal = report?.dailyTotals?.length
    ? Math.max(...report.dailyTotals.map((d) => d.revenue + d.credit), 1)
    : 1;

  const fallback = modeWidgets.retail;
  const widgets = (modeWidgets[businessMode] ?? fallback)!;

  return (
    <>
      <PageHeader title="Dashboard" />
      {/* Stat Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {widgets.map((w) => {
          const content = (
            <StatCard
              variant="default"
              className={w.alert && Number(w.get(stats)) > 0 ? "ring-2 ring-alert/30 p-5" : "p-5"}
              label={w.label}
              value={
                <span className="flex items-center justify-between gap-2">
                  {w.get(stats)}
                  <span className="text-2xl font-normal">{w.icon}</span>
                </span>
              }
              valueClassName={w.alert && Number(w.get(stats)) > 0 ? "text-alert" : ""}
            />
          );
          return w.link && Number(w.get(stats)) > 0 ? <Link key={w.label} href={w.link}>{content}</Link> : <div key={w.label}>{content}</div>;
        })}
      </section>

      {/* Sales Targets */}
      {(stats.salesTargets.daily > 0 || stats.salesTargets.monthly > 0) && (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {stats.salesTargets.daily > 0 && (
            <Card className="p-4 lg:p-5">
              <div className="flex items-center justify-between mb-1 lg:mb-2">
                <p className="text-xs text-slate-500 font-medium lg:text-sm dark:text-slate-400">Daily Target</p>
                <p className="text-xs text-slate-400 dark:text-slate-500">{formatCurrency(stats.todaySales)} / {formatCurrency(stats.salesTargets.daily)}</p>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden lg:h-3 dark:bg-slate-700/60">
                <div className={`h-full rounded-full transition-all ${stats.todaySales >= stats.salesTargets.daily ? "bg-green-500" : "bg-sales"}`}
                  style={{ width: `${Math.min((stats.todaySales / stats.salesTargets.daily) * 100, 100)}%` }} />
              </div>
            </Card>
          )}
          {stats.salesTargets.monthly > 0 && (
            <Card className="p-4 lg:p-5">
              <div className="flex items-center justify-between mb-1 lg:mb-2">
                <p className="text-xs text-slate-500 font-medium lg:text-sm dark:text-slate-400">Monthly Target</p>
                <p className="text-xs text-slate-400 dark:text-slate-500">{formatCurrency(stats.monthSales)} / {formatCurrency(stats.salesTargets.monthly)}</p>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden lg:h-3 dark:bg-slate-700/60">
                <div className={`h-full rounded-full transition-all ${stats.monthSales >= stats.salesTargets.monthly ? "bg-green-500" : "bg-sales"}`}
                  style={{ width: `${Math.min((stats.monthSales / stats.salesTargets.monthly) * 100, 100)}%` }} />
              </div>
            </Card>
          )}
        </section>
      )}

      {/* Period Comparison */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Today's Revenue</p>
          <p className="text-lg font-bold mt-0.5 dark:text-slate-100">{formatCurrency(stats.todaySales)}</p>
          <p className={`text-xs mt-0.5 ${stats.todayVsYesterday >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
            {stats.todayVsYesterday >= 0 ? "↑" : "↓"} {Math.abs(stats.todayVsYesterday).toFixed(1)}% vs yesterday ({formatCurrency(stats.yesterdaySales)})
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">This Month</p>
          <p className="text-lg font-bold mt-0.5 dark:text-slate-100">{formatCurrency(stats.monthSales)}</p>
          <p className={`text-xs mt-0.5 ${stats.monthVsLastMonth >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
            {stats.monthVsLastMonth >= 0 ? "↑" : "↓"} {Math.abs(stats.monthVsLastMonth).toFixed(1)}% vs last month ({formatCurrency(stats.lastMonthSales)})
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Orders Today</p>
          <p className="text-lg font-bold mt-0.5 dark:text-slate-100">{stats.completedOrdersToday}</p>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Completed sales today</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Year to Date</p>
          <p className="text-lg font-bold mt-0.5 dark:text-slate-100">{formatCurrency(stats.ytdSales)}</p>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">Revenue since Jan 1</p>
        </Card>
      </section>

      {/* Today's Summary */}
      {(todaySummary.revenue > 0 || todaySummary.expenses > 0) && (
        <Card className="bg-sales-light dark:bg-sales/20 border-0 p-5 flex items-center gap-8 flex-wrap">
          <div>
            <p className="text-xs text-sales font-semibold uppercase tracking-wider dark:text-sales">Today</p>
          </div>
          <div>
            <p className="text-sm text-slate-600 dark:text-slate-300">Revenue</p>
            <p className="text-xl font-bold text-green-600 mt-0.5 dark:text-green-400">{formatCurrency(todaySummary.revenue)}</p>
          </div>
          <div>
            <p className="text-sm text-slate-600 dark:text-slate-300">Orders</p>
            <p className="text-xl font-bold mt-0.5 dark:text-slate-100">{todaySummary.orders}</p>
          </div>
          <div>
            <p className="text-sm text-slate-600 dark:text-slate-300">Expenses</p>
            <p className="text-xl font-bold text-red-500 mt-0.5 dark:text-red-400">{formatCurrency(todaySummary.expenses)}</p>
          </div>
          <div>
            <p className="text-sm text-slate-600 dark:text-slate-300">Net</p>
            <p className={`text-xl font-bold mt-0.5 ${todaySummary.revenue - todaySummary.expenses >= 0 ? "text-green-600 dark:text-green-400" : "text-red-500 dark:text-red-400"}`}>
              {formatCurrency((todaySummary.revenue - todaySummary.expenses))}
            </p>
          </div>
        </Card>
      )}

      {/* Profit Overview */}
      {stats.totalSales > 0 && (
        <Card className="p-5 flex items-center gap-8 flex-wrap">
          <div>
            <p className="text-sm text-slate-500 font-medium dark:text-slate-400">Revenue (All Time)</p>
            <p className="text-2xl font-bold text-green-600 mt-1 dark:text-green-400">{formatCurrency(stats.totalSales)}</p>
          </div>
          <div>
            <p className="text-sm text-slate-500 font-medium dark:text-slate-400">Expenses</p>
            <p className="text-2xl font-bold text-red-500 mt-1 dark:text-red-400">{formatCurrency(expenses.total)}</p>
          </div>
          <div>
            <p className="text-sm text-slate-500 font-medium dark:text-slate-400">Net Profit</p>
            <p className={`text-2xl font-bold mt-1 ${stats.totalSales - expenses.total >= 0 ? "text-green-600 dark:text-green-400" : "text-red-500 dark:text-red-400"}`}>
              {formatCurrency((stats.totalSales - expenses.total))}
            </p>
          </div>
          <Link href="/expenses" className="ml-auto text-sm text-sales hover:text-sales font-medium dark:text-sales dark:hover:text-sales">View Expenses →</Link>
        </Card>
      )}

      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Sales Chart */}
        <Card className="xl:col-span-2 p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-bold dark:text-slate-100">Sales (Last 7 Days)</h2>
            <div className="flex items-center gap-3">
              {report?.dailyTotals && report.dailyTotals.length >= 2 && (() => {
                const first = report.dailyTotals[0].revenue + report.dailyTotals[0].credit;
                const last = report.dailyTotals[report.dailyTotals.length - 1].revenue + report.dailyTotals[report.dailyTotals.length - 1].credit;
                const trend = last - first;
                return (
                  <span className={`text-xs font-medium ${trend >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                    {trend >= 0 ? "↑" : "↓"} {formatCurrency(Math.abs(trend))}
                  </span>
                );
              })()}
              <span className="text-sm text-slate-400 dark:text-slate-500">{report?.totalOrders || 0} orders</span>
            </div>
          </div>
          <div className="h-56 flex items-end gap-2">
            {report?.dailyTotals?.map((d) => {
              const total = d.revenue + d.credit;
              const pct = (total / maxTotal) * 100;
              return (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                  <div className="absolute bottom-full mb-1 bg-slate-800 text-white text-xs rounded px-2 py-1 opacity-0 group-hover:opacity-100 transition whitespace-nowrap z-10 dark:bg-slate-700">
                    Revenue: {formatCurrency(d.revenue)} | Credit: {formatCurrency(d.credit)}
                  </div>
                  <div className="w-full flex flex-col-reverse rounded-t-md overflow-hidden" style={{ height: `${Math.max(pct, 2)}%` }}>
                    <div className="w-full bg-amber-400" style={{ height: `${total > 0 ? (d.credit / total) * 100 : 0}%` }} />
                    <div className="w-full bg-gradient-to-t from-sales to-sales/80" style={{ height: `${total > 0 ? (d.revenue / total) * 100 : 0}%` }} />
                  </div>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">
                    {new Date(d.date).toLocaleDateString("en-MV", { weekday: "short" }).slice(0, 3)}
                  </span>
                </div>
              );
            })}
            {(!report?.dailyTotals || report.dailyTotals.length === 0) && (
              <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm dark:text-slate-500">
                No sales data yet this week
              </div>
            )}
          </div>
        </Card>

        <div className="space-y-6">
          {/* Quick Actions */}
          <Card className="p-6">
            <h2 className="text-lg font-bold mb-4 dark:text-slate-100">Quick Actions</h2>
            <div className="grid grid-cols-2 gap-3">
              {[
                { icon: <ShoppingCart className="w-5 h-5" />, label: "New Sale", href: "/pos", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
                { icon: <Calendar className="w-5 h-5" />, label: "Reservations", href: "/reservations", modes: ["restaurant", "spa", "hybrid"] },
                { icon: <Package className="w-5 h-5" />, label: "Inventory", href: "/inventory", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
                { icon: <Users className="w-5 h-5" />, label: "Customers", href: "/customers", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
              ].filter((a) => a.modes.includes(businessMode)).map((action) => (
                <a key={action.label} href={action.href}
                  className="bg-sales-light rounded-xl p-4 text-center hover:bg-sales-light transition block dark:bg-slate-700/40 dark:hover:bg-slate-700">
                  <span className="text-xl">{action.icon}</span>
                  <p className="mt-1.5 text-sm font-medium">{action.label}</p>
                </a>
              ))}
            </div>
          </Card>

          {/* Recent Sales */}
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold dark:text-slate-100">Recent Sales</h2>
              <a href="/sales" className="text-xs text-sales hover:text-sales font-medium dark:text-sales dark:hover:text-sales">View all</a>
            </div>
            <div className="space-y-2">
              {recentSales.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-4 dark:text-slate-500">No sales yet</p>
              )}
              {recentSales.map((s) => (
                <div key={s.id} className="flex items-center justify-between bg-slate-50 rounded-xl px-3 py-2.5 text-sm dark:bg-slate-700/30">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate dark:text-slate-200">{s.customer?.name || "Walk-in"}</p>
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      {s.items.length} item{s.items.length !== 1 ? "s" : ""} · {new Date(s.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                  <span className="font-semibold ml-3 dark:text-slate-200">{formatCurrency(s.total)}</span>
                </div>
              ))}
            </div>
          </Card>

          {/* Alerts */}
          <Card className="p-6">
            <h2 className="text-lg font-bold mb-4 dark:text-slate-100">Alerts</h2>
            <div className="space-y-3">
              {stats.lowStockCount > 0 && (
                <a href="/inventory" className="block bg-alert-light border border-alert/20 rounded-xl p-3 hover:bg-red-50 transition dark:bg-red-950/40 dark:hover:bg-red-950/60">
                  <h4 className="font-semibold text-sm text-alert dark:text-red-400">Low stock warning</h4>
                  <p className="text-xs text-alert mt-1 dark:text-red-400">{stats.lowStockCount} products out of stock. Click to review.</p>
                </a>
              )}
              {stats.lowStockCount === 0 && (
                <div className="bg-success-light border border-success/20 rounded-xl p-3 dark:bg-green-950/40">
                  <h4 className="font-semibold text-sm text-success dark:text-green-400">All stocked up</h4>
                  <p className="text-xs text-success mt-1 dark:text-green-400">No low stock items.</p>
                </div>
              )}
              {pendingVerifications > 0 && (
                <a href="/payments" className="block bg-amber-50 border border-amber/20 rounded-xl p-3 hover:bg-amber-100 transition dark:bg-amber-950/40 dark:hover:bg-amber-950/60">
                  <h4 className="font-semibold text-sm text-amber-700 dark:text-amber-400">Pending verifications</h4>
                  <p className="text-xs text-amber-600 mt-1 dark:text-amber-400">{pendingVerifications} bank transfer{pendingVerifications !== 1 ? "s" : ""} awaiting approval.</p>
                </a>
              )}
            </div>
          </Card>
        </div>
      </section>
    </>
  );
}
