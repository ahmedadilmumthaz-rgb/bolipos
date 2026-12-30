"use client";

import { memo, useEffect, useState } from "react";
import { Minus, Plus, Trash2, StickyNote } from "lucide-react";
import type {CartItem} from "@/lib/pos/usePOS";
import {formatCurrency} from "@/lib/currency";
import {cn} from "@/lib/utils";

export interface CartItemRowProps {
  item: CartItem;
  index: number;
  updateQty: (index: number, delta: number) => void;
  onSetQty: (index: number, qty: number) => void;
  onSetNote: (index: number, note: string) => void;
  onRemove: (index: number) => void;
  onSetCourse?: (index: number, course: string) => void;
  onSetSeat?: (index: number, seat: string) => void;
}

const COURSES = ["Starter", "Main", "Dessert"];

function formatQty(qty: number): string {
  return Number.isInteger(qty) ? String(qty) : String(Math.round(qty * 1000) / 1000);
}

function CartItemRowBase({ item, index, updateQty, onSetQty, onSetNote, onRemove, onSetCourse, onSetSeat }: CartItemRowProps) {
  const [noteOpen, setNoteOpen] = useState(false);
  const [qtyText, setQtyText] = useState(formatQty(item.qty));
  const mods = item.modifiers.map((m) => m.name).join(", ");
  const step = item.allowDecimal ? 0.1 : 1;

  useEffect(() => {
    setQtyText(formatQty(item.qty));
  }, [item.qty]);

  const handleQtyChange = (raw: string) => {
    let next = raw;
    if (item.allowDecimal) {
      next = raw.replace(/[^\d.]/g, "");
      const parts = next.split(".");
      if (parts.length > 2) next = parts[0] + "." + parts.slice(1).join("");
      if (next.startsWith(".")) next = "0" + next;
    } else {
      next = raw.replace(/[^\d]/g, "");
    }
    setQtyText(next);
    const parsed = parseFloat(next);
    if (Number.isFinite(parsed) && parsed > 0) {
      onSetQty(index, item.allowDecimal ? Math.round(parsed * 1000) / 1000 : Math.round(parsed));
    }
  };

  const handleQtyBlur = () => {
    const parsed = parseFloat(qtyText);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setQtyText(formatQty(item.qty));
      return;
    }
    const value = item.allowDecimal ? Math.round(parsed * 1000) / 1000 : Math.round(parsed);
    if (value !== item.qty) onSetQty(index, value);
    setQtyText(formatQty(value));
  };

  return (
    <div className="bg-slate-50 dark:bg-slate-700/40 rounded-xl px-3 py-2.5 border border-transparent dark:border-slate-700">
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <p className="font-medium text-sm text-slate-800 dark:text-slate-100 leading-snug">
            {item.name}
          </p>
          {mods && (
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{mods}</p>
          )}
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
            {formatCurrency(item.basePrice)}
          </p>
          {item.note && (
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 italic truncate">
              “{item.note}”
            </p>
          )}
        </div>

        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => updateQty(index, -step)}
              className="w-9 h-9 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-300 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-600 transition"
              aria-label="Decrease quantity"
            >
              <Minus className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 px-1.5 focus-within:ring-2 focus-within:ring-sales">
              <input
                type="text"
                inputMode={item.allowDecimal ? "decimal" : "numeric"}
                value={qtyText}
                onChange={(e) => handleQtyChange(e.target.value)}
                onBlur={handleQtyBlur}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                className="w-12 h-9 bg-transparent text-center text-sm font-semibold text-slate-800 dark:text-slate-100 outline-none"
                aria-label="Quantity"
              />
              {item.unitLabel && (
                <span className="text-[10px] font-medium text-slate-400 pr-0.5 max-w-[52px] truncate" title={item.unitLabel}>
                  {item.unitLabel}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => updateQty(index, step)}
              className="w-9 h-9 rounded-lg bg-sales text-white flex items-center justify-center hover:bg-sales/90 transition"
              aria-label="Increase quantity"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm text-slate-800 dark:text-slate-100">
              {formatCurrency(item.totalPrice)}
            </span>
            <button
              type="button"
              onClick={() => setNoteOpen((v) => !v)}
              className={cn(
                "w-10 h-10 rounded-lg flex items-center justify-center transition",
                noteOpen
                  ? "bg-sales/10 text-sales dark:bg-sales/20 dark:text-sales"
                  : "text-slate-400 hover:text-slate-600 hover:bg-slate-200 dark:hover:bg-slate-600"
              )}
              aria-label="Add note"
            >
              <StickyNote className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onRemove(index)}
              className="w-10 h-10 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 flex items-center justify-center transition"
              aria-label="Remove item"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {noteOpen && (
        <input
          type="text"
          value={item.note || ""}
          placeholder="Add a note for this item..."
          onChange={(e) => onSetNote(index, e.target.value)}
          className="mt-2 w-full h-9 px-3 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-xs text-slate-700 dark:text-slate-200 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-sales transition"
        />
      )}

      {(onSetCourse || onSetSeat) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {onSetCourse && (
            COURSES.map((course) => (
              <button
                key={course}
                type="button"
                onClick={() => onSetCourse(index, item.course === course ? "" : course)}
                className={cn(
                  "px-2 py-1 rounded-md text-[10px] font-medium border transition",
                  item.course === course
                    ? "bg-sales border-sales text-white"
                    : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                )}
              >
                {course}
              </button>
            ))
          )}
          {onSetSeat && (
            <select
              value={item.seatNumber || ""}
              onChange={(e) => onSetSeat(index, e.target.value)}
              className="px-2 py-1 rounded-md text-[10px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-300 outline-none"
            >
              <option value="">Seat…</option>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={`Seat ${n}`}>{`Seat ${n}`}</option>
              ))}
            </select>
          )}
        </div>
      )}
    </div>
  );
}

export const CartItemRow = memo(CartItemRowBase);
export default CartItemRow;
