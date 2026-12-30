"use client";

import { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import { Search, ScanLine, Camera, SlidersHorizontal } from "lucide-react";
import type {Product, ProductUnit} from "@/lib/pos/usePOS";
import {formatCurrency} from "@/lib/currency";
import {cn} from "@/lib/utils";
import {barcodeMatchesQuery, barcodesMatch} from "@/lib/barcode";

export interface PosSearchBarProps {
  products: Product[];
  onAdd: (product: Product) => void;
  /** Called when a scanned code matches a selling-unit barcode (e.g. a case). */
  onAddUnit?: (product: Product, unit: ProductUnit) => void;
  onUnknownBarcode?: (barcode: string) => void;
  mode?: "retail" | "restaurant" | "cafe";
  scannerActive?: boolean;
  onToggleScanner?: () => void;
  filtersActive?: boolean;
  onToggleFilters?: () => void;
  autoFocus?: boolean;
  placeholder?: string;
  className?: string;
}

export default function PosSearchBar({
  products,
  onAdd,
  onAddUnit,
  onUnknownBarcode,
  mode = "restaurant",
  scannerActive,
  onToggleScanner,
  filtersActive,
  onToggleFilters,
  autoFocus,
  placeholder = "Search products by name...",
  className,
}: PosSearchBarProps) {
  const [value, setValue] = useState("");
  const [showResults, setShowResults] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeProducts = useMemo(
    () => products.filter((p) => p.isActive !== false),
    [products]
  );

  const findExactCode = useCallback(
    (raw: string): { product: Product; unit?: ProductUnit } | undefined => {
      const q = raw.trim().toLowerCase();
      if (!q) return undefined;
      const parent = activeProducts.find((p) =>
        barcodesMatch(p.barcode, raw) ||
        (p.sku && p.sku.trim().toLowerCase() === q) ||
        (p.variants || []).some((v) => barcodesMatch(v.barcode, raw) || (v.sku && v.sku.trim().toLowerCase() === q))
      );
      if (parent) return { product: parent };
      for (const p of activeProducts) {
        const unit = (p.units || []).find((u) => barcodesMatch(u.barcode, raw));
        if (unit) return { product: p, unit };
      }
      return undefined;
    },
    [activeProducts]
  );

  const deferredValue = useDeferredValue(value);
  const matches = useMemo(() => {
    const q = deferredValue.trim().toLowerCase();
    if (!q) return [];
    const exact = findExactCode(deferredValue);
    if (exact) return [exact.product];
    return activeProducts
      .filter((p) =>
        p.name.toLowerCase().includes(q) ||
        barcodeMatchesQuery(p.barcode, deferredValue) ||
        (p.sku && p.sku.toLowerCase().includes(q)) ||
        (p.variants || []).some((v) => barcodeMatchesQuery(v.barcode, deferredValue)) ||
        (p.units || []).some((u) => barcodeMatchesQuery(u.barcode, deferredValue))
      )
      .slice(0, 10);
  }, [deferredValue, activeProducts, findExactCode]);

  const runSearch = useCallback(() => {
    const q = value.trim().toLowerCase();
    if (!q) return;
    setShowResults(false);
    const exact = findExactCode(value);
    if (exact) {
      if (exact.unit && onAddUnit) onAddUnit(exact.product, exact.unit);
      else onAdd(exact.product);
      setValue("");
      return;
    }
    const nameMatch = activeProducts.find(
      (p) => p.name.toLowerCase().includes(q) || barcodeMatchesQuery(p.barcode, value)
    );
    if (nameMatch) {
      onAdd(nameMatch);
      setValue("");
      return;
    }
    if (mode === "retail" && onUnknownBarcode) onUnknownBarcode(value.trim());
  }, [value, mode, activeProducts, onAdd, onAddUnit, onUnknownBarcode, findExactCode]);

  const pick = (p: Product) => {
    onAdd(p);
    setValue("");
    setShowResults(false);
    inputRef.current?.focus();
  };

  return (
    <div className={cn("relative", className)}>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={value}
            autoFocus={autoFocus}
            placeholder={placeholder}
            onChange={(e) => {
              setValue(e.target.value);
              setShowResults(true);
            }}
            onFocus={() => setShowResults(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter") runSearch();
              if (e.key === "Escape") setShowResults(false);
            }}
            className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-sales transition"
          />
        </div>

        <button
          type="button"
          onClick={runSearch}
          title={mode === "retail" ? "Look up barcode / SKU" : "Search"}
          className="shrink-0 inline-flex items-center justify-center w-11 h-11 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
        >
          <ScanLine className="w-5 h-5" />
        </button>

        {onToggleScanner && (
          <button
            type="button"
            onClick={onToggleScanner}
            title={scannerActive ? "Stop camera" : "Scan barcode with camera"}
            className={cn(
              "shrink-0 inline-flex items-center justify-center w-11 h-11 rounded-xl border transition",
              scannerActive
                ? "bg-red-600 text-white border-red-600"
                : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
            )}
          >
            <Camera className="w-5 h-5" />
          </button>
        )}

        {onToggleFilters && (
          <button
            type="button"
            onClick={onToggleFilters}
            title="Filters"
            className={cn(
              "shrink-0 inline-flex items-center justify-center w-11 h-11 rounded-xl border transition",
              filtersActive
                ? "bg-sales text-white border-sales"
                : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
            )}
          >
            <SlidersHorizontal className="w-5 h-5" />
          </button>
        )}
      </div>

      {showResults && value.trim().length > 0 && (
        <div className="absolute z-30 top-full mt-1 left-0 right-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-64 overflow-y-auto">
          {matches.length > 0 ? (
            matches.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => pick(p)}
                className="w-full text-left px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-700 transition flex items-center justify-between border-b border-slate-50 dark:border-slate-700 last:border-0"
              >
                <div className="min-w-0">
                  <p className="font-medium text-sm text-slate-700 dark:text-slate-200 truncate">{p.name}</p>
                  <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                    {p.category?.name || p.type || p.sku || p.barcode || ""}
                  </p>
                </div>
                <span className="font-semibold text-sm text-slate-800 dark:text-slate-100 ml-3 shrink-0">
                  {formatCurrency(p.sellingPrice)}
                </span>
              </button>
            ))
          ) : (
            <div className="px-4 py-6 text-center text-sm text-slate-400">
              {mode === "retail"
                ? "No products found. Press Enter to create one."
                : "No products found"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
