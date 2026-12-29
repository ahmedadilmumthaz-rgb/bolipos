"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Banknote, BarChart3, ChefHat, ClipboardList, CreditCard, FileSpreadsheet, ReceiptText, TrendingUp, Trophy, User, Users, UtensilsCrossed } from "lucide-react";

import {api, cachedGet} from "@/lib/api";
import {formatCurrency} from "@/lib/currency";
import { Button, Card, StatCard, Tabs, Input, EmptyState, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td, LoadingText } from "@/components/ui";

type ReportTab = "overview" | "sales" | "products" | "tax" | "methods" | "cashflow" | "staff" | "gst" | "floor" | "kitchen" | "employees";

interface SalesReport {
  totalRevenue: number;
  totalCredit: number;
  totalTax: number;
  totalDiscount: number;
  totalOrders: number;
  byMethod: { method: string; total: number }[];
  dailyTotals: { date: string; revenue: number; credit: number }[];
  dailyTaxable: { date: string; taxable: number; nonTaxable: number }[];
}

interface TopProduct {
  productName: string;
  qty: number;
  total: number;
}

interface TaxSummary {
  totalTaxable: number;
  totalNonTaxable: number;
  totalTax: number;
  totalRevenue: number;
  transactionCount: number;
  effectiveRate: number;
}

const TABS: { key: ReportTab; label: string; icon: ReactNode }[] = [
  { key: "overview", label: "Overview", icon: <BarChart3 className="w-5 h-5" /> },
  { key: "sales", label: "Sales", icon: <Banknote className="w-5 h-5" /> },
  { key: "products", label: "Products", icon: <Trophy className="w-5 h-5" /> },
  { key: "tax", label: "Tax", icon: <ReceiptText className="w-5 h-5" /> },
  { key: "methods", label: "Payment Methods", icon: <CreditCard className="w-5 h-5" /> },
  { key: "cashflow", label: "Cash Flow", icon: <TrendingUp className="w-5 h-5" /> },
  { key: "staff", label: "Staff", icon: <User className="w-5 h-5" /> },
  { key: "gst", label: "GST", icon: <ClipboardList className="w-5 h-5" /> },
  { key: "floor", label: "Floor & Seats", icon: <UtensilsCrossed className="w-5 h-5" /> },
  { key: "kitchen", label: "Kitchen", icon: <ChefHat className="w-5 h-5" /> },
  { key: "employees", label: "Employees", icon: <Users className="w-5 h-5" /> },
];

const DINING_MODES = ["cafe", "restaurant", "hybrid"];

