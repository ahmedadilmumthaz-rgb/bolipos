"use client";

import {usePathname} from "next/navigation";
import type { ReactNode } from "react";
import { Banknote, BarChart3, Bike, BookOpen, Building2, Calendar, ChefHat, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, CreditCard, Database, Factory, FileText, FolderOpen, Globe, NotebookPen, Package, PieChart, ReceiptText, Scale, Settings, ShieldCheck, Shirt, ShoppingCart, Smartphone, Soup, Sparkles, Star, Store, TrendingUp, TriangleAlert, User, Users, UtensilsCrossed, Activity, ArrowLeftRight } from "lucide-react";

import {cn} from "@/lib/utils";

interface NavItem {
  label: string; icon: ReactNode; href: string; modes: string[]; module?: string; permission?: string;
}

interface NavSection {
  section: string; items: NavItem[];
}

interface SidebarProps {
  businessMode: string | null;
  modeLabel: string;
  currentTenant: { storeId?: string } | null;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsedSections: Set<string>;
  onToggleSection: (section: string) => void;
  enabledModules: string[] | null;
  userPerms: string[];
}

const dashboardItem = { label: "Executive", icon: <BarChart3 className="w-5 h-5" />, href: "/dashboard/executive", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] };

export const navSections: NavSection[] = [
  {
    section: "SALES",
    items: [
      { label: "POS", icon: <ShoppingCart className="w-5 h-5" />, href: "/pos", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "POS" },
      { label: "Sales History", icon: <ReceiptText className="w-5 h-5" />, href: "/sales", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
      { label: "Invoices", icon: <FileText className="w-5 h-5" />, href: "/invoices", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
      { label: "Quotes", icon: <ClipboardList className="w-5 h-5" />, href: "/quotes", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
      { label: "Payments", icon: <CreditCard className="w-5 h-5" />, href: "/payments", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
    ],
  },
  {
    section: "OPERATIONS",
    items: [
      { label: "Table Layout", icon: <UtensilsCrossed className="w-5 h-5" />, href: "/tables", modes: ["cafe", "restaurant", "hybrid"], module: "Kitchen" },
      { label: "Operations", icon: <Activity className="w-5 h-5" />, href: "/operations", modes: ["cafe", "restaurant", "hybrid"], module: "Kitchen" },
      { label: "Kitchen", icon: <ChefHat className="w-5 h-5" />, href: "/kitchen", modes: ["cafe", "restaurant", "hybrid"], module: "Kitchen" },
      { label: "Reservations", icon: <Calendar className="w-5 h-5" />, href: "/reservations", modes: ["restaurant", "spa", "hybrid"], module: "Reservations" },
      { label: "QR Orders", icon: <Smartphone className="w-5 h-5" />, href: "/qr-orders", modes: ["restaurant", "hybrid"], module: "Kitchen" },
      { label: "Delivery", icon: <Bike className="w-5 h-5" />, href: "/delivery", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Delivery" },
      { label: "Waiters", icon: <Shirt className="w-5 h-5" />, href: "/waiters", modes: ["restaurant", "hybrid"], module: "Kitchen" },
      { label: "Analytics", icon: <PieChart className="w-5 h-5" />, href: "/analytics", modes: ["cafe", "restaurant", "hybrid"], permission: "can_view_reports" },
      { label: "Outlets", icon: <Store className="w-5 h-5" />, href: "/outlets", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "POS" },
      { label: "Register", icon: <Banknote className="w-5 h-5" />, href: "/register-sessions", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "POS" },
    ],
  },
  {
    section: "INVENTORY & SUPPLY",
    items: [
      { label: "Products", icon: <Package className="w-5 h-5" />, href: "/products", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
      { label: "Categories", icon: <FolderOpen className="w-5 h-5" />, href: "/categories", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Inventory" },
      { label: "Global Catalog", icon: <Globe className="w-5 h-5" />, href: "/global-catalog", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Inventory" },
      { label: "Inventory", icon: <ClipboardList className="w-5 h-5" />, href: "/inventory", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Inventory" },
      { label: "Outlet Requests", icon: <ArrowLeftRight className="w-5 h-5" />, href: "/inventory/outlet-requests", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Inventory" },
      { label: "Stock Alerts", icon: <TriangleAlert className="w-5 h-5" />, href: "/stock-alerts", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Inventory" },
      { label: "Inventory Integrity", icon: <ShieldCheck className="w-5 h-5" />, href: "/inventory/integrity", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Inventory" },
      { label: "Ingredients", icon: <Soup className="w-5 h-5" />, href: "/ingredients", modes: ["cafe", "restaurant", "hybrid"], module: "Inventory" },
      { label: "Production", icon: <Factory className="w-5 h-5" />, href: "/production", modes: ["cafe", "restaurant", "hybrid"], module: "Inventory" },
      { label: "Purchasing", icon: <ClipboardList className="w-5 h-5" />, href: "/purchasing", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing" },
{ label: "Replenishment", icon: <Sparkles className="w-5 h-5" />, href: "/purchasing/replenishment", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing" },
      { label: "RFQs & Quotes", icon: <Scale className="w-5 h-5" />, href: "/rfqs", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing" },
      { label: "Supplier Analytics", icon: <TrendingUp className="w-5 h-5" />, href: "/purchasing/analytics", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing", permission: "can_view_reports" },
      { label: "Credit Notes", icon: <ReceiptText className="w-5 h-5" />, href: "/credit-notes", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing" },
      { label: "Purchase Requests", icon: <NotebookPen className="w-5 h-5" />, href: "/purchase-requests", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing" },
      { label: "Suppliers", icon: <Factory className="w-5 h-5" />, href: "/suppliers", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing" },
    ],
  },
  {
    section: "CUSTOMERS",
    items: [
      { label: "Customers", icon: <Users className="w-5 h-5" />, href: "/customers", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Customers" },
      { label: "CRM", icon: <BarChart3 className="w-5 h-5" />, href: "/crm", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Customers" },
      { label: "Loyalty", icon: <Star className="w-5 h-5" />, href: "/loyalty", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Loyalty" },
    ],
  },
  {
    section: "FINANCE",
    items: [
      { label: "Expenses", icon: <Banknote className="w-5 h-5" />, href: "/expenses", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
      { label: "Accounting", icon: <BookOpen className="w-5 h-5" />, href: "/accounting", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Accounting", permission: "can_view_accounting" },
      { label: "Accounts Receivable", icon: <CreditCard className="w-5 h-5" />, href: "/accounts-receivable", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Accounting", permission: "can_view_accounting" },
      { label: "Reconciliation", icon: <Scale className="w-5 h-5" />, href: "/reconciliation", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Accounting", permission: "can_view_accounting" },
      { label: "Fixed Assets", icon: <Building2 className="w-5 h-5" />, href: "/fixed-assets", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "AssetManagement", permission: "can_view_accounting" },
      { label: "Reports", icon: <TrendingUp className="w-5 h-5" />, href: "/reports", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], permission: "can_view_reports" },
    ],
  },
  {
    section: "SYSTEM",
    items: [
      { label: "Settings", icon: <Settings className="w-5 h-5" />, href: "/settings", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], permission: "can_manage_settings" },
      { label: "Profile", icon: <User className="w-5 h-5" />, href: "/profile", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
      { label: "Users", icon: <Users className="w-5 h-5" />, href: "/users", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], permission: "can_manage_users" },
      { label: "Audit Logs", icon: <ClipboardList className="w-5 h-5" />, href: "/audit-logs", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
      { label: "Security Audit", icon: <ShieldCheck className="w-5 h-5" />, href: "/system/security-audit", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], permission: "can_manage_settings" },
      { label: "Permissions Audit", icon: <ShieldCheck className="w-5 h-5" />, href: "/system/permissions-audit", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], permission: "can_manage_settings" },
      { label: "Backups", icon: <Database className="w-5 h-5" />, href: "/system/backups", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], permission: "can_manage_settings" },
      { label: "Billing & Plan", icon: <CreditCard className="w-5 h-5" />, href: "/billing", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], permission: "can_manage_settings" },
      { label: "Email Templates", icon: <NotebookPen className="w-5 h-5" />, href: "/settings/email-templates", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], permission: "can_manage_settings" },
    ],
  },
  {
    section: "HELP",
    items: [
      { label: "User Guide", icon: <BookOpen className="w-5 h-5" />, href: "/guide", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
    ],
  },
];

export const modeLabels: Record<string, string> = {
  retail: "Retail Shop", cafe: "Cafe", restaurant: "Restaurant",
  spa: "Spa & Wellness", wholesale: "Wholesale", hybrid: "Hybrid",
};

function NavLink({ item, pathname, collapsed }: { item: NavItem | typeof dashboardItem; pathname: string; collapsed: boolean }) {
  const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
  return (
    <a
      href={item.href}
      title={collapsed ? item.label : undefined}
      className={cn(
        "flex items-center gap-3 px-4 py-3 transition whitespace-nowrap",
        isActive ? "border-l-4 border-sales bg-sales text-white rounded-r-xl" : "hover:bg-white/5 rounded-xl",
        collapsed && "justify-center px-2"
      )}
    >
      <span className={isActive && !collapsed ? "drop-shadow-[0_0_4px_rgba(99,102,241,0.6)]" : ""}>{item.icon}</span>
      {!collapsed && item.label}
    </a>
  );
}

export default function Sidebar({
  businessMode, modeLabel, currentTenant, collapsed, onToggleCollapsed, mobileOpen, onCloseMobile,
  collapsedSections, onToggleSection, enabledModules, userPerms,
}: SidebarProps) {
  const pathname = usePathname();

  return (
    <>
      <aside
        className={cn(
          "fixed lg:relative z-50 h-full bg-gradient-to-b from-slate-950 to-slate-900 text-white transform transition-all duration-300 ease-in-out",
          collapsed ? "w-20" : "w-64",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        <div className="flex flex-col h-full">
          <div className={cn("border-b border-white/10", collapsed ? "p-3.5" : "p-5")}>
            <a href="/" className={cn("flex items-center gap-2.5", collapsed && "justify-center")} aria-label="BoliPOS home">
              <img
                src="/icons/bolipos.svg"
                alt="BoliPOS"
                className={cn("rounded-xl shrink-0", collapsed ? "w-10 h-10" : "w-9 h-9")}
              />
              {!collapsed && <span className="font-bold tracking-wide text-2xl">BoliPOS</span>}
            </a>
            {!collapsed && <p className="text-sm text-slate-400 mt-2 pl-[46px]">{modeLabel}</p>}
          </div>

          <div className="flex-1 overflow-y-auto sidebar-scroll px-3 py-5">
            <nav className="space-y-1">
              <NavLink item={dashboardItem} pathname={pathname} collapsed={collapsed} />
              {navSections.map((section) => {
                const visibleItems = section.items.filter((item) => {
                  // While the business mode is loading, only mode-agnostic
                  // sections stay hidden; never flash restaurant features in retail.
                  if (item.modes && (!businessMode || !item.modes.includes(businessMode))) return false;
                  if (enabledModules && item.module && !enabledModules.includes(item.module)) return false;
                  if (item.permission && !userPerms.includes(item.permission)) return false;
                  return true;
                });
                if (visibleItems.length === 0) return null;
                const isCollapsed = collapsedSections.has(section.section);
                return (
                  <div key={section.section}>
                    {!collapsed && (
                      <div className="flex items-center justify-between px-4 pt-5 pb-2">
                        <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
                          {section.section}
                        </p>
                        <button onClick={() => onToggleSection(section.section)}
                          className="text-slate-500 hover:text-slate-300 text-xs transition">
                          {isCollapsed ? <ChevronRight className="w-4 h-4 inline" /> : <ChevronDown className="w-4 h-4 inline" />}
                        </button>
                      </div>
                    )}
                    {collapsed && <div className="border-t border-white/5 mx-2 my-3" />}
                    {!isCollapsed && visibleItems.map((item) => (
                      <NavLink key={item.label} item={item} pathname={pathname} collapsed={collapsed} />
                    ))}
                  </div>
                );
              })}
            </nav>
          </div>

          <div className={cn("border-t border-white/10", collapsed ? "p-2 text-center" : "p-4")}>
            {collapsed ? (
              <div className="text-xs text-slate-400">{businessMode?.charAt(0).toUpperCase() || "?"}</div>
            ) : (
              <div className="bg-white/5 rounded-2xl p-4">
                <p className="text-xs text-slate-400 uppercase">Business Mode</p>
                <h3 className="font-semibold mt-2 capitalize">{modeLabel}</h3>
                <p className="text-sm text-slate-400">{businessMode || "â€”"}</p>
                {currentTenant?.storeId && (
                  <div className="mt-3 pt-3 border-t border-white/10">
                    <p className="text-xs text-slate-400 uppercase">Store ID</p>
                    <p className="font-mono text-lg font-bold text-sales mt-1">{currentTenant.storeId}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            onClick={onToggleCollapsed}
            className="hidden lg:flex items-center justify-center py-3 text-slate-400 hover:text-white hover:bg-white/5 transition border-t border-white/10"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <span className={cn("transition-transform", collapsed ? "rotate-180" : "")}><ChevronLeft className="w-4 h-4 inline-block" /></span>
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 bg-black/40 z-40 lg:hidden" onClick={onCloseMobile} />
      )}
    </>
  );
}
