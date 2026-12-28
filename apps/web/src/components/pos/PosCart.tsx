"use client";

import type { Customer, CartItem, Waiter } from "@/lib/pos/usePOS";
import SplitBillModal from "@/components/SplitBillModal";
import DiscountModal from "@/components/pos/DiscountModal";
import PaymentVerification from "@/components/pos/PaymentVerification";
import CheckoutDrawer from "@/components/pos/CheckoutDrawer";
import CartPanel, { type CartPanelProps } from "./CartPanel";
import {Card} from "@/components/ui";

export interface PosCartProps extends CartPanelProps {
  saleLoading: boolean;
  handleCheckout: (paymentMethod: string, amountTendered?: number, tip?: number, waiterId?: string) => Promise<boolean>;
  showCheckout: boolean;
  setShowCheckout: (v: boolean) => void;
  showSplit: boolean;
  setShowSplit: (v: boolean) => void;
  handleSplitComplete: (splits: { method: string; amount: number }[]) => void;
  waiters?: Waiter[];
  completedSale: {
    id?: string;
    items: { name: string; qty: number; totalPrice: number }[];
    subtotal: number;
    discount: number;
    tax: number;
    total: number;
    paymentMethod: string;
    customerName?: string;
    tableName?: string;
  } | null;
  dismissCompletedSale: () => void;
  tableName?: string;
}

export default function PosCart({
  cart,
  subtotal,
  discount,
  discountType,
  setDiscount,
  setDiscountType,
  showDiscount,
  setShowDiscount,
  totalTax,
  taxName,
  taxInclusive,
  grandTotal,
  customers,
  selectedCustomer,
  saleLoading: _saleLoading,
  handleCheckout,
  showCheckout,
  setShowCheckout,
  showSplit,
  setShowSplit,
  handleSplitComplete,
  completedSale,
  dismissCompletedSale,
  waiters = [],
  tableName,
  ...panelProps
}: PosCartProps) {
  return (
    <Card className="w-full h-full flex flex-col overflow-hidden p-4 md:p-5 rounded-3xl">
      <CartPanel
        {...panelProps}
        cart={cart}
        subtotal={subtotal}
        grandTotal={grandTotal}
        discount={discount}
        discountType={discountType}
        setDiscount={setDiscount}
        setDiscountType={setDiscountType}
        showDiscount={showDiscount}
        setShowDiscount={setShowDiscount}
        totalTax={totalTax}
        taxName={taxName}
        taxInclusive={taxInclusive}
        customers={customers}
        selectedCustomer={selectedCustomer}
      />

      {showDiscount && (
        <DiscountModal
          discount={discount}
          discountType={discountType}
          onDiscountChange={setDiscount}
          onTypeChange={setDiscountType}
          subtotal={subtotal}
          onClose={() => setShowDiscount(false)}
        />
      )}

      {showCheckout && (
        <CheckoutDrawer
          cart={cart}
          subtotal={subtotal}
          discount={discount}
          tax={totalTax}
          taxName={taxName}
          taxInclusive={taxInclusive}
          grandTotal={grandTotal}
          customers={customers}
          selectedCustomer={selectedCustomer}
          waiters={waiters}
          onCheckout={handleCheckout}
          onClose={() => setShowCheckout(false)}
        />
      )}

      {showSplit && (
        <SplitBillModal
          total={grandTotal}
          items={cart.map((c) => ({
            name: c.name,
            price: c.basePrice,
            qty: c.qty,
            totalPrice: c.totalPrice,
          }))}
          onClose={() => setShowSplit(false)}
          onComplete={handleSplitComplete}
        />
      )}

      {completedSale && (
        <PaymentVerification
          saleData={completedSale}
          customerName={completedSale.customerName}
          tableName={completedSale.tableName || tableName}
          onClose={dismissCompletedSale}
        />
      )}
    </Card>
  );
}
