"use client";

import { useEffect, useState, useCallback, useRef, type ReactNode } from "react";
import { Banknote, BarChart3, Bike, BookOpen, Bookmark, Building2, Calendar, ChefHat, ClipboardList, CreditCard, Factory, FileText, FolderOpen, Globe, NotebookPen, Package, ReceiptText, Settings, Shirt, ShoppingCart, Smartphone, Soup, Star, TrendingUp, TriangleAlert, User, Users, UtensilsCrossed } from "lucide-react";

import {useRouter} from "next/navigation";
import { Input, Badge } from "@/components/ui";
import { isRouteAllowed } from "@/lib/featureAccess";

interface Command {
  id: string;
  label: string;
  href: string;
  icon: ReactNode;
  section: string;
  keywords: string[];
}

const commands: Command[] = [
  { id: "dashboard", label: "Dashboard", href: "/", icon: <BarChart3 className="w-5 h-5" />, section: "Navigation", keywords: ["home", "main", "overview"] },
  { id: "pos", label: "POS", href: "/pos", icon: <ShoppingCart className="w-5 h-5" />, section: "OPERATIONS", keywords: ["sale", "sell", "checkout", "register"] },
  { id: "tables", label: "Table Layout", href: "/tables", icon: <UtensilsCrossed className="w-5 h-5" />, section: "OPERATIONS", keywords: ["dining", "restaurant", "seat"] },
  { id: "kitchen", label: "Kitchen", href: "/kitchen", icon: <ChefHat className="w-5 h-5" />, section: "OPERATIONS", keywords: ["cook", "order", "food"] },
  { id: "reservations", label: "Reservations", href: "/reservations", icon: <Calendar className="w-5 h-5" />, section: "OPERATIONS", keywords: ["booking", "book"] },
  { id: "inventory", label: "Inventory", href: "/inventory", icon: <Package className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["stock", "warehouse"] },
  { id: "stock-alerts", label: "Stock Alerts", href: "/stock-alerts", icon: <TriangleAlert className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["low stock", "reorder", "shortage"] },
  { id: "ingredients", label: "Ingredients", href: "/ingredients", icon: <Soup className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["recipe", "food"] },
  { id: "production", label: "Production", href: "/production", icon: <Factory className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["batch", "produce", "manufacturing", "recipe"] },
  { id: "purchasing", label: "Purchasing", href: "/purchasing", icon: <ClipboardList className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["buy", "order", "po"] },
  { id: "purchase-requests", label: "Purchase Requests", href: "/purchase-requests", icon: <NotebookPen className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["pr", "requisition", "reorder", "low stock"] },
  { id: "suppliers", label: "Suppliers", href: "/suppliers", icon: <Factory className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["vendor", "partner"] },
  { id: "customers", label: "Customers", href: "/customers", icon: <Users className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["client", "people"] },
  { id: "crm", label: "CRM Dashboard", href: "/crm", icon: <BarChart3 className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["analytics", "insights", "customer stats"] },
  { id: "sales-history", label: "Sales History", href: "/sales", icon: <ReceiptText className="w-5 h-5" />, section: "FINANCE", keywords: ["transaction", "receipt", "orders"] },
  { id: "payments", label: "Payments", href: "/payments", icon: <CreditCard className="w-5 h-5" />, section: "FINANCE", keywords: ["transaction", "sale"] },
  { id: "accounting", label: "Accounting", href: "/accounting", icon: <BookOpen className="w-5 h-5" />, section: "FINANCE", keywords: ["book", "finance", "ledger"] },
  { id: "fixed-assets", label: "Fixed Assets", href: "/fixed-assets", icon: <Building2 className="w-5 h-5" />, section: "FINANCE", keywords: ["asset", "depreciation", "capital allowance"] },
  { id: "reports", label: "Reports", href: "/reports", icon: <TrendingUp className="w-5 h-5" />, section: "FINANCE", keywords: ["analytics", "stats"] },
  { id: "loyalty", label: "Loyalty", href: "/loyalty", icon: <Star className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["rewards", "points", "tiers"] },
  { id: "products", label: "Products", href: "/products", icon: <Package className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["item", "goods", "merchandise"] },
  { id: "categories", label: "Categories", href: "/categories", icon: <FolderOpen className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["group", "classification"] },
  { id: "global-catalog", label: "Global Product Catalog", href: "/global-catalog", icon: <Globe className="w-5 h-5" />, section: "INVENTORY & SUPPLY", keywords: ["reference", "database", "lookup"] },
  { id: "expenses", label: "Expenses", href: "/expenses", icon: <Banknote className="w-5 h-5" />, section: "FINANCE", keywords: ["cost", "spending", "overhead"] },
  { id: "invoices", label: "Invoices", href: "/invoices", icon: <FileText className="w-5 h-5" />, section: "FINANCE", keywords: ["bill", "statement"] },
  { id: "quotes", label: "Quotes", href: "/quotes", icon: <ClipboardList className="w-5 h-5" />, section: "FINANCE", keywords: ["quotation", "estimate", "proposal"] },
  { id: "asset-categories", label: "Asset Categories", href: "/fixed-assets/categories", icon: <Bookmark className="w-5 h-5" />, section: "FINANCE", keywords: ["fixed asset category", "mira class", "depreciation class"] },
  { id: "asset-report", label: "Asset Register Report", href: "/fixed-assets/report", icon: <ClipboardList className="w-5 h-5" />, section: "FINANCE", keywords: ["asset register", "depreciation report", "fixed asset list"] },
  { id: "register", label: "Register", href: "/register-sessions", icon: <Banknote className="w-5 h-5" />, section: "OPERATIONS", keywords: ["cash drawer", "till"] },
  { id: "users", label: "Users", href: "/users", icon: <Users className="w-5 h-5" />, section: "SYSTEM", keywords: ["staff", "employee", "account"] },
  { id: "profile", label: "Profile", href: "/profile", icon: <User className="w-5 h-5" />, section: "SYSTEM", keywords: ["my account", "password", "settings"] },
  { id: "audit", label: "Audit Logs", href: "/audit-logs", icon: <ClipboardList className="w-5 h-5" />, section: "SYSTEM", keywords: ["history", "trail", "activity"] },
  { id: "settings", label: "Settings", href: "/settings", icon: <Settings className="w-5 h-5" />, section: "SYSTEM", keywords: ["config", "preferences", "options"] },
  { id: "pos-retail", label: "POS (Retail)", href: "/pos/retail", icon: <ShoppingCart className="w-5 h-5" />, section: "SALES", keywords: ["retail pos", "counter"] },
  { id: "pos-restaurant", label: "POS (Restaurant)", href: "/pos/restaurant", icon: <UtensilsCrossed className="w-5 h-5" />, section: "SALES", keywords: ["restaurant pos", "dining", "table"] },
  { id: "delivery", label: "Delivery", href: "/delivery", icon: <Bike className="w-5 h-5" />, section: "OPERATIONS", keywords: ["deliver", "rider"] },
  { id: "qr-orders", label: "QR Orders", href: "/qr-orders", icon: <Smartphone className="w-5 h-5" />, section: "OPERATIONS", keywords: ["scan", "mobile order"] },
  { id: "waiters", label: "Waiters", href: "/waiters", icon: <Shirt className="w-5 h-5" />, section: "OPERATIONS", keywords: ["staff", "server"] },
];

