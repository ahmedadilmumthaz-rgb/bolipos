"use client";

import {useState} from "react";
import {HeldSale} from "@/lib/pos/usePOS";
import {formatCurrency} from "@/lib/currency";
import { Button, Modal } from "@/components/ui";

interface HeldSalesPanelProps {
  heldSales: HeldSale[];
  onResume: (sale: HeldSale) => void;
  onDiscard: (id: string) => void;
  onClose: () => void;
}

export default function HeldSalesPanel({ heldSales, onResume, onDiscard, onClose }: HeldSalesPanelProps) {
  const [confirmDiscardId, setConfirmDiscardId] = useState<string | null>(null);

  return (
    <Modal
      open
      onClose={onClose}
      title="Held Sales"
      size="sm"
      align="end"
    >
      <div className="space-y-3">
        {heldSales.length === 0 && (
          <p className="text-center text-slate-400 dark:text-slate-500 py-10">No held sales.</p>
        )}

        {heldSales.map((sale) => {
            const itemCount = sale.items?.length || 0;
            const time = new Date(sale.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            const label = sale.customer?.name || sale.note || `Sale #${sale.id.slice(0, 6).toUpperCase()}`;

            return (
              <div key={sale.id} className="bg-slate-50 dark:bg-slate-700/40 rounded-2xl p-4">
                <div className="flex items-start justify-between mb-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold truncate text-slate-800 dark:text-slate-100">{label}</p>
                    <p className="text-xs text-slate-400 dark:text-slate-500">
                      {itemCount} item{itemCount !== 1 ? "s" : ""} &middot; {time}
                    </p>
                  </div>
                  <span className="text-lg font-bold ml-3 text-slate-900 dark:text-slate-50">{formatCurrency(sale.total)}</span>
                </div>
                {sale.items && sale.items.length > 0 && (
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-3 space-y-0.5">
                    {sale.items.slice(0, 3).map((item, i) => (
                      <div key={i} className="truncate">{item.quantity}x {item.productName}</div>
                    ))}
                    {sale.items.length > 3 && <div className="text-slate-400 dark:text-slate-500">+{sale.items.length - 3} more</div>}
                  </div>
                )}
                <div className="flex gap-2">
                  <Button size="sm" className="flex-1" onClick={() => onResume(sale)}>
                    Resume
                  </Button>
                  <Button variant="danger-soft" size="sm" onClick={() => setConfirmDiscardId(sale.id)}>
                    Discard
                  </Button>
                </div>

                {confirmDiscardId === sale.id && (
                  <div className="mt-3 p-3 bg-red-50 rounded-xl border border-red-200">
                    <p className="text-sm text-red-700 font-medium mb-2">Discard this held sale? This cannot be undone.</p>
                    <div className="flex gap-2">
                      <Button variant="danger" size="sm" className="flex-1" onClick={() => { onDiscard(sale.id); setConfirmDiscardId(null); }}>
                        Yes, Discard
                      </Button>
                      <Button variant="secondary" size="sm" className="flex-1" onClick={() => setConfirmDiscardId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
      </div>
    </Modal>
  );
}
