"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Plus, Search, Trash2, UserPlus, X } from "lucide-react";
import { usePOS, type Product, type ProductUnit, type HeldSale } from "@/lib/pos/usePOS";
import { findProductAndUnitByCode } from "@/lib/barcode";
import { formatCurrency } from "@/lib/currency";
import { useToast } from "@/components/Toast";
import { Button, Input, Modal } from "@/components/ui";
import UnitModal from "@/components/pos/UnitModal";
import ModifierModal from "@/components/pos/ModifierModal";
import DiscountModal from "@/components/pos/DiscountModal";
import PaymentVerification from "@/components/pos/PaymentVerification";
import HeldSalesPanel from "@/components/pos/HeldSalesPanel";
import BarcodeScannerModal from "@/components/BarcodeScannerModal";

type PosState = ReturnType<typeof usePOS>;

const PAYMENT_METHODS = [
  { key: "cash", label: "Cash" },
  { key: "card", label: "Card" },
  { key: "bank_transfer", label: "Bank Transfer" },
  { key: "credit", label: "Credit" },
  { key: "mobile", label: "Mobile Wallet" },
];

function formatQty(qty: number) {
  return Number.isInteger(qty) ? String(qty) : String(Math.round(qty * 1000) / 1000);
}

function QtyInput({ value, allowDecimal, onChange, className }: { value: number; allowDecimal?: boolean; onChange: (n: number) => void; className?: string }) {
  const [text, setText] = useState(formatQty(value));
  useEffect(() => { setText(formatQty(value)); }, [value]);
  return (
    <input
      type="text"
      inputMode={allowDecimal ? "decimal" : "numeric"}
      value={text}
      onChange={(e) => {
        let next = e.target.value;
        if (allowDecimal) {
          next = next.replace(/[^\d.]/g, "");
          const parts = next.split(".");
          if (parts.length > 2) next = parts[0] + "." + parts.slice(1).join("");
        } else {
          next = next.replace(/[^\d]/g, "");
        }
        setText(next);
        const n = parseFloat(next);
        if (Number.isFinite(n) && n > 0) onChange(allowDecimal ? Math.round(n * 1000) / 1000 : Math.round(n));
      }}
      onBlur={() => {
        const n = parseFloat(text);
        if (!Number.isFinite(n) || n <= 0) setText(formatQty(value));
        else setText(formatQty(allowDecimal ? Math.round(n * 1000) / 1000 : Math.round(n)));
      }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className={className || "w-16 h-9 px-2 text-center rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm font-semibold outline-none focus:ring-2 focus:ring-sales"}
      aria-label="Quantity"
    />
  );
}

function PriceInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText(String(value)); }, [value]);
  const commit = (raw: string) => {
    const n = parseFloat(raw);
    if (Number.isFinite(n) && n >= 0) onChange(Math.round(n * 100) / 100);
    else setText(String(value));
  };
  return (
    <input
      type="number"
      step="0.01"
      min="0"
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        const n = parseFloat(raw);
        if (Number.isFinite(n) && n >= 0) onChange(Math.round(n * 100) / 100);
      }}
      onBlur={(e) => commit(e.target.value)}
      className="w-24 h-9 px-2 text-right rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-sales"
      aria-label="Unit price"
    />
  );
}

