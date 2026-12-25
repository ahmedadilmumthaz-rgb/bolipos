"use client";

import {useState} from "react";
import { ShoppingCart, ChevronRight } from "lucide-react";
import CartPanel, { type CartPanelProps } from "./CartPanel";
import {formatCurrency} from "@/lib/currency";

/**
 * Mobile-only cart: a floating summary bar + slide-over drawer.
 * Hidden on md+ (the desktop PosCart lives in the PosShell right column).
 */
export default function PosMobileCart(props: CartPanelProps) {
  const [open, setOpen] = useState(false);
  const { cart, grandTotal } = props;
  const itemCount = cart.reduce((s, c) => s + c.qty, 0);

  return (
    <>
      {cart.length > 0 && (
        <div className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(0,0,0,0.08)]">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="w-full h-12 rounded-xl bg-sales text-white font-semibold flex items-center justify-between px-4 hover:bg-sales/90 active:bg-sales/80 transition"
          >
            <span className="flex items-center gap-2 text-sm">
              <ShoppingCart className="w-4 h-4" />
              {itemCount} item{itemCount !== 1 ? "s" : ""}
            </span>
            <span className="flex items-center gap-1 text-[15px]">
              {formatCurrency(grandTotal)}
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}

      {open && (
        <div className="md:hidden fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 right-0 w-full max-w-md bg-white dark:bg-slate-800 flex flex-col animate-slide-in-right shadow-2xl">
            <div className="flex-1 min-h-0 p-4 flex flex-col">
              <CartPanel {...props} onClose={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
