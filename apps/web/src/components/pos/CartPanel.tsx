"use client";

import {useState} from "react";
import {ClipboardList} from "lucide-react";
import type { Customer, CartItem, HeldSale, Product } from "@/lib/pos/usePOS";
import CartItemRow from "./CartItemRow";
import CartTotals from "./CartTotals";
import CartEmptyState from "./CartEmptyState";
import { Button, Input, Modal } from "@/components/ui";

export interface CartPanelProps {
  cart: CartItem[];
  discount: number;
  setDiscount: (v: number) => void;
  discountType: "percent" | "fixed";
  setDiscountType: (v: "percent" | "fixed") => void;
  showDiscount: boolean;
  setShowDiscount: (v: boolean) => void;
  totalTax: number;
  taxName?: string;
  taxInclusive?: boolean;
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
  subtotal: number;
  grandTotal: number;
  updateQty: (index: number, delta: number) => void;
  setQty: (index: number, qty: number) => void;
  setItemNote: (index: number, note: string) => void;
  setItemCourse?: (index: number, course: string) => void;
  setItemSeat?: (index: number, seat: string) => void;
  heldSales: HeldSale[];
  heldSalesCount: number;
  onHoldSale: () => void;
  onOpenHeldSales: () => void;
  onQuickAddCustomer: (name: string, phone?: string) => Promise<boolean>;
  onShowDiscount: () => void;
  onShowSplit: () => void;
  onShowCheckout: () => void;
  onQuickAddProduct?: (product: Product) => void;
  products?: Product[];
  mode?: "retail" | "restaurant" | "cafe";
  onClose?: () => void;
}

export default function CartPanel({
  cart,
  discount,
  discountType,
  totalTax,
  taxName,
  taxInclusive,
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
  subtotal,
  grandTotal,
  updateQty,
  setQty,
  setItemNote,
  setItemCourse,
  setItemSeat,
  heldSales,
  heldSalesCount,
  onHoldSale,
  onOpenHeldSales,
  onQuickAddCustomer,
  onShowDiscount,
  onShowSplit,
  onShowCheckout,
  onQuickAddProduct,
  products,
  mode,
  onClose,
}: CartPanelProps) {
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [qaName, setQaName] = useState("");
  const [qaPhone, setQaPhone] = useState("");
  const [qaLoading, setQaLoading] = useState(false);

  const handleQuickAdd = async () => {
    if (!qaName.trim() || qaLoading) return;
    setQaLoading(true);
    const ok = await onQuickAddCustomer(qaName.trim(), qaPhone.trim() || undefined);
    setQaLoading(false);
    if (ok) {
      setShowQuickAdd(false);
      setQaName("");
      setQaPhone("");
    }
  };

  const removeItem = (index: number) => updateQty(index, -cart[index].qty);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between pb-3 flex-shrink-0">
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
          Current Sale
        </h2>
        <div className="flex items-center gap-2">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 dark:hover:text-slate-200 transition"
              aria-label="Close cart"
            >
              ✕
            </button>
          )}
          <button
            type="button"
            onClick={onOpenHeldSales}
            className="relative inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 font-medium"
          >
            <ClipboardList className="w-4 h-4" />
            Held
            {heldSalesCount > 0 && (
              <span className="absolute -top-1.5 -right-3 w-2.5 h-2.5 bg-red-500 rounded-full animate-pulse" />
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-[160px] overflow-y-auto space-y-2">
        {cart.length === 0 ? (
          <CartEmptyState
            heldSales={heldSales}
            onResume={() => onOpenHeldSales()}
            onOpenHeld={onOpenHeldSales}
            onQuickAddProduct={onQuickAddProduct}
            products={products}
            mode={mode}
          />
        ) : (
          cart.map((item, index) => (
            <CartItemRow
              key={`${item.productId}-${index}`}
              item={item}
              index={index}
              updateQty={updateQty}
              onSetQty={setQty}
              onSetNote={setItemNote}
              onRemove={removeItem}
              onSetCourse={setItemCourse}
              onSetSeat={setItemSeat}
            />
          ))
        )}
      </div>

      <div className="flex-shrink-0 sticky bottom-0 pt-3 mt-3 border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
        <CartTotals
          subtotal={subtotal}
          totalTax={totalTax}
          taxName={taxName}
          taxInclusive={taxInclusive}
          discount={discount}
          discountType={discountType}
          grandTotal={grandTotal}
          customers={customers}
          selectedCustomer={selectedCustomer}
          setSelectedCustomer={setSelectedCustomer}
          customerSearch={customerSearch}
          setCustomerSearch={setCustomerSearch}
          customerDropdownOpen={customerDropdownOpen}
          setCustomerDropdownOpen={setCustomerDropdownOpen}
          pointsToRedeem={pointsToRedeem}
          setPointsToRedeem={setPointsToRedeem}
          redeemValue={redeemValue}
          setRedeemValue={setRedeemValue}
          cartLength={cart.length}
          onShowDiscount={onShowDiscount}
          onShowSplit={onShowSplit}
          onHold={onHoldSale}
          onCheckout={onShowCheckout}
          onQuickAddCustomer={() => setShowQuickAdd(true)}
        />
      </div>

      {showQuickAdd && (
        <Modal
          open
          onClose={() => setShowQuickAdd(false)}
          title="Quick Add Customer"
          description="Add a customer to this sale."
          size="sm"
          footer={
            <div className="flex gap-3 w-full">
              <Button variant="secondary" className="flex-1" onClick={() => setShowQuickAdd(false)}>
                Cancel
              </Button>
              <Button
                variant="success"
                className="flex-1 bg-success hover:bg-success/90"
                onClick={handleQuickAdd}
                disabled={qaLoading || !qaName.trim()}
              >
                {qaLoading ? "Adding..." : "Add Customer"}
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="text-sm text-slate-500 dark:text-slate-400">Name *</label>
              <Input type="text" value={qaName} onChange={(e) => setQaName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !qaLoading && qaName.trim()) { e.preventDefault(); handleQuickAdd(); } }}
                placeholder="Customer name"
                className="mt-1 focus:ring-success"
                autoFocus
              />
            </div>
            <div>
              <label className="text-sm text-slate-500 dark:text-slate-400">Phone (optional)</label>
              <Input type="tel" value={qaPhone} onChange={(e) => setQaPhone(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !qaLoading && qaName.trim()) { e.preventDefault(); handleQuickAdd(); } }}
                placeholder="Phone number"
                className="mt-1 focus:ring-success"
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