export default function InvoicePOSView({ pos, mode = "retail" }: { pos: PosState; mode?: "retail" | "cafe" | "restaurant" }) {
  const { toast } = useToast();
  const searchRef = useRef<HTMLInputElement>(null);
  const customerSearchRef = useRef<HTMLInputElement>(null);
  const cashReceivedRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [showResults, setShowResults] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [paymentReference, setPaymentReference] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  const [holdingSale, setHoldingSale] = useState(false);
  const [hoveredTab, setHoveredTab] = useState<{ sale: HeldSale; left: number; top: number } | null>(null);
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: "", phone: "" });
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [showScanner, setShowScanner] = useState(false);

  const activeProducts = useMemo(() => pos.products.filter((p) => p.isActive !== false), [pos.products]);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return activeProducts
      .filter((p) =>
        p.name.toLowerCase().includes(q) ||
        (p.sku || "").toLowerCase().includes(q) ||
        (p.barcode || "").toLowerCase().includes(q) ||
        (p.category?.name || "").toLowerCase().includes(q) ||
        (p.tags || "").toLowerCase().includes(q) ||
        (p.units || []).some((u) => (u.barcode || "").toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [search, activeProducts]);

  const addByCode = useCallback((raw: string) => {
    const code = raw.trim();
    if (!code) return;
    const exact = findProductAndUnitByCode(activeProducts, code);
    if (exact?.unit) {
      pos.addToCartWithUnit(exact.product, exact.unit);
      setSearch(""); setShowResults(false);
      return;
    }
    if (exact) {
      pos.quickAdd(exact.product);
      setSearch(""); setShowResults(false);
      return;
    }
    const q = code.toLowerCase();
    const byName = activeProducts.find((p) => p.name.toLowerCase() === q) || activeProducts.find((p) => p.name.toLowerCase().includes(q));
    if (byName) {
      pos.quickAdd(byName);
      setSearch(""); setShowResults(false);
      return;
    }
    toast(`No product found for "${code}"`, "error");
  }, [activeProducts, pos, toast]);

  const selectProduct = (p: Product) => {
    pos.quickAdd(p);
    setSearch("");
    setShowResults(false);
    searchRef.current?.focus();
  };

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return pos.customers.slice(0, 8);
    return pos.customers.filter((c) => c.name.toLowerCase().includes(q) || (c.phone || "").toLowerCase().includes(q)).slice(0, 8);
  }, [customerSearch, pos.customers]);

  const clearLocalBill = useCallback(() => {
    setCashReceived("");
    setPaymentReference("");
    setSearch("");
    setCustomerSearch("");
    setPaymentMethod("cash");
  }, []);

  const discardBill = useCallback(() => {
    if (pos.cart.length > 0 && !confirm("Discard this bill?")) return;
    pos.resetSale();
    clearLocalBill();
  }, [pos, clearLocalBill]);

  const holdCurrent = useCallback(async () => {
    if (holdingSale || pos.cart.length === 0) return;
    setHoldingSale(true);
    const ok = await pos.holdSale(paymentReference);
    setHoldingSale(false);
    if (!ok) return;
    clearLocalBill();
  }, [pos, paymentReference, holdingSale, clearLocalBill]);

  const startNewSale = useCallback(async () => {
    if (holdingSale) return;
    if (pos.cart.length > 0) {
      setHoldingSale(true);
      const ok = await pos.holdSale(paymentReference);
      setHoldingSale(false);
      if (!ok) return;
    } else if (pos.heldSaleId) {
      pos.resetSale();
    }
    clearLocalBill();
  }, [pos, paymentReference, holdingSale, clearLocalBill]);

  const openHeldTab = useCallback(async (sale: HeldSale) => {
    if (holdingSale || pos.heldSaleId === sale.id) return;
    if (pos.cart.length > 0) {
      setHoldingSale(true);
      const ok = await pos.holdSale(paymentReference);
      setHoldingSale(false);
      if (!ok) return;
    }
    pos.loadHeldSale(sale);
    clearLocalBill();
    setPaymentReference(sale.paymentReference || "");
  }, [pos, paymentReference, holdingSale, clearLocalBill]);

  const heldTabs = useMemo(
    () => [...pos.heldSales].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    [pos.heldSales],
  );

  const showTabReference = (sale: HeldSale, el: HTMLElement) => {
    if (!sale.paymentReference) { setHoveredTab(null); return; }
    const rect = el.getBoundingClientRect();
    setHoveredTab({ sale, left: rect.left, top: rect.bottom + 8 });
  };

  const saveBill = useCallback(async () => {
    if (pos.cart.length === 0) { toast("Add at least one product", "error"); return; }
    if (paymentMethod === "credit" && !pos.selectedCustomer) {
      toast("Select a customer for a credit sale", "error");
      return;
    }
    let tendered: number | undefined;
    if (paymentMethod === "cash") {
      const cash = cashReceived.trim() === "" ? pos.grandTotal : Number(cashReceived);
      if (!Number.isFinite(cash) || cash < pos.grandTotal - 0.005) {
        toast("Cash received is less than the total", "error");
        return;
      }
      tendered = cash;
    }
    const ok = await pos.handleCheckout(paymentMethod, tendered, undefined, undefined, paymentReference);
    if (ok) {
      clearLocalBill();
    }
  }, [pos, paymentMethod, cashReceived, paymentReference, clearLocalBill, toast]);

  const modalOpen =
    pos.showDiscount || !!pos.unitModal || !!pos.modifierModal || !!pos.variantModal ||
    pos.showHeldSales || !!pos.completedSale || showNewCustomer || showScanner;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (modalOpen) return;
      const alt = e.altKey && !e.ctrlKey && !e.metaKey;
      const code = e.code || "";
      if (e.key === "F2") {
        e.preventDefault();
        startNewSale();
      } else if (e.key === "F4") {
        e.preventDefault();
        discardBill();
      } else if (e.key === "Escape") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (alt) {
        const digit =
          /^(?:Digit|Numpad)([1-5])$/.exec(code)?.[1] ||
          (["1", "2", "3", "4", "5"].includes(e.key) ? e.key : null);
        if (digit) {
          e.preventDefault();
          const method = PAYMENT_METHODS[Number(digit) - 1];
          if (method) setPaymentMethod(method.key);
          return;
        }
        const letter = /^Key([A-Z])$/.exec(code)?.[1] || e.key.toUpperCase();
        if (letter === "C") {
          e.preventDefault();
          customerSearchRef.current?.focus();
          customerSearchRef.current?.select();
          setShowCustomerDropdown(true);
        } else if (letter === "S") {
          e.preventDefault();
          if (!pos.saleLoading) saveBill();
        } else if (letter === "R" && paymentMethod === "cash") {
          e.preventDefault();
          setCashReceived(pos.grandTotal.toFixed(2));
          requestAnimationFrame(() => {
            cashReceivedRef.current?.focus();
            cashReceivedRef.current?.select();
          });
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [modalOpen, pos.cart.length, pos.grandTotal, pos.saleLoading, paymentMethod, saveBill, discardBill, startNewSale]);

  const quickAddCustomer = async () => {
    if (!newCustomer.name.trim()) return;
    setAddingCustomer(true);
    const ok = await pos.quickAddCustomer(newCustomer.name.trim(), newCustomer.phone.trim() || undefined);
    setAddingCustomer(false);
    if (ok) {
      setShowNewCustomer(false);
      setNewCustomer({ name: "", phone: "" });
      setCustomerSearch("");
    }
  };

  const cashNum = parseFloat(cashReceived) || 0;
  const cashBalance = paymentMethod === "cash" ? Math.max(0, cashNum - pos.grandTotal) : 0;
  const selectedUnit = (product: Product | undefined, unitName?: string) => {
    if (!product) return undefined;
    const units = product.units || [];
    if (unitName) return units.find((u) => u.name === unitName);
    return units.find((u) => u.isBase);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-2">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="flex flex-col shrink-0">
            <span className="text-[11px] uppercase tracking-wide text-slate-400">Total</span>
            <span className="text-lg font-bold text-slate-800 dark:text-slate-100">{formatCurrency(pos.grandTotal)}</span>
          </div>
          <button type="button" onClick={startNewSale} disabled={holdingSale}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60 dark:text-slate-300 dark:hover:bg-slate-700 shrink-0">
            <Plus className="w-4 h-4" /> New Sale <span className="text-[10px] text-slate-400">(F2)</span>
          </button>
          {heldTabs.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto max-w-full py-0.5">
              {heldTabs.map((sale, idx) => {
                const active = pos.heldSaleId === sale.id;
                return (
                  <button
                    key={sale.id}
                    type="button"
                    onClick={() => { setHoveredTab(null); openHeldTab(sale); }}
                    onMouseEnter={(e) => showTabReference(sale, e.currentTarget)}
                    onMouseLeave={() => setHoveredTab(null)}
                    onFocus={(e) => showTabReference(sale, e.currentTarget)}
                    onBlur={() => setHoveredTab(null)}
                    disabled={holdingSale}
                    title={`Held sale ${idx + 1} · ${sale.items.length} item(s)`}
                    className={`shrink-0 inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-xs font-semibold transition ${
                      active
                        ? "border-sales bg-sales-light text-sales dark:bg-sales/20"
                        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
                    }`}
                  >
                    <span className={`text-[10px] font-medium ${active ? "text-sales/70" : "text-slate-400"}`}>#{idx + 1}</span>
                    <span>{formatCurrency(sale.total)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span>{mode === "restaurant" ? "Restaurant POS" : mode === "cafe" ? "Cafe POS" : "Retail POS"}</span>
          <span className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-700">Invoice view</span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 space-y-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchRef}
                  type="text"
                  autoFocus
                  value={search}
                  placeholder="Enter product name, brand or barcode (ESC)"
                  onChange={(e) => { setSearch(e.target.value); setShowResults(true); }}
                  onFocus={() => setShowResults(true)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); addByCode(search); }
                    if (e.key === "Escape") setShowResults(false);
                  }}
                  className="w-full h-11 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-sales"
                />
                {showResults && search.trim().length > 0 && (
                  <div className="absolute z-30 top-full mt-1 left-0 right-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-72 overflow-y-auto">
                    {matches.length === 0 ? (
                      <p className="px-3 py-3 text-sm text-slate-400">No products found. Press Enter to try exact code lookup.</p>
                    ) : matches.map((p) => (
                      <button key={p.id} type="button" onClick={() => selectProduct(p)}
                        className="w-full text-left px-3 py-2.5 hover:bg-sales-light dark:hover:bg-sales/20 border-b border-slate-50 dark:border-slate-700 last:border-0 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{p.name}</p>
                          <p className="text-[11px] text-slate-400 truncate">{[p.sku, p.barcode, p.category?.name].filter(Boolean).join(" · ")}</p>
                        </div>
                        <span className="text-sm font-semibold shrink-0">{formatCurrency(p.sellingPrice)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <Button type="button" variant="secondary" size="sm" onClick={() => setShowScanner(true)} title="Scan barcode with camera" className="h-11"><Camera className="w-4 h-4" /> Scan</Button>
              <Button type="button" variant="secondary" size="sm" onClick={discardBill} className="h-11">Discard Bill (F4)</Button>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
              <table className="w-full text-sm min-w-[620px]">
                <thead>
                  <tr className="text-left text-xs text-slate-400 border-b border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40">
                    <th className="px-3 py-2.5">Product</th>
                    <th className="px-3 py-2.5 w-40">Qty</th>
                    <th className="px-3 py-2.5 w-32 text-right">Unit Price</th>
                    <th className="px-3 py-2.5 w-28 text-right">Total</th>
                    <th className="px-3 py-2.5 w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {pos.cart.map((item, index) => {
                    const product = activeProducts.find((p) => p.id === item.productId || item.productId.startsWith(p.id + "-"));
                    const units = product?.units || [];
                    const currentUnit = selectedUnit(product, item.unitName);
                    return (
                      <tr key={`${item.productId}-${index}`} className="border-b border-slate-100 dark:border-slate-800 last:border-0 align-top">
                        <td className="px-3 py-3">
                          <p className="font-medium text-sales dark:text-sales">{item.name}</p>
                          {item.modifiers.length > 0 && <p className="text-[11px] text-slate-400 mt-0.5">{item.modifiers.map((m) => m.name).join(", ")}</p>}
                          <p className="text-[11px] text-slate-400 mt-0.5">{item.unitLabel || item.unitName || product?.sku || product?.barcode || ""}</p>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-1.5">
                            <QtyInput value={item.qty} allowDecimal={item.allowDecimal} onChange={(n) => pos.setQty(index, n)} />
                            {product && units.length > 1 ? (
                              <select
                                value={item.unitName || units.find((u) => u.isBase)?.name || "__base"}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val === "__base") pos.setItemUnit(index, product, units.find((u) => u.isBase) || null);
                                  else pos.setItemUnit(index, product, units.find((u) => u.name === val) || null);
                                }}
                                className="h-9 px-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs max-w-[90px]"
                              >
                                {units.map((u) => <option key={u.id} value={u.isBase ? "__base" : u.name}>{u.name}</option>)}
                              </select>
                            ) : (
                              <span className="text-xs text-slate-500">{item.unitName || item.unitLabel || currentUnit?.name || "pcs"}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <PriceInput value={item.basePrice} onChange={(n) => pos.setItemPrice(index, n)} />
                        </td>
                        <td className="px-3 py-3 text-right font-semibold">{formatCurrency(item.totalPrice)}</td>
                        <td className="px-3 py-3 text-right">
                          <button type="button" onClick={() => pos.setQty(index, 0)} className="text-slate-400 hover:text-red-500" title="Remove item">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {pos.cart.length === 0 && (
                    <tr><td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-400">Search or scan a product to add it to this bill.</td></tr>
                  )}
                </tbody>
                <tfoot className="text-sm">
                  <tr className="border-t border-slate-200 dark:border-slate-700">
                    <td colSpan={3} className="px-3 py-2 text-right text-slate-500">Sub Total</td>
                    <td className="px-3 py-2 text-right font-medium">{formatCurrency(pos.subtotal)}</td><td></td>
                  </tr>
                  <tr>
                    <td colSpan={3} className="px-3 py-2 text-right text-slate-500">
                      Discount
                      <button type="button" onClick={() => pos.setShowDiscount(true)} className="ml-2 text-xs text-sales underline">Edit</button>
                    </td>
                    <td className="px-3 py-2 text-right font-medium">-{formatCurrency(pos.subtotal - Math.max(0, pos.subtotal - (pos.discountType === "percent" ? pos.subtotal * (pos.discount / 100) : pos.discount)))}</td><td></td>
                  </tr>
                  <tr>
                    <td colSpan={3} className="px-3 py-2 text-right text-slate-500">
                      {pos.taxName || "Tax"}{pos.taxRate > 0 ? ` @ ${pos.taxRate}%` : ""}{pos.taxInclusive ? " (included)" : ""}
                    </td>
                    <td className="px-3 py-2 text-right font-medium">{formatCurrency(pos.totalTax)}</td><td></td>
                  </tr>
                  <tr className="border-t border-slate-200 dark:border-slate-700">
                    <td colSpan={3} className="px-3 py-2.5 text-right font-bold">Total</td>
                    <td className="px-3 py-2.5 text-right font-bold text-lg">{formatCurrency(pos.grandTotal)}</td><td></td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="flex flex-wrap gap-2 mt-3">
              <Button type="button" variant="secondary" size="sm" onClick={() => pos.setShowDiscount(true)}>Discount</Button>
              <Button type="button" variant="secondary" size="sm" onClick={holdCurrent} disabled={pos.cart.length === 0 || holdingSale}>Hold Bill</Button>
              {pos.heldSales.length > 0 && <Button type="button" variant="secondary" size="sm" onClick={() => pos.setShowHeldSales(true)}>Held ({pos.heldSales.length})</Button>}
              <Button type="button" variant="secondary" size="sm" onClick={discardBill}>Discard</Button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 text-xs text-slate-500">
            <p className="font-semibold uppercase tracking-wide text-slate-400 mb-2">Keyboard shortcuts</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
              <p><b>F2</b> — New sale</p>
              <p><b>F4</b> — Discard bill</p>
              <p><b>ESC</b> — Focus product search</p>
              <p><b>ALT+P</b> — Print receipt (from completed sale)</p>
              <p><b>ALT+C</b> — Focus customer search</p>
              <p><b>ALT+R</b> — Fill exact cash received</p>
              <p><b>ALT+S</b> — Save bill</p>
              <p><b>ALT+1–5</b> — Cash / Card / Bank Transfer / Credit / Mobile</p>
            </div>
          </div>
        </div>

        <div className="xl:col-span-4 space-y-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-sm text-slate-700 dark:text-slate-200">Customer</p>
              <Button type="button" size="xs" variant="secondary" onClick={() => setShowNewCustomer(true)}><UserPlus className="w-3.5 h-3.5" /> New Customer</Button>
            </div>
            {pos.selectedCustomer && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-sales/30 bg-sales-light dark:bg-sales/15 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{pos.selectedCustomer.name}</p>
                  {pos.selectedCustomer.phone && <p className="text-[11px] text-slate-500">{pos.selectedCustomer.phone}</p>}
                </div>
                <button type="button" onClick={() => pos.setSelectedCustomer(null)} className="text-slate-400 hover:text-red-500"><X className="w-4 h-4" /></button>
              </div>
            )}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={customerSearchRef}
                id="invoice-pos-customer-search"
                type="text"
                value={customerSearch}
                onChange={(e) => { setCustomerSearch(e.target.value); setShowCustomerDropdown(true); }}
                onFocus={() => setShowCustomerDropdown(true)}
                onKeyDown={(e) => { if (e.key === "Escape") setShowCustomerDropdown(false); }}
                placeholder={pos.selectedCustomer ? "Search another customer (Alt+C)" : "Enter customer mobile, passport, or name (Alt+C)"}
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-sales"
              />
              {showCustomerDropdown && (
                <div className="absolute z-20 top-full mt-1 left-0 right-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg max-h-52 overflow-y-auto">
                  {filteredCustomers.length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-slate-400">No customer found</p>
                  ) : filteredCustomers.map((c) => (
                    <button key={c.id} type="button" onClick={() => { pos.setSelectedCustomer(c); setShowCustomerDropdown(false); setCustomerSearch(""); }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-sales-light dark:hover:bg-sales/20 flex justify-between gap-2">
                      <span className="truncate">{c.name}</span><span className="text-xs text-slate-400 shrink-0">{c.phone || ""}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {paymentMethod === "credit" && !pos.selectedCustomer && (
              <p className="text-[11px] text-amber-600">A customer is required for a credit sale.</p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold text-sm text-slate-700 dark:text-slate-200">Payment Method</p>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}
                className="h-10 px-2 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm min-w-[150px]">
                {PAYMENT_METHODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Reference <span className="font-normal text-slate-400">(optional · internal)</span>
              </label>
              <Input
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="e.g. Walk-in 3 / bank transfer ref"
                maxLength={120}
                className="mt-1"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Use to identify this bill later. Not printed on receipts; shown in sales history for bank transfers.
              </p>
            </div>
            {paymentMethod === "cash" && (
              <div className="flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-700/40 rounded-xl px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium">Cash Received</p>
                  <p className="text-[11px] text-slate-400">(Alt+R exact)</p>
                </div>
                <input
                  ref={cashReceivedRef}
                  type="number"
                  step="0.01"
                  min="0"
                  value={cashReceived}
                  onChange={(e) => setCashReceived(e.target.value)}
                  placeholder={String(pos.grandTotal.toFixed(2))}
                  className="w-28 h-10 px-3 text-right rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm outline-none focus:ring-2 focus:ring-sales"
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-700">
              <div>
                <p className="text-[11px] uppercase tracking-wide text-slate-400">Payment Pending</p>
                <p className="text-2xl font-bold text-slate-800 dark:text-slate-100 mt-1">{formatCurrency(pos.grandTotal)}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] uppercase tracking-wide text-emerald-600">Cash Balance</p>
                <p className="text-2xl font-bold text-emerald-600 mt-1">{formatCurrency(cashBalance)}</p>
              </div>
            </div>
            <Button type="button" className="w-full h-11 bg-sales hover:bg-sales/90" onClick={saveBill} loading={pos.saleLoading} disabled={pos.saleLoading || pos.cart.length === 0}>
              Save Bill (Alt+S)
            </Button>
          </div>
        </div>
      </div>

      {pos.showDiscount && (
        <DiscountModal
          discount={pos.discount}
          discountType={pos.discountType}
          onDiscountChange={pos.setDiscount}
          onTypeChange={pos.setDiscountType}
          subtotal={pos.subtotal}
          onClose={() => pos.setShowDiscount(false)}
        />
      )}

      {pos.unitModal && (
        <UnitModal
          product={pos.unitModal.product}
          onSelect={(unit) => { pos.addToCartWithUnit(pos.unitModal!.product, unit); pos.setUnitModal(null); }}
          onClose={() => pos.setUnitModal(null)}
        />
      )}

      {pos.modifierModal && (
        <ModifierModal
          product={pos.modifierModal.product}
          tempModifiers={pos.modifierModal.tempModifiers}
          onToggle={pos.toggleModifier}
          onAdd={pos.addToCartWithModifiers}
          onCancel={() => pos.setModifierModal(null)}
        />
      )}

      {pos.variantModal && (
        <Modal open onClose={() => pos.setVariantModal(null)} title={`Select Variant — ${pos.variantModal.product.name}`} size="sm"
          footer={<Button variant="secondary" onClick={() => pos.setVariantModal(null)}>Cancel</Button>}>
          <div className="space-y-2">
            {pos.variantModal.product.variants?.map((v) => (
              <Button key={v.id} onClick={() => pos.addToCartWithVariant(pos.variantModal!.product, v)} variant="secondary"
                className="w-full justify-between py-3 bg-slate-50 hover:bg-slate-100 border-transparent">
                <div className="text-left">
                  <p className="font-medium">{v.name}</p>
                  <p className="text-xs text-slate-400">{v.sku || v.barcode || ""}</p>
                </div>
                <span className="font-bold text-sales">{formatCurrency(pos.variantModal!.product.sellingPrice + v.priceAdjustment)}</span>
              </Button>
            ))}
          </div>
        </Modal>
      )}

      {pos.showHeldSales && (
        <HeldSalesPanel
          heldSales={pos.heldSales}
          onResume={(sale) => {
            if (pos.heldSaleId === sale.id) pos.setShowHeldSales(false);
            else openHeldTab(sale);
          }}
          onDiscard={pos.discardHeldSale}
          onClose={() => pos.setShowHeldSales(false)}
        />
      )}

      {pos.completedSale && (
        <PaymentVerification
          saleData={pos.completedSale}
          customerName={pos.completedSale.customerName}
          onClose={pos.dismissCompletedSale}
        />
      )}

      <Modal open={showNewCustomer} onClose={() => setShowNewCustomer(false)} title="New Customer" size="sm"
        footer={
          <div className="flex gap-2 w-full">
            <Button variant="secondary" className="flex-1" onClick={() => setShowNewCustomer(false)}>Cancel</Button>
            <Button className="flex-1" onClick={quickAddCustomer} loading={addingCustomer} disabled={addingCustomer || !newCustomer.name.trim()}>Add Customer</Button>
          </div>
        }>
        <div className="space-y-3">
          <div>
            <label className="text-sm text-slate-500 dark:text-slate-400">Name *</label>
            <Input
              value={newCustomer.name}
              onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter" && !addingCustomer && newCustomer.name.trim()) { e.preventDefault(); quickAddCustomer(); } }}
              placeholder="Customer name"
              autoFocus
            />
          </div>
          <div>
            <label className="text-sm text-slate-500 dark:text-slate-400">Mobile (optional)</label>
            <Input
              type="tel"
              value={newCustomer.phone}
              onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter" && !addingCustomer && newCustomer.name.trim()) { e.preventDefault(); quickAddCustomer(); } }}
              placeholder="Phone number"
            />
          </div>
        </div>
      </Modal>

      <BarcodeScannerModal
        open={showScanner}
        title="Scan Product Barcode"
        onClose={() => setShowScanner(false)}
        onDetected={(code) => { setShowScanner(false); addByCode(code); }}
      />

      {hoveredTab?.sale.paymentReference && (
        <div
          className="fixed z-[70] pointer-events-none max-w-[280px] rounded-lg border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white shadow-xl"
          style={{
            left: Math.max(8, Math.min(hoveredTab.left, (typeof window !== "undefined" ? window.innerWidth : 1024) - 296)),
            top: hoveredTab.top,
          }}
        >
          <p className="text-[10px] uppercase tracking-wider text-slate-400">Reference</p>
          <p className="font-medium mt-0.5 break-words">{hoveredTab.sale.paymentReference}</p>
        </div>
      )}
    </div>
  );
}
