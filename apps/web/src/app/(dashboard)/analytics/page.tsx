"use client";

import FeatureGate from "@/components/FeatureGate";

import { useMemo, useState } from "react";
import { BarChart3, CalendarClock, ChefHat, PiggyBank, RefreshCw, ShoppingCart, Sparkles, Truck, Users, UtensilsCrossed } from "lucide-react";

import { Tabs, FilterChip } from "@/components/ui";
import DashboardTab from "./_components/DashboardTab";
import EmployeesTab from "./_components/EmployeesTab";
import KitchenTab from "./_components/KitchenTab";
import RestaurantTab from "./_components/RestaurantTab";
import SalesTab from "./_components/SalesTab";
import CustomersTab from "./_components/CustomersTab";
import InventoryTab from "./_components/InventoryTab";
import ExecutiveTab from "./_components/ExecutiveTab";
import AiInsightsTab from "./_components/AiInsightsTab";
import PurchasingTab from "./_components/PurchasingTab";
import LoyaltyTab from "./_components/LoyaltyTab";
import SummaryTab from "./_components/SummaryTab";

type TabKey = "summary" | "dashboard" | "ai-insights" | "executive" | "employees" | "kitchen" | "restaurant" | "sales" | "customers" | "inventory" | "purchasing" | "loyalty";

const TABS: { key: TabKey; label: string; icon: React.ReactNode }[] = [
  { key: "summary", label: "Summary", icon: <BarChart3 className="w-4 h-4" /> },
  { key: "dashboard", label: "Dashboard", icon: <UtensilsCrossed className="w-4 h-4" /> },
  { key: "ai-insights", label: "AI Insights", icon: <Sparkles className="w-4 h-4" /> },
  { key: "executive", label: "Executive", icon: <BarChart3 className="w-4 h-4" /> },
  { key: "employees", label: "Employees", icon: <Users className="w-4 h-4" /> },
  { key: "kitchen", label: "Kitchen", icon: <ChefHat className="w-4 h-4" /> },
  { key: "restaurant", label: "Restaurant", icon: <CalendarClock className="w-4 h-4" /> },
  { key: "sales", label: "Sales", icon: <ShoppingCart className="w-4 h-4" /> },
  { key: "customers", label: "Customers", icon: <Users className="w-4 h-4" /> },
  { key: "inventory", label: "Inventory", icon: <PiggyBank className="w-4 h-4" /> },
  { key: "purchasing", label: "Purchasing", icon: <Truck className="w-4 h-4" /> },
  { key: "loyalty", label: "Loyalty", icon: <Sparkles className="w-4 h-4" /> },
];

const RANGES: { key: string; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "7 Days" },
  { key: "30d", label: "30 Days" },
  { key: "custom", label: "Custom" },
];

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function AnalyticsPageInner() {
  const [tab, setTab] = useState<TabKey>("summary");
  const [rangeKey, setRangeKey] = useState("30d");
  const [startDate, setStartDate] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 29); return iso(d);
  });
  const [endDate, setEndDate] = useState(() => iso(new Date()));
  const [timelineDate, setTimelineDate] = useState(() => iso(new Date()));
  const [reloadKey, setReloadKey] = useState(0);

  const outletId = typeof window !== "undefined" ? localStorage.getItem("currentOutletId") : null;
  const outletQuery = outletId ? `&outletId=${outletId}` : "";

  const applyRange = (key: string) => {
    setRangeKey(key);
    const today = new Date();
    if (key === "today") { setStartDate(iso(today)); setEndDate(iso(today)); }
    else if (key === "yesterday") {
      const y = new Date(today); y.setDate(y.getDate() - 1);
      setStartDate(iso(y)); setEndDate(iso(y));
    }
    else if (key === "7d") { const d = new Date(today); d.setDate(d.getDate() - 6); setStartDate(iso(d)); setEndDate(iso(today)); }
    else if (key === "30d") { const d = new Date(today); d.setDate(d.getDate() - 29); setStartDate(iso(d)); setEndDate(iso(today)); }
  };

  const onCustomDate = (which: "start" | "end", v: string) => {
    setRangeKey("custom");
    if (which === "start") setStartDate(v);
    else setEndDate(v);
  };

  const today = useMemo(() => iso(new Date()), []);

  const tabProps = { startDate, endDate, outletId, outletQuery };

  return (
    <div>
      <div className="page-header">
        <h2 className="page-title">Analytics</h2>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            {RANGES.map((r) => (
              <FilterChip key={r.key} active={rangeKey === r.key} onClick={() => applyRange(r.key)}>{r.label}</FilterChip>
            ))}
          </div>
          <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
            <input type="date" value={startDate} onChange={(e) => onCustomDate("start", e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:ring-2 focus:ring-sales" />
            <span className="text-slate-400">to</span>
            <input type="date" value={endDate} onChange={(e) => onCustomDate("end", e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:ring-2 focus:ring-sales" />
          </div>
          <button onClick={() => setReloadKey((k) => k + 1)}
            className="px-4 py-2 rounded-xl text-sm font-semibold bg-sales text-white hover:opacity-90 transition flex items-center gap-2">
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>
      </div>

      <div className="mb-6">
        <Tabs tabs={TABS} active={tab} onChange={(k) => setTab(k as TabKey)} />
      </div>

      <div key={reloadKey}>
        {tab === "summary" && <SummaryTab {...tabProps} />}
        {tab === "dashboard" && <DashboardTab date={today} outletId={outletId} outletQuery={outletQuery} />}
        {tab === "ai-insights" && <AiInsightsTab {...tabProps} />}
        {tab === "executive" && <ExecutiveTab {...tabProps} />}
        {tab === "employees" && <EmployeesTab {...tabProps} />}
        {tab === "kitchen" && <KitchenTab {...tabProps} />}
        {tab === "restaurant" && <RestaurantTab {...tabProps} timelineDate={timelineDate} setTimelineDate={setTimelineDate} />}
        {tab === "sales" && <SalesTab {...tabProps} />}
        {tab === "customers" && <CustomersTab {...tabProps} />}
        {tab === "inventory" && <InventoryTab outletQuery={outletQuery} />}
        {tab === "purchasing" && <PurchasingTab {...tabProps} />}
        {tab === "loyalty" && <LoyaltyTab {...tabProps} />}
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  return <FeatureGate route="/analytics"><AnalyticsPageInner /></FeatureGate>;
}
