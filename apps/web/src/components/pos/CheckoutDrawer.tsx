"use client";

import {useState, useEffect} from "react";
import {X} from "lucide-react";
import type { Customer, CartItem, Waiter } from "@/lib/pos/usePOS";
import {formatCurrency} from "@/lib/currency";
import {api, cachedGet} from "@/lib/api";
import { Button, Input, Drawer } from "@/components/ui";

const DEFAULT_QUICK_AMOUNTS = [100, 200, 500, 1000, 2000, 5000];

interface CheckoutDrawerProps {
  cart: CartItem[];
  subtotal: number;
  discount: number;
  tax: number;
  taxName?: string;
  taxInclusive?: boolean;
  grandTotal: number;
  customers: Customer[];
  selectedCustomer: Customer | null;
  waiters?: Waiter[];
  onCheckout: (paymentMethod: string, amountTendered?: number, tip?: number, waiterId?: string) => Promise<boolean>;
  onClose: () => void;
}

const PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "credit", label: "Customer Credit" },
];

export default function CheckoutDrawer({
  cart,
  subtotal,
  discount,
  tax,
  taxName,
  taxInclusive,
  grandTotal,
  customers,
  selectedCustomer,
  waiters = [],
  onCheckout,
  onClose,
}: CheckoutDrawerProps) {
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [amountTendered, setAmountTendered] = useState(grandTotal);
  const [tip, setTip] = useState(0);
  const [waiterId, setWaiterId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [quickAmounts, setQuickAmounts] = useState<number[]>(DEFAULT_QUICK_AMOUNTS);

  useEffect(() => {
    cachedGet<any>("/settings").then((s) => {
      if (!s?.quickCashAmounts) return;
      try {
        const arr = JSON.parse(s.quickCashAmounts);
        if (Array.isArray(arr)) {
          setQuickAmounts(arr.filter((n: any) => typeof n === "number" && isFinite(n) && n > 0));
        }
      } catch {}
    }).catch(() => {});
  }, []);

  const changeDue = Math.max(0, amountTendered - grandTotal);

  const customer = selectedCustomer
    ? customers.find((c) => c.id === selectedCustomer.id)
    : null;
  const remainingCredit = customer
    ? customer.creditLimit - customer.outstandingBalance
    : 0;
  const exceedsCredit =
    customer && grandTotal > remainingCredit;
  const needsCustomer = paymentMethod === "credit" && !customer;

  const handleConfirm = async () => {
    setError("");
    setLoading(true);
    const tendered = paymentMethod === "cash" ? amountTendered : undefined;
    const ok = await onCheckout(paymentMethod, tendered, tip || undefined, waiterId || undefined);
    if (ok) {
      onClose();
    } else {
      setError("Sale failed. Please try again.");
    }
    setLoading(false);
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title="Review Order"
      footer={
        <div className="flex gap-3 w-full">
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="flex-1 bg-sales hover:bg-sales/90"
            onClick={handleConfirm}
            disabled={
              loading ||
              cart.length === 0 ||
              needsCustomer ||
              (paymentMethod === "cash" && amountTendered < grandTotal)
            }
            loading={loading}
          >
            {loading ? "Processing..." : "Confirm Sale"}
          </Button>
        </div>
      }
    >
      {error && (
        <div className="mb-4 flex items-center gap-2 text-sm text-rose-600 bg-rose-50 dark:bg-rose-950/40 rounded-lg px-3 py-2">
          <X className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {/* Sale Items Summary */}
      <div className="bg-slate-50 dark:bg-slate-700/40 rounded-2xl p-4 space-y-2 mb-4">
        {cart.map((item, i) => (
          <div key={i} className="flex justify-between text-sm">
            <span>
              {item.name} x{item.qty}
            </span>
            <span className="font-medium">
              {formatCurrency(item.totalPrice)}
            </span>
          </div>
        ))}
        <div className="border-t border-slate-200 dark:border-slate-600 pt-3 mt-3 space-y-1">
          <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Subtotal</span>
            <span>{formatCurrency(subtotal)}</span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Discount</span>
              <span>-{formatCurrency(discount)}</span>
            </div>
          )}
          {tax > 0 && (
            <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{taxName || "Tax"}{taxInclusive ? " (included)" : ""}</span>
              <span>{taxInclusive ? "" : "+"}{formatCurrency(tax)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-base border-t border-slate-300 dark:border-slate-600 pt-2">
            <span>Total</span>
            <span>{formatCurrency(grandTotal)}</span>
          </div>
        </div>
      </div>

      {/* Payment Method */}
      <div className="mb-4">
        <label className="text-sm font-medium text-slate-700 dark:text-slate-200 mb-2 block">
          Payment Method
        </label>
        <div className="grid grid-cols-2 gap-2">
          {PAYMENT_METHODS.map((pm) => (
            <Button
              key={pm.value}
              onClick={() => setPaymentMethod(pm.value)}
              variant={paymentMethod === pm.value ? "primary" : "secondary"}
              className={`py-3 ${paymentMethod === pm.value ? "bg-sales" : ""}`}
            >
              {pm.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Cash: Amount Tendered */}
      {paymentMethod === "cash" && (
        <div className="mb-4">
          <label className="text-sm text-slate-500 dark:text-slate-400">Amount Tendered</label>
          <Input
            type="number"
            value={amountTendered || ""}
            onChange={(e) => setAmountTendered(Number(e.target.value))}
            className="py-3 text-lg font-bold mt-1 focus:ring-sales"
            autoFocus
          />
          <div className="flex gap-1.5 mt-2 flex-wrap">
            {quickAmounts.map((amt) => (
              <Button
                key={amt}
                variant="secondary"
                size="sm"
                className="py-1.5 bg-slate-100 hover:bg-slate-200 border-transparent dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600"
                onClick={() => setAmountTendered(amt)}
              >
                {formatCurrency(amt)}
              </Button>
            ))}
            <Button
              variant="secondary"
              size="sm"
              className="py-1.5 bg-sales-light text-sales hover:bg-sales/20 border-transparent"
              onClick={() => setAmountTendered(grandTotal)}
            >
              Exact
            </Button>
          </div>
          {changeDue > 0 && (
            <div className="bg-green-50 dark:bg-green-950/40 rounded-xl p-3 mt-2 text-center">
              <p className="text-sm text-green-600 dark:text-green-400">Change Due</p>
              <p className="text-xl font-bold text-green-700 dark:text-green-300">
                {formatCurrency(changeDue)}
              </p>
            </div>
          )}
          {paymentMethod === "cash" && amountTendered < grandTotal && (
            <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 rounded-lg px-3 py-2 mt-2">
              Amount tendered is less than the total.
            </p>
          )}
        </div>
      )}

      {/* Credit: Customer Account Info */}
      {paymentMethod === "credit" && (
        <div className="mb-4">
          {customer ? (
            <div className="bg-amber-50 dark:bg-amber-950/40 rounded-xl p-4 space-y-2">
              <p className="text-sm font-medium">{customer.name}</p>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">Outstanding Balance</span>
                <span className="font-medium">
                  {formatCurrency(customer.outstandingBalance)}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">Credit Limit</span>
                <span className="font-medium">
                  {formatCurrency(customer.creditLimit)}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500 dark:text-slate-400">Remaining</span>
                <span className="font-medium">
                  {formatCurrency(remainingCredit)}
                </span>
              </div>
              <div className="border-t border-amber-200 pt-2 flex justify-between text-sm font-bold">
                <span>After this sale</span>
                <span>
                  {formatCurrency(customer.outstandingBalance + grandTotal)}
                </span>
              </div>
              {exceedsCredit && (
                <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 rounded-lg px-3 py-2">
                  This sale exceeds the customer&apos;s remaining credit limit.
                  You can still proceed.
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 rounded-xl px-4 py-3">
              Please select a customer before using Customer Credit.
            </p>
          )}
        </div>
      )}

      {/* Bank Transfer Info */}
      {paymentMethod === "bank_transfer" && (
        <div className="mb-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl p-4">
          <p className="text-sm font-medium text-amber-800 dark:text-amber-200 mb-1">Bank Transfer</p>
          <p className="text-xs text-amber-700 dark:text-amber-300">Please transfer the total amount to the store's bank account. You'll need to upload the payment proof after the sale is completed. The sale will be marked as pending until verified by an admin.</p>
        </div>
      )}

      {/* Tip */}
      <div className="mb-4">
        <label className="text-sm font-medium text-slate-700 dark:text-slate-200 mb-2 block">
          Tip
        </label>
        <div className="flex gap-1.5 flex-wrap">
          {[0, 5, 10, 20, 50].map((amt) => (
            <Button
              key={amt}
              variant={tip === amt ? "primary" : "secondary"}
              size="sm"
              className={`py-1.5 ${tip === amt ? "bg-sales" : "bg-slate-100 hover:bg-slate-200 border-transparent dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600"}`}
              onClick={() => setTip(amt)}
            >
              {amt === 0 ? "No Tip" : formatCurrency(amt)}
            </Button>
          ))}
        </div>
        {tip > 0 && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Tip will be recorded for the waiter's performance report.
          </p>
        )}
      </div>

      {/* Waiter */}
      {waiters.length > 0 && (
        <div className="mb-4">
          <label className="text-sm font-medium text-slate-700 dark:text-slate-200 mb-2 block">
            Waiter
          </label>
          <select
            value={waiterId}
            onChange={(e) => setWaiterId(e.target.value)}
            className="w-full px-3 py-3 rounded-xl border border-slate-200 dark:border-slate-600 dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-sales"
          >
            <option value="">No waiter assigned</option>
            {waiters.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        </div>
      )}
    </Drawer>
  );
}