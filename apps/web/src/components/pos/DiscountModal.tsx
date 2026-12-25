"use client";

import {formatCurrency} from "@/lib/currency";
import { Button, Input, Modal } from "@/components/ui";

interface DiscountModalProps {
  discount: number;
  discountType: "percent" | "fixed";
  onDiscountChange: (v: number) => void;
  onTypeChange: (v: "percent" | "fixed") => void;
  subtotal: number;
  onClose: () => void;
}

export default function DiscountModal({
  discount,
  discountType,
  onDiscountChange,
  onTypeChange,
  subtotal,
  onClose,
}: DiscountModalProps) {
  const computedValue = discountType === "percent" ? subtotal * (discount / 100) : discount;

  const clearDiscount = () => {
    onDiscountChange(0);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Add Discount"
      description="Apply a discount to the subtotal."
      size="sm"
      footer={
        <div className="w-full">
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={onClose}>
              Cancel
            </Button>
            <Button className="flex-1 bg-sales hover:bg-sales/90" onClick={onClose}>
              Apply
            </Button>
          </div>
          {discount > 0 && (
            <Button variant="danger-soft" size="sm" className="w-full mt-2" onClick={clearDiscount}>
              Remove Discount
            </Button>
          )}
        </div>
      }
    >
      <div className="flex gap-2 mb-4">
        <Button
          onClick={() => onTypeChange("fixed")}
          variant={discountType === "fixed" ? "primary" : "secondary"}
          size="sm"
          className={`flex-1 ${discountType === "fixed" ? "bg-sales" : "bg-slate-100 text-slate-600 hover:bg-slate-200 border-transparent dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600"}`}
        >
          Fixed Amount
        </Button>
        <Button
          onClick={() => onTypeChange("percent")}
          variant={discountType === "percent" ? "primary" : "secondary"}
          size="sm"
          className={`flex-1 ${discountType === "percent" ? "bg-sales" : "bg-slate-100 text-slate-600 hover:bg-slate-200 border-transparent dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600"}`}
        >
          Percentage (%)
        </Button>
      </div>

      <div className="space-y-3">
        <div>
          <label className="text-sm text-slate-500 dark:text-slate-400">{discountType === "fixed" ? "Amount" : "Percentage (%)"}</label>
          <Input
            type="number"
            min={0}
            max={discountType === "percent" ? 100 : subtotal}
            value={discount || ""}
            onChange={(e) => onDiscountChange(Math.max(0, Number(e.target.value)))}
            className="py-2.5 text-lg font-bold mt-1 focus:ring-sales"
            autoFocus
          />
        </div>

        <div className="bg-sales-light dark:bg-sales/10 rounded-xl p-3 flex justify-between items-center">
          <span className="text-sm text-slate-600 dark:text-slate-300">Discount Value</span>
          <span className="text-lg font-bold text-sales">{formatCurrency(computedValue)}</span>
        </div>

        <div className="bg-slate-50 dark:bg-slate-700/40 rounded-xl p-3 flex justify-between items-center">
          <span className="text-sm text-slate-600 dark:text-slate-300">Discounted Total</span>
          <span className="text-lg font-bold">{formatCurrency(Math.max(0, subtotal - computedValue))}</span>
        </div>
      </div>
    </Modal>
  );
}