export default function ReportsPage() {
  const [tab, setTab] = useState<ReportTab>("overview");
  const [businessMode, setBusinessMode] = useState<string>(() => {
    try { return localStorage.getItem("businessMode") || "retail"; } catch { return "retail"; }
  });
  useEffect(() => {
    cachedGet<any>("/settings").then((s) => { if (s?.businessMode) setBusinessMode(s.businessMode); }).catch(() => {});
  }, []);
  // Floor/Kitchen reports are only meaningful for dining-oriented modes.
  const visibleTabs = TABS.filter((t) => !(t.key === "floor" || t.key === "kitchen") || DINING_MODES.includes(businessMode));
  const [startDate, setStartDate] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reportData, setReportData] = useState<SalesReport | null>(null);

  const exportCsv = () => {
    if (!reportData) return;
    const rows = reportData.dailyTotals.map((d) => `${d.date},${d.revenue.toFixed(2)},${d.credit.toFixed(2)}`).join("\n");
    const csv = "\uFEFFDate,Revenue,Credit\n" + rows + `\nTotal,${reportData.totalRevenue.toFixed(2)},${reportData.totalCredit.toFixed(2)}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `report-${tab}-${startDate}-${endDate}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Reports</h2>
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" asChild>
            <a href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/sales/report/export/xlsx?startDate=${startDate}&endDate=${endDate}`}><FileSpreadsheet className="w-4 h-4 inline-block" /> XLSX</a>
          </Button>
          <button onClick={exportCsv} disabled={!reportData} className="px-4 py-2 rounded-xl text-sm font-semibold bg-white border border-green-600 text-green-600 hover:bg-green-50 transition disabled:opacity-50"><FileSpreadsheet className="w-4 h-4 inline-block" /> CSV</button>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:ring-2 focus:ring-sales" />
          <span className="text-slate-400">to</span>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:ring-2 focus:ring-sales" />
        </div>
      </div>

      <div className="mb-6">
        <Tabs tabs={visibleTabs} active={tab} onChange={(k) => setTab(k as ReportTab)} />
      </div>

      {tab === "overview" && <OverviewTab startDate={startDate} endDate={endDate} onData={(d: SalesReport) => setReportData(d)} />}
      {tab === "sales" && <SalesTab startDate={startDate} endDate={endDate} onData={(d: SalesReport) => setReportData(d)} />}
      {tab === "products" && <ProductsTab />}
      {tab === "tax" && <TaxTab startDate={startDate} endDate={endDate} />}
      {tab === "methods" && <MethodsTab startDate={startDate} endDate={endDate} />}
      {tab === "cashflow" && <CashFlowTab startDate={startDate} endDate={endDate} />}
      {tab === "staff" && <StaffTab startDate={startDate} endDate={endDate} />}
      {tab === "gst" && <GSTTab startDate={startDate} endDate={endDate} />}
      {tab === "floor" && <FloorSeatTab startDate={startDate} endDate={endDate} />}
      {tab === "kitchen" && <KitchenTab startDate={startDate} endDate={endDate} />}
      {tab === "employees" && <EmployeesTab startDate={startDate} endDate={endDate} />}
    </div>
  );
}

function OverviewTab({ startDate, endDate, onData }: { startDate: string; endDate: string; onData?: (d: SalesReport) => void }) {
  const [data, setData] = useState<SalesReport | null>(null);
  const [expenses, setExpenses] = useState<{ total: number }>({ total: 0 });
  const outletId = typeof window !== "undefined" ? localStorage.getItem("currentOutletId") : null;

  useEffect(() => {
    Promise.all([
      api.get<SalesReport>(`/sales/report?startDate=${startDate}&endDate=${endDate}${outletId ? `&outletId=${outletId}` : ""}`),
      api.get<any>(`/expenses/summary?from=${startDate}&to=${endDate}${outletId ? `&outletId=${outletId}` : ""}`).catch(() => ({ total: 0 })),
    ]).then(([r, e]) => { setData(r); setExpenses(e); onData?.(r); }).catch(() => {});
  }, [startDate, endDate, outletId]);

  if (!data) return <p className="text-slate-500">Loading...</p>;

  const revenue = data.totalRevenue + data.totalCredit;
  const netProfit = revenue - expenses.total;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {[
          { label: "Revenue (Cash + Card + Transfer)", value: `${formatCurrency(data.totalRevenue)}`, color: "text-green-600", bg: "bg-green-50" },
          { label: "Credit Sales", value: `${formatCurrency(data.totalCredit)}`, color: "text-amber-600", bg: "bg-amber-50" },
          { label: "Expenses", value: `${formatCurrency(expenses.total)}`, color: "text-red-600", bg: "bg-red-50" },
          { label: "Total Orders", value: String(data.totalOrders), color: "text-blue-600", bg: "bg-blue-50" },
          { label: "Total Tax", value: `${formatCurrency(data.totalTax)}`, color: "text-orange-600", bg: "bg-orange-50" },
          { label: "Total Discounts", value: `${formatCurrency(data.totalDiscount)}`, color: "text-red-600", bg: "bg-red-50" },
        ].map((stat) => (
          <div key={stat.label} className={`${stat.bg} rounded-2xl p-6 card-shadow`}>
            <h3 className="text-sm text-slate-600">{stat.label}</h3>
            <p className={`text-2xl font-bold mt-2 ${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>
      {revenue > 0 && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-green-50 rounded-2xl p-6 card-shadow">
              <h3 className="text-sm text-slate-600">Total Revenue</h3>
              <p className="text-2xl font-bold text-green-600 mt-2">{formatCurrency(revenue)}</p>
            </div>
            <div className="bg-red-50 rounded-2xl p-6 card-shadow">
              <h3 className="text-sm text-slate-600">Total Expenses</h3>
              <p className="text-2xl font-bold text-red-600 mt-2">{formatCurrency(expenses.total)}</p>
            </div>
            <div className={`rounded-2xl p-6 card-shadow ${netProfit >= 0 ? "bg-blue-50" : "bg-red-100"}`}>
              <h3 className="text-sm text-slate-600">Net Profit</h3>
              <p className={`text-2xl font-bold mt-2 ${netProfit >= 0 ? "text-blue-600" : "text-red-700"}`}>
                {netProfit >= 0 ? "+" : ""}{formatCurrency(netProfit)}
              </p>
            </div>
          </div>
          {data.totalRevenue + data.totalCredit > 0 && (
            <div className="bg-white rounded-2xl p-6 card-shadow">
              <div className="flex gap-8 text-sm">
                <div><span className="font-semibold">Revenue:</span> {formatCurrency(data.totalRevenue)} ({((data.totalRevenue / revenue) * 100).toFixed(1)}%)</div>
                <div><span className="font-semibold">Credit:</span> {formatCurrency(data.totalCredit)} ({((data.totalCredit / revenue) * 100).toFixed(1)}%)</div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SalesTab({ startDate, endDate, onData }: { startDate: string; endDate: string; onData?: (d: SalesReport) => void }) {
  const [data, setData] = useState<SalesReport | null>(null);

  useEffect(() => {
    api.get<SalesReport>(`/sales/report?startDate=${startDate}&endDate=${endDate}`).then((r) => { setData(r); onData?.(r); }).catch(() => {});
  }, [startDate, endDate]);

  if (!data) return <p className="text-slate-500">Loading...</p>;

  const maxDaily = Math.max(...data.dailyTotals.map(d => d.revenue + d.credit), 1);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl p-6 card-shadow">
        <h3 className="font-bold mb-4">Daily Revenue & Credit</h3>
        <div className="flex items-end gap-1 h-48">
          {data.dailyTotals.map((d) => {
            const total = d.revenue + d.credit;
            const revPct = (d.revenue / maxDaily) * 100;
            const credPct = (d.credit / maxDaily) * 100;
            return (
              <div key={d.date} className="flex-1 flex flex-col items-center group relative">
                <div className="absolute bottom-full mb-1 bg-slate-800 text-white text-xs rounded px-2 py-1 opacity-0 group-hover:opacity-100 transition whitespace-nowrap z-10">
                  Revenue: MVR {d.revenue.toFixed(0)} | Credit: MVR {d.credit.toFixed(0)}
                </div>
                <div className="w-full flex flex-col-reverse" style={{ height: `${Math.max(revPct + credPct, 1)}%` }}>
                  <div className="w-full bg-amber-400 rounded-t" style={{ height: `${credPct > 0 ? (d.credit / total) * 100 : 0}%` }} title={`Credit: MVR ${d.credit.toFixed(0)}`} />
                  <div className="w-full bg-sales rounded-t" style={{ height: `${revPct > 0 ? (d.revenue / total) * 100 : 0}%` }} title={`Revenue: MVR ${d.revenue.toFixed(0)}`} />
                </div>
                <span className="text-[10px] text-slate-400 mt-1 rotate-45 origin-left whitespace-nowrap">{d.date.slice(5)}</span>
              </div>
            );
          })}
        </div>
        <div className="flex gap-4 mt-3 text-xs text-slate-500">
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-sales" /> Revenue</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-400" /> Credit</span>
        </div>
      </div>

      <div className="bg-white rounded-3xl p-6 card-shadow">
        <h3 className="font-bold mb-4">Daily Taxable vs Non-Taxable Sales</h3>
        <div className="flex items-end gap-1 h-48">
          {data.dailyTaxable.map((d) => {
            const total = d.taxable + d.nonTaxable;
            const maxTx = Math.max(...data.dailyTaxable.map((x) => x.taxable + x.nonTaxable), 1);
            const pct = (total / maxTx) * 100;
            const txPct = d.taxable > 0 ? (d.taxable / total) * 100 : 0;
            return (
              <div key={d.date} className="flex-1 flex flex-col items-center group relative">
                <div className="absolute bottom-full mb-1 bg-slate-800 text-white text-xs rounded px-2 py-1 opacity-0 group-hover:opacity-100 transition whitespace-nowrap z-10">
                  Taxable: MVR {d.taxable.toFixed(0)} | Non-tax: MVR {d.nonTaxable.toFixed(0)}
                </div>
                <div className="w-full flex flex-col-reverse" style={{ height: `${Math.max(pct, 1)}%` }}>
                  <div className="w-full bg-slate-300 rounded-t" style={{ height: `${d.nonTaxable > 0 ? (d.nonTaxable / total) * 100 : 0}%` }} />
                  <div className="w-full bg-green-500 rounded-t" style={{ height: `${d.taxable > 0 ? (d.taxable / total) * 100 : 0}%` }} />
                </div>
                <span className="text-[10px] text-slate-400 mt-1 rotate-45 origin-left whitespace-nowrap">{d.date.slice(5)}</span>
              </div>
            );
          })}
        </div>
        <div className="flex gap-4 mt-3 text-xs text-slate-500">
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-green-500" /> Taxable</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-slate-300" /> Non-Taxable</span>
        </div>
      </div>

      <div className="bg-white rounded-3xl p-6 card-shadow">
        <h3 className="font-bold mb-4">Daily Breakdown</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-500 border-b">
              <th className="pb-3">Date</th>
              <th className="pb-3 text-right">Revenue</th>
              <th className="pb-3 text-right">Credit</th>
              <th className="pb-3 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data.dailyTotals.slice().reverse().map((d) => (
              <tr key={d.date}>
                <td className="py-2">{d.date}</td>
                <td className="py-2 text-right font-medium text-green-600">{formatCurrency(d.revenue)}</td>
                <td className="py-2 text-right text-amber-600">{formatCurrency(d.credit)}</td>
                <td className="py-2 text-right font-bold">{formatCurrency((d.revenue + d.credit))}</td>
              </tr>
            ))}
            {data.dailyTotals.length === 0 && <tr><td colSpan={4} className="py-8 text-center text-slate-400">No data</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ProductsTab() {
  const [products, setProducts] = useState<TopProduct[]>([]);

  useEffect(() => {
    api.get<TopProduct[]>("/sales/top-products").then(setProducts).catch(() => {});
  }, []);

  const maxRevenue = Math.max(...products.map(p => p.total), 1);

  return (
    <div className="bg-white rounded-3xl p-6 card-shadow">
      <h3 className="font-bold mb-4">Top Selling Products</h3>
      <div className="space-y-3">
        {products.map((p, i) => (
          <div key={i}>
            <div className="flex justify-between text-sm mb-1">
              <span className="font-medium">{p.productName}</span>
              <span className="text-slate-500">{p.qty} sold · {formatCurrency(p.total)}</span>
            </div>
            <div className="w-full bg-slate-100 rounded-full h-2">
              <div className="bg-sales h-2 rounded-full" style={{ width: `${(p.total / maxRevenue) * 100}%` }} />
            </div>
          </div>
        ))}
        {products.length === 0 && <p className="text-slate-400 text-center py-8">No product sales data yet.</p>}
      </div>
    </div>
  );
}

function TaxTab({ startDate, endDate }: { startDate: string; endDate: string }) {
  const [data, setData] = useState<TaxSummary | null>(null);

  useEffect(() => {
    api.get<TaxSummary>(`/sales/tax-summary?startDate=${startDate}&endDate=${endDate}`).then(setData).catch(() => {});
  }, [startDate, endDate]);

  if (!data) return <p className="text-slate-500">Loading...</p>;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {[
        { label: "Taxable Sales", value: `${formatCurrency(data.totalTaxable)}`, color: "text-blue-600" },
        { label: "Non-Taxable Sales", value: `${formatCurrency(data.totalNonTaxable)}`, color: "text-slate-500" },
        { label: "Total Tax Collected", value: `${formatCurrency(data.totalTax)}`, color: "text-orange-600" },
        { label: "Total Revenue", value: `${formatCurrency(data.totalRevenue)}`, color: "text-green-600" },
        { label: "Effective Tax Rate", value: `${data.effectiveRate.toFixed(2)}%`, color: "text-purple-600" },
        { label: "Transactions", value: String(data.transactionCount), color: "text-slate-600" },
      ].map((stat) => (
        <div key={stat.label} className="bg-white rounded-2xl p-6 card-shadow">
          <h3 className="text-sm text-slate-500">{stat.label}</h3>
          <p className={`text-2xl font-bold mt-2 ${stat.color}`}>{stat.value}</p>
        </div>
      ))}
    </div>
  );
}

interface CashFlowData {
  totalInflow: number;
  totalOutflow: number;
  daily: { date: string; inflow: number; outflow: number; net: number }[];
  inflows: { date: string; description: string; amount: number; category: string }[];
  outflows: { date: string; description: string; amount: number; category: string }[];
}

function CashFlowTab({ startDate, endDate }: { startDate: string; endDate: string }) {
  const [data, setData] = useState<CashFlowData | null>(null);

  useEffect(() => {
    api.get<CashFlowData>(`/reports/cash-flow?from=${startDate}&to=${endDate}`).then(setData).catch(() => {});
  }, [startDate, endDate]);

  if (!data) return <p className="text-slate-500">Loading...</p>;

  const net = data.totalInflow - data.totalOutflow;
  const maxDaily = Math.max(...data.daily.map((d) => Math.max(d.inflow, d.outflow)), 1);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-5">
        <div className="bg-green-50 rounded-2xl p-5 card-shadow">
          <p className="text-sm text-slate-600">Total Inflow</p>
          <p className="text-2xl font-bold text-green-600 mt-1">{formatCurrency(data.totalInflow)}</p>
        </div>
        <div className="bg-red-50 rounded-2xl p-5 card-shadow">
          <p className="text-sm text-slate-600">Total Outflow</p>
          <p className="text-2xl font-bold text-red-600 mt-1">{formatCurrency(data.totalOutflow)}</p>
        </div>
        <div className={`rounded-2xl p-5 card-shadow ${net >= 0 ? "bg-blue-50" : "bg-red-100"}`}>
          <p className="text-sm text-slate-600">Net Cash Flow</p>
          <p className={`text-2xl font-bold mt-1 ${net >= 0 ? "text-blue-600" : "text-red-700"}`}>
            {net >= 0 ? "+" : ""}{formatCurrency(net)}
          </p>
        </div>
      </div>

      <div className="bg-white rounded-3xl p-6 card-shadow">
        <h3 className="font-bold mb-4">Daily Cash Flow</h3>
        <div className="flex items-end gap-1 h-48">
          {data.daily.map((d) => {
            const inPct = (d.inflow / maxDaily) * 100;
            const outPct = (d.outflow / maxDaily) * 100;
            return (
              <div key={d.date} className="flex-1 flex flex-col items-center group relative">
                <div className="absolute bottom-full mb-1 bg-slate-800 text-white text-xs rounded px-2 py-1 opacity-0 group-hover:opacity-100 transition whitespace-nowrap z-10">
                  In: MVR {d.inflow.toFixed(0)} | Out: MVR {d.outflow.toFixed(0)} | Net: MVR {d.net.toFixed(0)}
                </div>
                <div className="w-full flex flex-col" style={{ height: `${Math.max(inPct + outPct, 1)}%` }}>
                  <div className="w-full bg-green-400 rounded-t" style={{ height: `${inPct}%` }} />
                  <div className="w-full bg-red-400 rounded-b" style={{ height: `${outPct}%` }} />
                </div>
                <span className="text-[10px] text-slate-400 mt-1 rotate-45 origin-left whitespace-nowrap">{d.date.slice(5)}</span>
              </div>
            );
          })}
        </div>
        <div className="flex gap-4 mt-3 text-xs text-slate-500">
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-green-400" /> Inflow</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-400" /> Outflow</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl p-6 card-shadow">
          <h3 className="font-bold mb-4 text-green-700">Inflows</h3>
          <div className="space-y-2">
            {data.inflows.map((i, idx) => (
              <div key={idx} className="flex justify-between text-sm py-1 border-b border-slate-50">
                <div>
                  <p className="text-slate-700">{i.description || i.category}</p>
                  <p className="text-xs text-slate-400">{i.date?.slice(0, 10)}</p>
                </div>
                <span className="text-green-600 font-medium">+{formatCurrency(i.amount)}</span>
              </div>
            ))}
            {data.inflows.length === 0 && <p className="text-slate-400 text-center py-4 text-sm">No inflows</p>}
          </div>
        </div>
        <div className="bg-white rounded-3xl p-6 card-shadow">
          <h3 className="font-bold mb-4 text-red-700">Outflows</h3>
          <div className="space-y-2">
            {data.outflows.map((o, idx) => (
              <div key={idx} className="flex justify-between text-sm py-1 border-b border-slate-50">
                <div>
                  <p className="text-slate-700">{o.description || o.category}</p>
                  <p className="text-xs text-slate-400">{o.date?.slice(0, 10)}</p>
                </div>
                <span className="text-red-600 font-medium">-{formatCurrency(o.amount)}</span>
              </div>
            ))}
            {data.outflows.length === 0 && <p className="text-slate-400 text-center py-4 text-sm">No outflows</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

interface FloorSeatReport {
  period: { startDate: string | null; endDate: string | null };
  summary: { totalRevenue: number; totalOrders: number; totalCovers: number };
  topTables: { tableId: string; tableName: string; orders: number; revenue: number; covers: number }[];
  topSections: { sectionId: string | null; sectionName: string; orders: number; revenue: number }[];
  courseBreakdown: { course: string; quantity: number; revenue: number }[];
  seatBreakdown: { seat: string; quantity: number; revenue: number }[];
  tableCourseMatrix: { tableId: string; tableName: string; course: string; quantity: number; revenue: number }[];
}

function FloorSeatTab({ startDate, endDate }: { startDate: string; endDate: string }) {
  const [data, setData] = useState<FloorSeatReport | null>(null);

  useEffect(() => {
    api
      .get<FloorSeatReport>(`/sales/floor-seat-report?startDate=${startDate}&endDate=${endDate}`)
      .then(setData)
      .catch(() => {});
  }, [startDate, endDate]);

  if (!data) return <p className="text-slate-500">Loading...</p>;

  const maxTableRevenue = Math.max(...data.topTables.map((t) => t.revenue), 1);
  const maxCourseQty = Math.max(...data.courseBreakdown.map((c) => c.quantity), 1);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-5">
        <div className="bg-green-50 rounded-2xl p-5 card-shadow">
          <p className="text-sm text-slate-600">Revenue</p>
          <p className="text-2xl font-bold text-green-600 mt-1">{formatCurrency(data.summary.totalRevenue)}</p>
        </div>
        <div className="bg-blue-50 rounded-2xl p-5 card-shadow">
          <p className="text-sm text-slate-600">Orders</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{data.summary.totalOrders}</p>
        </div>
        <div className="bg-purple-50 rounded-2xl p-5 card-shadow">
          <p className="text-sm text-slate-600">Covers</p>
          <p className="text-2xl font-bold text-purple-600 mt-1">{data.summary.totalCovers}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl p-6 card-shadow">
          <h3 className="font-bold mb-4">Revenue by Table</h3>
          <div className="space-y-2">
            {data.topTables.length === 0 && <p className="text-slate-400 text-center py-4 text-sm">No table sales in period</p>}
            {data.topTables.map((t) => (
              <div key={t.tableId} className="flex items-center gap-3">
                <span className="text-sm text-slate-700 w-28 truncate">{t.tableName}</span>
                <div className="flex-1 h-4 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-sales rounded-full" style={{ width: `${(t.revenue / maxTableRevenue) * 100}%` }} />
                </div>
                <span className="text-sm font-semibold w-24 text-right">{formatCurrency(t.revenue)}</span>
                <span className="text-xs text-slate-400 w-16 text-right">{t.orders} ord · {t.covers} cov</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-3xl p-6 card-shadow">
          <h3 className="font-bold mb-4">Sections</h3>
          <div className="space-y-2">
            {data.topSections.length === 0 && <p className="text-slate-400 text-center py-4 text-sm">No section data</p>}
            {data.topSections.map((s) => (
              <div key={s.sectionId || "none"} className="flex items-center justify-between text-sm border-b border-slate-50 py-2">
                <span className="text-slate-700">{s.sectionName}</span>
                <div className="flex items-center gap-4">
                  <span className="text-xs text-slate-400">{s.orders} orders</span>
                  <span className="font-semibold text-slate-800">{formatCurrency(s.revenue)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl p-6 card-shadow">
          <h3 className="font-bold mb-4">By Course</h3>
          <div className="space-y-2">
            {data.courseBreakdown.length === 0 && <p className="text-slate-400 text-center py-4 text-sm">No course data</p>}
            {data.courseBreakdown.map((c) => (
              <div key={c.course} className="flex items-center gap-3">
                <span className="text-sm text-slate-700 w-28 truncate">{c.course}</span>
                <div className="flex-1 h-4 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-orange-400 rounded-full" style={{ width: `${(c.quantity / maxCourseQty) * 100}%` }} />
                </div>
                <span className="text-sm font-semibold w-24 text-right">{formatCurrency(c.revenue)}</span>
                <span className="text-xs text-slate-400 w-16 text-right">{c.quantity} qty</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-3xl p-6 card-shadow">
          <h3 className="font-bold mb-4">By Seat</h3>
          <div className="space-y-2">
            {data.seatBreakdown.length === 0 && <p className="text-slate-400 text-center py-4 text-sm">No seat data</p>}
            {data.seatBreakdown.map((s) => (
              <div key={s.seat} className="flex items-center justify-between text-sm border-b border-slate-50 py-2">
                <span className="text-slate-700">{s.seat}</span>
                <div className="flex items-center gap-4">
                  <span className="text-xs text-slate-400">{s.quantity} qty</span>
                  <span className="font-semibold text-slate-800">{formatCurrency(s.revenue)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-3xl p-6 card-shadow">
        <h3 className="font-bold mb-4">Table × Course Matrix</h3>
        <TableContainer>
          <TableScroll>
            <Table>
              <THead>
                <Tr>
                  <Th>Table</Th>
                  <Th>Course</Th>
                  <Th>Qty</Th>
                  <Th>Revenue</Th>
                </Tr>
              </THead>
              <TBody>
                {data.tableCourseMatrix.length === 0 && (
                  <Tr><Td colSpan={4} className="text-center text-slate-400 py-6">No data</Td></Tr>
                )}
                {data.tableCourseMatrix.map((r) => (
                  <Tr key={`${r.tableId}-${r.course}`}>
                    <Td>{r.tableName}</Td>
                    <Td>{r.course}</Td>
                    <Td>{r.quantity}</Td>
                    <Td className="font-semibold">{formatCurrency(r.revenue)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>
      </div>
    </div>
  );
}

interface KitchenThroughput {
  period: { startDate: string | null; endDate: string | null };
  summary: {
    totalOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    inProgress: number;
    totalItems: number;
    avgTicketMinutes: number | null;
    medianTicketMinutes: number | null;
    avgPrepMinutes: number | null;
    avgEstimateDeltaMinutes: number | null;
    accuracyRate: number | null;
  };
  byStation: { stationId: string | null; stationName: string; orders: number; items: number; avgMinutes: number | null; cancelled: number }[];
  byDay: { date: string; orders: number; items: number; avgMinutes: number | null }[];
  slowestTickets: { id: string; tableName?: string; stationName: string; minutes: number }[];
}

function KitchenTab({ startDate, endDate }: { startDate: string; endDate: string }) {
  const [data, setData] = useState<KitchenThroughput | null>(null);

  useEffect(() => {
    api
      .get<KitchenThroughput>(`/kitchen/throughput-report?startDate=${startDate}&endDate=${endDate}`)
      .then(setData)
      .catch(() => {});
  }, [startDate, endDate]);

  if (!data) return <p className="text-slate-500">Loading...</p>;

  const s = data.summary;
  const maxOrders = Math.max(...data.byStation.map((b) => b.orders), 1);
  const maxItems = Math.max(...data.byDay.map((d) => d.items), 1);
  const avg = s.avgTicketMinutes;
  const accuracyColor = s.accuracyRate === null ? "text-slate-400" : s.accuracyRate >= 80 ? "text-green-600" : s.accuracyRate >= 60 ? "text-amber-600" : "text-red-600";

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
        {[
          { label: "Orders", value: String(s.totalOrders), color: "text-slate-800", bg: "bg-white" },
          { label: "Items", value: String(s.totalItems), color: "text-blue-600", bg: "bg-blue-50" },
          { label: "Avg Ticket Time", value: avg === null ? "—" : `${avg.toFixed(1)}m`, color: avg !== null && avg > 25 ? "text-red-600" : "text-green-600", bg: "bg-green-50" },
          { label: "Median Ticket", value: s.medianTicketMinutes === null ? "—" : `${s.medianTicketMinutes.toFixed(1)}m`, color: "text-purple-600", bg: "bg-purple-50" },
          { label: "Avg Prep Time", value: s.avgPrepMinutes === null ? "—" : `${s.avgPrepMinutes.toFixed(1)}m`, color: "text-orange-600", bg: "bg-orange-50" },
          { label: "Accuracy", value: s.accuracyRate === null ? "—" : `${s.accuracyRate.toFixed(0)}%`, color: accuracyColor, bg: "bg-slate-50" },
          { label: "In Progress", value: String(s.inProgress), color: "text-amber-600", bg: "bg-amber-50" },
          { label: "Cancelled", value: String(s.cancelledOrders), color: "text-red-600", bg: "bg-red-50" },
        ].map((stat) => (
          <div key={stat.label} className={`${stat.bg} rounded-2xl p-5 card-shadow`}>
            <p className="text-sm text-slate-500">{stat.label}</p>
            <p className={`text-2xl font-bold mt-1 ${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl p-6 card-shadow">
          <h3 className="font-bold mb-4">By Station</h3>
          <div className="space-y-3">
            {data.byStation.length === 0 && <p className="text-slate-400 text-center py-4 text-sm">No orders in period</p>}
            {data.byStation.map((b) => (
              <div key={b.stationId || "unassigned"} className="flex items-center gap-3">
                <span className="text-sm text-slate-700 w-28 truncate">{b.stationName}</span>
                <div className="flex-1 h-4 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-sales rounded-full" style={{ width: `${(b.orders / maxOrders) * 100}%` }} />
                </div>
                <span className="text-sm font-semibold w-16 text-right">{b.orders}</span>
                <span className="text-xs text-slate-400 w-32 text-right">{b.items} items{b.avgMinutes !== null ? ` · ${b.avgMinutes.toFixed(1)}m avg` : ""}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-3xl p-6 card-shadow">
          <h3 className="font-bold mb-4">Daily Throughput</h3>
          <div className="flex items-end gap-1 h-48">
            {data.byDay.length === 0 && <p className="text-slate-400 py-4 text-sm">No data</p>}
            {data.byDay.map((d) => (
              <div key={d.date} className="flex-1 flex flex-col items-center group relative">
                <div className="absolute bottom-full mb-1 bg-slate-800 text-white text-xs rounded px-2 py-1 opacity-0 group-hover:opacity-100 transition whitespace-nowrap z-10">
                  {d.date}: {d.orders} orders · {d.items} items{d.avgMinutes !== null ? ` · avg ${d.avgMinutes.toFixed(1)}m` : ""}
                </div>
                <div className="w-full bg-sales/70 rounded-t" style={{ height: `${(d.items / maxItems) * 100}%` }} />
                <span className="text-[10px] text-slate-400 mt-1 rotate-45 origin-left whitespace-nowrap">{d.date.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-3xl p-6 card-shadow">
        <h3 className="font-bold mb-4">Slowest Tickets</h3>
        <TableContainer>
          <TableScroll>
            <Table>
              <THead>
                <Tr>
                  <Th>Table</Th>
                  <Th>Station</Th>
                  <Th>Duration</Th>
                </Tr>
              </THead>
              <TBody>
                {data.slowestTickets.length === 0 && (
                  <Tr><Td colSpan={3} className="text-center text-slate-400 py-6">No completed tickets in period</Td></Tr>
                )}
                {data.slowestTickets.map((t) => (
                  <Tr key={t.id}>
                    <Td>{t.tableName || "Takeaway"}</Td>
                    <Td>{t.stationName}</Td>
                    <Td className={`font-semibold ${t.minutes > 25 ? "text-red-600" : t.minutes > 15 ? "text-amber-600" : "text-green-600"}`}>{t.minutes.toFixed(1)}m</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </TableScroll>
        </TableContainer>
      </div>
    </div>
  );
}

interface GSTPeriodData {
  period: string; taxableSales: number; nonTaxableSales: number; taxCollected: number;
  inputGst: number; transactionCount: number; taxableTransactions: number;
}

interface GSTReport {
  periods: GSTPeriodData[];
  summary: { totalTaxableSales: number; totalNonTaxableSales: number; totalTaxCollected: number; totalInputGst: number; netGstPayable: number; totalTransactions: number; totalTaxableTransactions: number; effectiveRate: number };
}

function GSTTab({ startDate, endDate }: { startDate: string; endDate: string }) {
  const [data, setData] = useState<GSTReport | null>(null);

  useEffect(() => {
    api.get<GSTReport>(`/sales/gst-report?from=${startDate}&to=${endDate}`).then(setData).catch(() => {});
  }, [startDate, endDate]);

  if (!data) return <p className="text-slate-500">Loading...</p>;

  const exportCsv = () => {
    const header = "Period,Taxable Sales,Non-Taxable Sales,Output GST,Input GST,Net GST,Transactions\n";
    const rows = data.periods.map((p) => `${p.period},${p.taxableSales.toFixed(2)},${p.nonTaxableSales.toFixed(2)},${p.taxCollected.toFixed(2)},${p.inputGst.toFixed(2)},${(p.taxCollected - p.inputGst).toFixed(2)},${p.transactionCount}`).join("\n");
    const blob = new Blob(["\uFEFF" + header + rows], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `gst-report-${startDate}-${endDate}.csv`; a.click();
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-5">
        <div className="bg-white rounded-2xl p-5 card-shadow">
          <p className="text-xs text-slate-500">Taxable Sales</p>
          <p className="text-xl font-bold text-sales mt-1">{formatCurrency(data.summary.totalTaxableSales)}</p>
        </div>
        <div className="bg-white rounded-2xl p-5 card-shadow">
          <p className="text-xs text-slate-500">Non-Taxable Sales</p>
          <p className="text-xl font-bold text-slate-600 mt-1">{formatCurrency(data.summary.totalNonTaxableSales)}</p>
        </div>
        <div className="bg-white rounded-2xl p-5 card-shadow">
          <p className="text-xs text-slate-500">Output GST (Collected)</p>
          <p className="text-xl font-bold text-green-600 mt-1">{formatCurrency(data.summary.totalTaxCollected)}</p>
        </div>
        <div className="bg-white rounded-2xl p-5 card-shadow">
          <p className="text-xs text-slate-500">Input GST (on Expenses)</p>
          <p className="text-xl font-bold text-blue-600 mt-1">{formatCurrency(data.summary.totalInputGst)}</p>
        </div>
        <div className="bg-white rounded-2xl p-5 card-shadow">
          <p className="text-xs text-slate-500">Net GST Payable</p>
          <p className={`text-xl font-bold mt-1 ${data.summary.netGstPayable >= 0 ? "text-red-600" : "text-green-600"}`}>{formatCurrency(data.summary.netGstPayable)}</p>
        </div>
        <div className="bg-white rounded-2xl p-5 card-shadow">
          <p className="text-xs text-slate-500">Effective Rate</p>
          <p className="text-xl font-bold text-orange-600 mt-1">{data.summary.effectiveRate.toFixed(2)}%</p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <p className="text-sm text-slate-500">{data.summary.totalTransactions} transactions ({data.summary.totalTaxableTransactions} taxable)</p>
        <Button variant="outline" size="sm" asChild>
          <a href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/sales/gst-report/export/xlsx?from=${startDate}&to=${endDate}`}><FileSpreadsheet className="w-4 h-4 inline-block" /> XLSX</a>
        </Button>
        <button onClick={exportCsv} className="px-4 py-2 rounded-xl text-sm font-semibold bg-white border border-green-600 text-green-600 hover:bg-green-50 transition"><FileSpreadsheet className="w-4 h-4 inline-block" /> CSV</button>
      </div>
      {data.periods.length > 0 ? (
        <div className="bg-white rounded-3xl card-shadow responsive-table">
          <table className="w-full ">
            <thead>
              <tr className="text-left text-slate-500 border-b">
                <th className="p-3 lg:p-5">Period</th>
                <th className="p-3 lg:p-5 text-right">Taxable Sales</th>
                <th className="p-3 lg:p-5 text-right">Output GST</th>
                <th className="p-3 lg:p-5 text-right">Input GST</th>
                <th className="p-3 lg:p-5 text-right">Net GST</th>
                <th className="p-3 lg:p-5 text-right">Transactions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.periods.map((p) => (
                <tr key={p.period}>
                  <td className="p-3 lg:p-5 font-medium">{p.period}</td>
                  <td className="p-3 lg:p-5 text-right">{formatCurrency(p.taxableSales)}</td>
                  <td className="p-3 lg:p-5 text-right text-green-600 font-medium">{formatCurrency(p.taxCollected)}</td>
                  <td className="p-3 lg:p-5 text-right text-blue-600">{formatCurrency(p.inputGst)}</td>
                  <td className={`p-3 lg:p-5 text-right font-medium ${(p.taxCollected - p.inputGst) >= 0 ? "text-red-600" : "text-green-600"}`}>{formatCurrency((p.taxCollected - p.inputGst))}</td>
                  <td className="p-3 lg:p-5 text-right text-slate-500">{p.transactionCount}</td>
                </tr>
              ))}
              <tr className="font-bold border-t-2">
                <td className="p-3 lg:p-5">Total</td>
                <td className="p-3 lg:p-5 text-right">{formatCurrency(data.summary.totalTaxableSales)}</td>
                <td className="p-3 lg:p-5 text-right text-green-600">{formatCurrency(data.summary.totalTaxCollected)}</td>
                <td className="p-3 lg:p-5 text-right text-blue-600">{formatCurrency(data.summary.totalInputGst)}</td>
                <td className={`p-3 lg:p-5 text-right ${data.summary.netGstPayable >= 0 ? "text-red-600" : "text-green-600"}`}>{formatCurrency(data.summary.netGstPayable)}</td>
                <td className="p-3 lg:p-5 text-right">{data.summary.totalTransactions}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : <p className="text-slate-400 text-center py-12">No data in this period.</p>}
    </div>
  );
}

interface StaffSaleData {
  userId: string; name: string; total: number; count: number; avgOrder: number;
}

function StaffTab({ startDate, endDate }: { startDate: string; endDate: string }) {
  const [data, setData] = useState<StaffSaleData[]>([]);

  useEffect(() => {
    api.get<StaffSaleData[]>(`/sales/by-user?startDate=${startDate}&endDate=${endDate}`).then(setData).catch(() => {});
  }, [startDate, endDate]);

  const grandTotal = data.reduce((s, d) => s + d.total, 0);
  const grandCount = data.reduce((s, d) => s + d.count, 0);
  const maxTotal = Math.max(...data.map((d) => d.total), 1);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-5">
        <div className="bg-white rounded-2xl p-5 card-shadow">
          <p className="text-sm text-slate-500">Staff Members</p>
          <p className="text-2xl font-bold mt-1">{data.length}</p>
        </div>
        <div className="bg-white rounded-2xl p-5 card-shadow">
          <p className="text-sm text-slate-500">Total Sales</p>
          <p className="text-2xl font-bold text-green-600 mt-1">{formatCurrency(grandTotal)}</p>
        </div>
        <div className="bg-white rounded-2xl p-5 card-shadow">
          <p className="text-sm text-slate-500">Total Transactions</p>
          <p className="text-2xl font-bold mt-1">{grandCount}</p>
        </div>
      </div>
      {data.length > 0 ? (
        <div className="bg-white rounded-3xl p-6 card-shadow space-y-4">
          {data.map((d) => (
            <div key={d.userId}>
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-sales-light flex items-center justify-center text-sales font-bold text-sm">
                    {d.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <p className="font-medium text-slate-700">{d.name}</p>
                    <p className="text-xs text-slate-400">{d.count} transactions</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-bold text-slate-700">{formatCurrency(d.total)}</p>
                  <p className="text-xs text-slate-400">Avg {formatCurrency(d.avgOrder)}</p>
                </div>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2.5">
                <div className="bg-sales h-2.5 rounded-full" style={{ width: `${(d.total / maxTotal) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-slate-400 text-center py-12">No sales data in this period.</p>
      )}
    </div>
  );
}

function MethodsTab({ startDate, endDate }: { startDate: string; endDate: string }) {
  const [data, setData] = useState<SalesReport | null>(null);

  useEffect(() => {
    api.get<SalesReport>(`/sales/report?startDate=${startDate}&endDate=${endDate}`).then(setData).catch(() => {});
  }, [startDate, endDate]);

  if (!data) return <p className="text-slate-500">Loading...</p>;

  const total = data.byMethod.reduce((s, m) => s + m.total, 0);
  const colors: Record<string, string> = { cash: "#22c55e", card: "#6366f1", bank_transfer: "#f59e0b", credit: "#ef4444", mobile: "#8b5cf6" };
  const revenueTotal = data.byMethod.filter((m) => m.method !== "credit").reduce((s, m) => s + m.total, 0);
  const creditTotal = data.byMethod.find((m) => m.method === "credit")?.total || 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div className="bg-white rounded-3xl p-6 card-shadow">
        <h3 className="font-bold mb-4">Payment Method Breakdown</h3>
        <div className="space-y-4">
          {data.byMethod.map((m, i) => {
            const pct = total > 0 ? (m.total / total) * 100 : 0;
            const isCredit = m.method === "credit";
            return (
              <div key={m.method}>
                <div className="flex justify-between text-sm mb-1">
                  <span className={`capitalize ${isCredit ? "text-red-600 font-medium" : ""}`}>
                    {m.method.replace("_", " ")} {isCredit ? "(separate from revenue)" : ""}
                  </span>
                  <span className="text-slate-500">{formatCurrency(m.total)} ({pct.toFixed(1)}%)</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-3">
                  <div className="h-3 rounded-full" style={{ width: `${pct}%`, backgroundColor: colors[m.method] || "#6366f1" }} />
                </div>
              </div>
            );
          })}
          {data.byMethod.length === 0 && <p className="text-slate-400 text-center py-8">No payment data.</p>}
        </div>
        {creditTotal > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-200 text-xs text-slate-500">
            Revenue (excl. credit): {formatCurrency(revenueTotal)} | Credit Sales: {formatCurrency(creditTotal)}
          </div>
        )}
      </div>
      <div className="bg-white rounded-3xl p-6 card-shadow flex flex-col items-center justify-center gap-4">
        <div className="text-center">
          <p className="text-4xl font-bold text-green-600">{formatCurrency(revenueTotal)}</p>
          <p className="text-sm text-slate-500 mt-1">Revenue (cash + card + transfer)</p>
        </div>
        {creditTotal > 0 && (
          <>
            <div className="w-16 border-t border-slate-200" />
            <div className="text-center">
              <p className="text-2xl font-bold text-red-500">{formatCurrency(creditTotal)}</p>
              <p className="text-sm text-slate-500 mt-1">Credit Sales</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

type EmployeeRole = "waiter" | "kitchen" | "cashier" | "cleaner";

interface EmployeeRow {
  id: string;
  name: string;
  orders?: number;
  total?: number;
  avgBill?: number;
  tips?: number;
  avgTip?: number;
  discounts?: number;
  refunds?: number;
  tablesServed?: number;
  avgTableMinutes?: number;
  completed?: number;
  items?: number;
  avgPrepMinutes?: number | null;
  delayedTickets?: number;
  avgDelayMinutes?: number;
  utilizationPct?: number;
  transactions?: number;
  avgOrder?: number;
  cashTotal?: number;
  creditTotal?: number;
  refundAmount?: number;
  voids?: number;
  cashDifference?: number;
  shiftCloseAccuracyPct?: number | null;
  shifts?: number;
  avgShiftMinutes?: number | null;
  tasks?: number;
  tablesCleaned?: number;
  avgCleaningMinutes?: number | null;
  avgResponseMinutes?: number | null;
  missedRequests?: number;
}

interface KpiPayload {
  role?: string;
  summary: Record<string, any>;
  employees: EmployeeRow[];
  slowestDishes?: { name: string; orders: number; avgMinutes: number }[];
  fastestDishes?: { name: string; orders: number; avgMinutes: number }[];
}

function EmployeesTab({ startDate, endDate }: { startDate: string; endDate: string }) {
  const [role, setRole] = useState<EmployeeRole>("waiter");
  const [data, setData] = useState<KpiPayload | null>(null);

  useEffect(() => {
    setData(null);
    api
      .get<KpiPayload>(`/employees/kpi?role=${role}&startDate=${startDate}&endDate=${endDate}`)
      .then(setData)
      .catch(() => setData(null));
  }, [role, startDate, endDate]);

  const roleTabs: { key: EmployeeRole; label: string }[] = [
    { key: "waiter", label: "Waiter" },
    { key: "kitchen", label: "Kitchen" },
    { key: "cashier", label: "Cashier" },
    { key: "cleaner", label: "Cleaner" },
  ];

  const summaryCards: { label: string; value: string }[] = [];
  if (data) {
    const s = data.summary || {};
    if (role === "waiter") {
      summaryCards.push(
        { label: "Waiters", value: String(s.employees ?? 0) },
        { label: "Orders", value: String(s.orders ?? 0) },
        { label: "Sales", value: formatCurrency(s.total ?? 0) },
        { label: "Tips", value: formatCurrency(s.tips ?? 0) },
      );
    } else if (role === "kitchen") {
      summaryCards.push(
        { label: "Orders", value: String(s.orders ?? 0) },
        { label: "Completed", value: String(s.completed ?? 0) },
        { label: "Avg Prep", value: s.avgPrepMinutes != null ? `${s.avgPrepMinutes}m` : "—" },
        { label: "Delayed", value: String(s.delayedTickets ?? 0) },
      );
    } else if (role === "cashier") {
      summaryCards.push(
        { label: "Transactions", value: String(s.transactions ?? 0) },
        { label: "Sales", value: formatCurrency(s.total ?? 0) },
        { label: "Refunds", value: String(s.refunds ?? 0) },
        { label: "Voids", value: String(s.voids ?? 0) },
      );
    } else if (role === "cleaner") {
      summaryCards.push(
        { label: "Tasks", value: String(s.tasks ?? 0) },
        { label: "Tables", value: String(s.tablesCleaned ?? 0) },
        { label: "Missed", value: String(s.missedRequests ?? 0) },
      );
    }
  }

  const maxBar = Math.max(...(data?.employees.map((e) => e.total || e.orders || e.tasks || 0) || []), 1);

  return (
    <div className="space-y-5">
      <div className="flex gap-2 flex-wrap">
        {roleTabs.map((r) => (
          <Button
            key={r.key}
            variant={role === r.key ? "primary" : "secondary"}
            size="sm"
            className={role === r.key ? "bg-sales" : ""}
            onClick={() => setRole(r.key)}
          >
            {r.label}
          </Button>
        ))}
      </div>

      {data ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
            {summaryCards.map((stat) => (
              <div key={stat.label} className="bg-white rounded-2xl p-5 card-shadow">
                <p className="text-sm text-slate-500">{stat.label}</p>
                <p className="text-2xl font-bold mt-1">{stat.value}</p>
              </div>
            ))}
          </div>

          {role === "kitchen" && data.slowestDishes && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-white rounded-3xl p-6 card-shadow">
                <h3 className="font-bold mb-3">Slowest Dishes</h3>
                {data.slowestDishes.length > 0 ? (
                  <div className="space-y-2">
                    {data.slowestDishes.map((d, i) => (
                      <div key={i} className="flex justify-between text-sm">
                        <span>{d.name}</span>
                        <span className="text-slate-500">{d.orders} orders · {d.avgMinutes}m avg</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-slate-400 text-sm">No completed orders.</p>}
              </div>
              <div className="bg-white rounded-3xl p-6 card-shadow">
                <h3 className="font-bold mb-3">Fastest Dishes</h3>
                {data.fastestDishes && data.fastestDishes.length > 0 ? (
                  <div className="space-y-2">
                    {data.fastestDishes.map((d, i) => (
                      <div key={i} className="flex justify-between text-sm">
                        <span>{d.name}</span>
                        <span className="text-slate-500">{d.orders} orders · {d.avgMinutes}m avg</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-slate-400 text-sm">No completed orders.</p>}
              </div>
            </div>
          )}

          {data.employees.length > 0 ? (
            <div className="bg-white rounded-3xl p-6 card-shadow space-y-4">
              {data.employees.map((e) => (
                <EmployeeLeaderboard key={e.id} e={e} role={role} maxBar={maxBar} />
              ))}
            </div>
          ) : (
            <p className="text-slate-400 text-center py-12">No {role} activity in this period.</p>
          )}
        </>
      ) : (
        <p className="text-slate-500">Loading...</p>
      )}
    </div>
  );
}

function EmployeeLeaderboard({ e, role, maxBar }: { e: EmployeeRow; role: EmployeeRole; maxBar: number }) {
  const barValue = e.total || e.orders || e.tasks || 0;
  const pct = barValue > 0 ? Math.max(4, (barValue / maxBar) * 100) : 0;

  const detailRows: { label: string; value: string }[] = [];
  if (role === "waiter") {
    detailRows.push(
      { label: "Orders", value: String(e.orders ?? 0) },
      { label: "Avg Bill", value: formatCurrency(e.avgBill ?? 0) },
      { label: "Tips", value: formatCurrency(e.tips ?? 0) },
      { label: "Discounts", value: formatCurrency(e.discounts ?? 0) },
      { label: "Refunds", value: String(e.refunds ?? 0) },
      { label: "Tables", value: String(e.tablesServed ?? 0) },
      { label: "Avg Table", value: e.avgTableMinutes != null ? `${e.avgTableMinutes}m` : "—" },
    );
  } else if (role === "kitchen") {
    detailRows.push(
      { label: "Orders", value: String(e.orders ?? 0) },
      { label: "Completed", value: String(e.completed ?? 0) },
      { label: "Avg Prep", value: e.avgPrepMinutes != null ? `${e.avgPrepMinutes}m` : "—" },
      { label: "Delayed", value: String(e.delayedTickets ?? 0) },
      { label: "Avg Delay", value: e.avgDelayMinutes ? `${e.avgDelayMinutes}m` : "0m" },
      { label: "Utilization", value: `${e.utilizationPct ?? 0}%` },
    );
  } else if (role === "cashier") {
    detailRows.push(
      { label: "Transactions", value: String(e.transactions ?? 0) },
      { label: "Avg Order", value: formatCurrency(e.avgOrder ?? 0) },
      { label: "Cash", value: formatCurrency(e.cashTotal ?? 0) },
      { label: "Credit", value: formatCurrency(e.creditTotal ?? 0) },
      { label: "Refunds", value: formatCurrency(e.refundAmount ?? 0) },
      { label: "Voids", value: String(e.voids ?? 0) },
      { label: "Cash Diff", value: formatCurrency(e.cashDifference ?? 0) },
      { label: "Shift Accuracy", value: e.shiftCloseAccuracyPct != null ? `${e.shiftCloseAccuracyPct}%` : "—" },
    );
  } else if (role === "cleaner") {
    detailRows.push(
      { label: "Tasks", value: String(e.tasks ?? 0) },
      { label: "Tables", value: String(e.tablesCleaned ?? 0) },
      { label: "Avg Clean", value: e.avgCleaningMinutes != null ? `${e.avgCleaningMinutes}m` : "—" },
      { label: "Avg Response", value: e.avgResponseMinutes != null ? `${e.avgResponseMinutes}m` : "—" },
      { label: "Missed", value: String(e.missedRequests ?? 0) },
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-sales-light flex items-center justify-center text-sales font-bold text-sm">
            {(e.name || "?").charAt(0).toUpperCase()}
          </div>
          <div>
            <p className="font-medium text-slate-700">{e.name}</p>
            <p className="text-xs text-slate-400">{detailRows[0]?.label}: {detailRows[0]?.value}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="font-bold text-slate-700">{formatCurrency(e.total ?? e.avgCleaningMinutes ?? 0)}</p>
          <p className="text-xs text-slate-400">Sales</p>
        </div>
      </div>
      <div className="w-full bg-slate-100 rounded-full h-2.5 mb-2">
        <div className="bg-sales h-2.5 rounded-full" style={{ width: `${pct}%` }} />
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
        {detailRows.map((r) => (
          <span key={r.label}><span className="text-slate-400">{r.label}:</span> <span className="font-medium text-slate-600">{r.value}</span></span>
        ))}
      </div>
    </div>
  );
}

