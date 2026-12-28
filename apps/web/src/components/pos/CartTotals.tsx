"use client";

import { UserPlus, Percent } from "lucide-react";
import type {Customer} from "@/lib/pos/usePOS";
import {formatCurrency} from "@/lib/currency";
import {cn} from "@/lib/utils";

export interface CartTotalsProps {
  subtotal: number;
  totalTax: number;
  taxName?: string;
  taxInclusive?: boolean;
  discount: number;
  discountType: "percent" | "fixed";
  grandTotal: number;
  customers: Customer[];
  selectedCustomer: Customer | null;
  setSelectedCustomer: (c: Customer | null) => void;
  customerSearch: string;
  setCustomerSearch: (v: string) => void;
  customerDropdownOpen: boolean;
  setCustomerDropdownOpen: (v: boolean) => void;
  pointsToRedeem: number;
  setPointsToRedeem: (v: number) => void;
  redeemValue: number;
  setRedeemValue: (v: number) => void;
  cartLength: number;
  onShowDiscount: () => void;
  onShowSplit: () => void;
  onHold: () => void;
  onCheckout: () => void;
  onQuickAddCustomer: () => void;
}

export default function CartTotals({
  subtotal,
  totalTax,
  taxName,
  taxInclusive,
  discount,
  discountType,
  grandTotal,
  customers,
  selectedCustomer,
  setSelectedCustomer,
  customerSearch,
  setCustomerSearch,
  customerDropdownOpen,
  setCustomerDropdownOpen,
  pointsToRedeem,
  setPointsToRedeem,
  redeemValue,
  setRedeemValue,
  cartLength,
  onShowDiscount,
  onShowSplit,
  onHold,
  onCheckout,
  onQuickAddCustomer,
}: CartTotalsProps) {
  const discountLabel =
    discount > 0
      ? discountType === "percent"
        ? `${discount}%`
        : formatCurrency(discount)
      : "";

  return (
    <div className="flex flex-col gap-2.5">
      <div className="relative">
        <div className="flex gap-2">
          <input
            placeholder="Search customer..."
            value={customerSearch}
            onChange={(e) => {
              setCustomerSearch(e.target.value);
              setCustomerDropdownOpen(true);
            }}
            onFocus={() => setCustomerDropdownOpen(true)}
            className="flex-1 h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-sales transition"
          />
          <button
            type="button"
            onClick={onQuickAddCustomer}
            title="Quick add customer"
            className="shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
          >
            <UserPlus className="w-4 h-4" />
          </button>
        </div>
        {selectedCustomer && (
          <button
            type="button"
            onClick={() => {
              setSelectedCustomer(null);
              setPointsToRedeem(0);
              setRedeemValue(0);
            }}
            className="absolute right-11 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 dark:text-slate-500 text-sm w-6 h-6 flex items-center justify-center"
            aria-label="Clear customer"
          >
            ✕
          </button>
        )}
        {customerDropdownOpen && customerSearch && (
          <div className="absolute bottom-full mb-1 left-0 right-0 bg-white dark:bg-slate-800 border rounded-xl shadow-lg max-h-40 overflow-y-auto z-10 dark:border-slate-700">
            {customers
              .filter(
                (c) =>
                  c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
                  c.phone?.includes(customerSearch)
              )
              .slice(0, 10)
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCustomer(c);
                    setCustomerSearch(c.name);
                    setCustomerDropdownOpen(false);
                    setPointsToRedeem(0);
                    setRedeemValue(0);
                  }}
                  className="w-full text-left px-4 py-2 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm text-slate-700 dark:text-slate-200"
                >
                  {c.name}{" "}
                  <span className="text-slate-400 dark:text-slate-500">
                    ({c.loyaltyPoints} pts)
                  </span>
                </button>
              ))}
          </div>
        )}
      </div>

      {selectedCustomer && selectedCustomer.loyaltyPoints > 0 && (
        <div className="bg-sales-light dark:bg-sales/10 rounded-xl p-2.5">
          <div className="flex items-center gap-2">
            <input
              type="number"
              placeholder="Points"
              value={pointsToRedeem || ""}
              max={selectedCustomer.loyaltyPoints}
              onChange={(e) => {
                const pts = Math.min(Number(e.target.value), selectedCustomer.loyaltyPoints);
                setPointsToRedeem(pts);
                setRedeemValue(Math.floor(pts / (selectedCustomer.tier?.redeemRate || 10)));
              }}
              className="flex-1 h-8 px-2 rounded-lg text-xs border border-sales/20 dark:border-sales/40 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-sales"
            />
            <span className="text-xs text-sales dark:text-sales font-medium whitespace-nowrap">
              = {formatCurrency(redeemValue)}
            </span>
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
            {selectedCustomer.loyaltyPoints} pts · {selectedCustomer.tier?.redeemRate || 10} pts = {formatCurrency(1)}
          </p>
        </div>
      )}

      <div className="space-y-1 pt-1">
        <div className="flex justify-between text-[13px] text-slate-500 dark:text-slate-400">
          <span>Subtotal</span>
          <span>{formatCurrency(subtotal)}</span>
        </div>
        {discount > 0 && (
          <div className="flex justify-between text-[13px] text-emerald-600 dark:text-emerald-400">
            <span>Discount ({discountLabel})</span>
            <span>-{formatCurrency(discountType === "percent" ? subtotal * (discount / 100) : discount)}</span>
          </div>
        )}
        {totalTax > 0 && (
          <div className="flex justify-between text-[13px] text-slate-500 dark:text-slate-400">
            <span>{taxName || "Tax"}{taxInclusive ? " (included)" : ""}</span>
            <span>{taxInclusive ? "" : "+"}{formatCurrency(totalTax)}</span>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-700">
        <span className="text-sm font-medium text-slate-600 dark:text-slate-300">Total</span>
        <span className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          {formatCurrency(grandTotal)}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {cartLength > 1 && (
          <button
            type="button"
            onClick={onShowSplit}
            className="h-10 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[13px] font-medium hover:bg-slate-50 dark:hover:bg-slate-700 transition"
          >
            Split
          </button>
        )}
        <button
          type="button"
          onClick={onShowDiscount}
          className={cn(
            "h-10 rounded-xl border text-[13px] font-medium transition inline-flex items-center justify-center gap-1.5",
            discount > 0
              ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
              : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
          )}
          style={cartLength <= 1 ? { gridColumn: "1" } : {}}
        >
          <Percent className="w-3.5 h-3.5" />
          {discount > 0 ? `${discountLabel} off` : "Discount"}
        </button>
        <button
          type="button"
          onClick={onHold}
          disabled={cartLength === 0}
          className="h-10 rounded-xl bg-amber-500 text-white text-[13px] font-medium hover:bg-amber-600 transition disabled:opacity-50 disabled:pointer-events-none"
        >
          Hold
        </button>
      </div>

      <button
        type="button"
        onClick={onCheckout}
        disabled={cartLength === 0}
        className="w-full h-12 rounded-xl bg-sales text-white text-[15px] font-semibold hover:bg-sales/90 active:bg-sales/80 transition shadow-sm disabled:opacity-50 disabled:pointer-events-none"
      >
        Review Order
      </button>
    </div>
  );
}
