"use client";

import type { Product, ProductUnit } from "@/lib/pos/usePOS";
import { unitSellingPrice } from "@/lib/pos/usePOS";
import { formatCurrency } from "@/lib/currency";
import { Button, Modal } from "@/components/ui";

interface Props {
  product: Product;
  onSelect: (unit: ProductUnit) => void;
  onClose: () => void;
}

export default function UnitModal({ product, onSelect, onClose }: Props) {
  const units = [...(product.units || [])].sort((a, b) => Number(a.scale) - Number(b.scale));

  return (
    <Modal
      open
      onClose={onClose}
      title={`Select Selling Unit — ${product.name}`}
      description="Choose how this item is being sold. Unit prices can differ from the base unit."
      size="sm"
      footer={<Button variant="secondary" onClick={onClose}>Cancel</Button>}
    >
      <div className="space-y-2">
        {units.map((unit) => {
          const price = unitSellingPrice(product, unit);
          const isExtra = !unit.isBase && Number(unit.scale) !== 1;
          return (
            <button
              key={unit.id}
              type="button"
              onClick={() => onSelect(unit)}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-sales-light hover:border-sales/40 px-4 py-3 text-left transition dark:bg-slate-700/40 dark:border-slate-700"
            >
              <div className="min-w-0">
                <p className="font-medium text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  {unit.name}
                  {unit.isBase && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 dark:bg-slate-600 dark:text-slate-200">base</span>}
                  {unit.isDefault && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sales text-white">default</span>}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {unit.isBase
                    ? "Base selling unit"
                    : isExtra
                      ? `1 ${unit.name} = ${unit.scale} base units${unit.price != null ? " · custom price" : " · auto price"}`
                      : unit.price != null ? "Custom price" : "Same as base price"}
                </p>
              </div>
              <span className="font-bold text-sales shrink-0">{formatCurrency(price)}</span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
