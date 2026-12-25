"use client";

import type { Product, Modifier } from "@/lib/pos/usePOS";
import {formatCurrency} from "@/lib/currency";
import { Button, Modal } from "@/components/ui";

interface ModifierModalProps {
  product: Product;
  tempModifiers: { groupId: string; selections: Modifier[] }[];
  onToggle: (groupId: string, modifier: Modifier) => void;
  onAdd: () => void;
  onCancel: () => void;
}

export default function ModifierModal({
  product,
  tempModifiers,
  onToggle,
  onAdd,
  onCancel,
}: ModifierModalProps) {
  return (
    <Modal
      open
      onClose={onCancel}
      title={product.name}
      description={`Base: ${formatCurrency(product.sellingPrice)}`}
      size="md"
      footer={
        <div className="flex gap-3 w-full">
          <Button variant="secondary" className="flex-1" onClick={onCancel}>
            Cancel
          </Button>
          <Button className="flex-1 bg-sales hover:bg-sales/90" onClick={onAdd}>
            Add to Cart
          </Button>
        </div>
      }
    >
      {tempModifiers.map((group) => {
          const groupDef = product.modifierGroups?.find(
            (g) => g.id === group.groupId
          );
          if (!groupDef) return null;
          return (
            <div key={group.groupId} className="mb-5">
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-semibold text-sm text-slate-800 dark:text-slate-100">{groupDef.name}</h4>
                {groupDef.required && (
                  <span className="text-xs text-red-500">Required</span>
                )}
              </div>
              <div className="space-y-2">
                {groupDef.modifiers.map((mod) => {
                  const isSelected = group.selections.some(
                    (s) => s.id === mod.id
                  );
                  return (
                    <Button
                      key={mod.id}
                      onClick={() => onToggle(group.groupId, mod)}
                      variant={isSelected ? "primary" : "secondary"}
                      className={`w-full justify-between ${
                        isSelected
                          ? "bg-sales"
                          : "bg-slate-50 hover:bg-slate-100 border-transparent dark:bg-slate-700/40 dark:hover:bg-slate-700"
                      }`}
                    >
                      <span>{mod.name}</span>
                      {mod.price > 0 && <span>+{formatCurrency(mod.price)}</span>}
                    </Button>
                  );
                })}
              </div>
            </div>
          );
        })}
    </Modal>
  );
}
