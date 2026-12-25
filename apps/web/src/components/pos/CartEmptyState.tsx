"use client";

import { useEffect, useState } from "react";
import { ShoppingCart, Clock, ReceiptText, Users, UtensilsCrossed, Star } from "lucide-react";
import type {Product, HeldSale} from "@/lib/pos/usePOS";
import {api} from "@/lib/api";
import {formatCurrency} from "@/lib/currency";

export interface CartEmptyStateProps {
  heldSales: HeldSale[];
  onResume: (sale: HeldSale) => void;
  onOpenHeld: () => void;
  onQuickAddProduct?: (product: Product) => void;
  mode?: "retail" | "restaurant" | "cafe";
}

interface RecentSale {
  id: string;
  status: string;
  total: number;
  createdAt: string;
  items?: { productName: string; quantity: number }[];
  customer?: { name: string } | null;
}

interface TodayStats {
  todaySales?: number;
  completedOrdersToday?: number;
  ordersToday?: number;
}

export default function CartEmptyState({ heldSales, onResume, onOpenHeld, onQuickAddProduct, mode }: CartEmptyStateProps) {
  const [stats, setStats] = useState<TodayStats | null>(null);
  const [recent, setRecent] = useState<RecentSale[]>([]);
  const [openTables, setOpenTables] = useState<number>(0);
  const [customers, setCustomers] = useState<{ name: string; phone?: string }[]>([]);
  const [favorites, setFavorites] = useState<Product[]>([]);

  useEffect(() => {
    let active = true;
    api
      .get<TodayStats>("/sales/dashboard")
      .then((d) => active && setStats(d))
      .catch(() => {});
    api
      .get<{ data: RecentSale[] }>("/sales/paginated?take=5")
      .then((d) => active && setRecent(Array.isArray(d.data) ? d.data : []))
      .catch(() => {});
    if (mode && mode !== "retail") {
      api
        .get<{ status: string }[]>("/tables")
        .then((d) => active && setOpenTables(Array.isArray(d) ? d.filter((t) => t.status === "occupied" || t.status === "reserved" || t.status === "waiting_payment").length : 0))
        .catch(() => {});
    }
    api
      .get<{ id: string; name: string; phone?: string }[]>("/customers")
      .then((d) => active && setCustomers(Array.isArray(d) ? d.slice(0, 3) : []))
      .catch(() => {});
    if (onQuickAddProduct) {
      api
        .get<Product[]>("/products")
        .then((d) => active && setFavorites(Array.isArray(d) ? d.filter((p) => p.isFavorite && p.isActive !== false).slice(0, 3) : []))
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [mode, onQuickAddProduct]);

  return (
    <div className="flex flex-col gap-3 py-2">
      <div className="text-center pt-1">
        <div className="mx-auto w-10 h-10 rounded-2xl bg-sales-light dark:bg-sales/10 flex items-center justify-center">
          <ShoppingCart className="w-5 h-5 text-sales dark:text-sales" />
        </div>
        <h3 className="mt-2 text-base font-semibold text-slate-800 dark:text-slate-100">
          Start a new sale
        </h3>
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
          Tap a product to add it to the cart.
        </p>
      </div>

      {(stats || openTables > 0) && (
        <div className="grid grid-cols-2 gap-2">
          {stats && (
            <>
              <div className="bg-slate-50 dark:bg-slate-700/40 rounded-xl px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  Today's sales
                </p>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                  {formatCurrency(stats.todaySales || 0)}
                </p>
              </div>
              <div className="bg-slate-50 dark:bg-slate-700/40 rounded-xl px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  Orders today
                </p>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                  {stats.completedOrdersToday ?? 0}
                </p>
              </div>
            </>
          )}
          {openTables > 0 && (
            <div className="bg-slate-50 dark:bg-slate-700/40 rounded-xl px-3 py-2 col-span-2 flex items-center gap-2.5">
              <UtensilsCrossed className="w-4 h-4 text-red-500 shrink-0" />
              <span className="text-xs text-slate-600 dark:text-slate-300">
                <strong className="font-semibold">{openTables}</strong> open {openTables === 1 ? "table" : "tables"} right now
              </span>
            </div>
          )}
        </div>
      )}

      {favorites.length > 0 && (
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Star className="w-3.5 h-3.5 text-amber-500" />
            Favorites
          </p>
          <div className="mt-1.5 space-y-1.5">
            {favorites.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onQuickAddProduct?.(p)}
                className="w-full flex items-center justify-between bg-slate-50 dark:bg-slate-700/40 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl px-3 py-2 transition"
              >
                <span className="text-xs text-slate-600 dark:text-slate-300 truncate">{p.name}</span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 ml-2 shrink-0">
                  {formatCurrency(p.sellingPrice)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {heldSales.length > 0 && (
        <div>
          <button
            type="button"
            onClick={onOpenHeld}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition"
          >
            <Clock className="w-3.5 h-3.5" />
            Held orders ({heldSales.length})
          </button>
          <div className="mt-1.5 space-y-1.5">
            {heldSales.slice(0, 2).map((sale) => (
              <button
                key={sale.id}
                type="button"
                onClick={() => onResume(sale)}
                className="w-full flex items-center justify-between bg-slate-50 dark:bg-slate-700/40 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl px-3 py-2 transition"
              >
                <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
                  {sale.customer?.name || sale.note || `Sale #${sale.id.slice(0, 6).toUpperCase()}`}
                </span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 ml-2 shrink-0">
                  {formatCurrency(sale.total)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {recent.length > 0 && (
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <ReceiptText className="w-3.5 h-3.5" />
            Recent orders
          </p>
          <div className="mt-1.5 space-y-1.5">
            {recent.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/40 rounded-xl px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                    {s.customer?.name || `Sale #${s.id.slice(0, 6).toUpperCase()}`}
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    {new Date(s.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {" · "}
                    {s.status}
                  </p>
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 ml-2 shrink-0">
                  {formatCurrency(s.total)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {customers.length > 0 && (
        <div>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Users className="w-3.5 h-3.5" />
            Recent customers
          </p>
          <div className="mt-1.5 space-y-1.5">
            {customers.map((c, i) => (
              <div
                key={i}
                className="flex items-center justify-between bg-slate-50 dark:bg-slate-700/40 rounded-xl px-3 py-2"
              >
                <span className="text-xs text-slate-600 dark:text-slate-300 truncate">{c.name}</span>
                {c.phone && (
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 ml-2 shrink-0">{c.phone}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {!stats && recent.length === 0 && heldSales.length === 0 && (
        <p className="text-center text-xs text-slate-400 dark:text-slate-500 py-4">
          Select products to start selling.
        </p>
      )}
    </div>
  );
}