export default function CommandPalette({
  businessMode = null,
  enabledModules = null,
  userPerms = [],
}: {
  businessMode?: string | null;
  enabledModules?: string[] | null;
  userPerms?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  // Only show pages that exist for this business mode, enabled modules and
  // the user's permissions (retail mode must not expose restaurant pages).
  const allowedCommands = commands.filter((c) =>
    isRouteAllowed(c.href, { businessMode, enabledModules, userPerms })
  );
  const filtered = query
    ? allowedCommands.filter(
        (c) =>
          c.label.toLowerCase().includes(query.toLowerCase()) ||
          c.keywords.some((k) => k.includes(query.toLowerCase()))
      ).slice(0, 10)
    : allowedCommands.slice(0, 10);

  const navigate = useCallback(
    (href: string) => {
      setOpen(false);
      router.push(href);
    },
    [router]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((prev) => Math.min(prev + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter" && filtered[selectedIdx]) {
      navigate(filtered[selectedIdx].href);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 bg-black/40 z-[70] flex items-start justify-center pt-[20vh]"
      onClick={() => setOpen(false)}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-lg card-shadow border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100">
          <svg className="w-5 h-5 text-slate-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <Input
            ref={inputRef}
            type="text"
            placeholder="Search pages..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={handleKeyDown}
            className="flex-1 bg-transparent border-0 focus:ring-0 px-0 py-0 text-sm"
          />
          <Badge variant="neutral" className="rounded-md px-2 py-1 text-slate-400">esc</Badge>
        </div>

        <div className="max-h-72 overflow-y-auto p-2">
          {filtered.length === 0 && (
            <p className="text-sm text-slate-400 text-center py-8">No results found</p>
          )}
          {filtered.map((cmd, idx) => (
            <button
              key={cmd.id}
              onClick={() => navigate(cmd.href)}
              onMouseEnter={() => setSelectedIdx(idx)}
              className={`w-full flex items-center gap-4 px-4 py-3 rounded-xl text-sm transition ${
                idx === selectedIdx ? "bg-sales-light text-sales" : "hover:bg-slate-50"
              }`}
            >
              <span className="text-base">{cmd.icon}</span>
              <div className="flex-1 text-left">
                <p className="font-medium">{cmd.label}</p>
                <p className="text-xs text-slate-400">{cmd.section}</p>
              </div>
              {!query && (
                <span className="text-xs text-slate-300">{cmd.href}</span>
              )}
            </button>
          ))}
        </div>

        <div className="border-t border-slate-100 px-5 py-2 flex items-center gap-4 text-xs text-slate-400">
          <span>↑↓ Navigate</span>
          <span>↵ Open</span>
          <span>esc Close</span>
        </div>
      </div>
    </div>
  );
}



