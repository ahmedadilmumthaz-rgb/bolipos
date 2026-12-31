"use client";

import FeatureGate from "@/components/FeatureGate";

import { useEffect, useState, useMemo } from "react";
import {api} from "@/lib/api";
import {usePOS} from "@/lib/pos/usePOS";
import {findProductAndUnitByCode} from "@/lib/barcode";
import BarcodeScannerModal from "@/components/BarcodeScannerModal";
import {useToast} from "@/components/Toast";
import Link from "next/link";
import { AlertTriangle, Zap } from "lucide-react";
import {formatCurrency} from "@/lib/currency";
import ModifierModal from "@/components/pos/ModifierModal";
import UnitModal from "@/components/pos/UnitModal";
import InvoicePOSView from "@/components/pos/InvoicePOSView";
import PosCart from "@/components/pos/PosCart";
import PosMobileCart from "@/components/pos/PosMobileCart";
import PosShell from "@/components/pos/PosShell";
import PosSearchBar from "@/components/pos/PosSearchBar";
import CategoryRail from "@/components/pos/CategoryRail";
import ProductGrid from "@/components/pos/ProductGrid";
import HeldSalesPanel from "@/components/pos/HeldSalesPanel";
import type {CartPanelProps} from "@/components/pos/CartPanel";
import { Button, LoadingText, Modal } from "@/components/ui";

interface Table {
  id: string;
  name: string;
  seats: number;
  status: string;
  assignedWaiter?: string;
  qrHash?: string;
}

const STATUS_CONFIG: Record<string, { label: string; bg: string; text: string }> = {
  available: { label: "Available", bg: "bg-green-500", text: "bg-white/20" },
  occupied: { label: "Occupied", bg: "bg-red-500", text: "bg-white/20" },
  reserved: { label: "Reserved", bg: "bg-blue-500", text: "bg-white/20" },
  cleaning: { label: "Cleaning", bg: "bg-yellow-500", text: "bg-white/20" },
  waiting_payment: { label: "Waiting Payment", bg: "bg-orange-500", text: "bg-white/20" },
};

function RestaurantPOSPageInner() {
  const pos = usePOS();
  const {toast} = useToast();
  const [showScanner, setShowScanner] = useState(false);
  const [tables, setTables] = useState<Table[]>([]);
  const [tablesLoading, setTablesLoading] = useState(true);
  const [selectedTable, setSelectedTable] = useState<Table | null>(null);
  const [activeCategory, setActiveCategory] = useState("All");

  useEffect(() => {
    api
      .get<Table[]>("/tables")
      .then(setTables)
      .finally(() => setTablesLoading(false));
  }, []);

  const activeProducts = useMemo(
    () => pos.products.filter((p) => p.isActive !== false),
    [pos.products]
  );
  const categories = useMemo(
    () => ["All", ...new Set(activeProducts.map((p) => p.category?.name).filter(Boolean))] as string[],
    [activeProducts]
  );

  const filtered = useMemo(
    () => activeProducts.filter((p) => activeCategory === "All" || p.category?.name === activeCategory),
    [activeProducts, activeCategory]
  );

  // Table selection view
  if (!selectedTable) {
    if (tablesLoading)
      return <LoadingText label="Loading tables..." />;

    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-100">Select a Table</h2>
          <span className="text-[13px] text-slate-400">{tables.length} tables</span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {tables.map((table) => {
            const config = STATUS_CONFIG[table.status] || {
              label: table.status,
              bg: "bg-slate-400",
              text: "bg-white/20",
            };
            return (
              <button
                key={table.id}
                onClick={() => {
                  if (table.status === "available") {
                    api.put(`/tables/${table.id}/status`, { status: "occupied" });
                  }
                  setSelectedTable(table);
                  pos.setTableId(table.id);
                }}
                className={`${config.bg} rounded-2xl p-4 text-white text-center transition hover:scale-[1.03] hover:shadow-lg active:scale-[0.97] min-h-[120px] flex flex-col items-center justify-center`}
              >
                <p className="text-2xl font-bold">{table.name}</p>
                <p className="text-xs opacity-80 mt-1">{table.seats} seats</p>
                {table.assignedWaiter && (
                  <p className="text-[11px] opacity-70 mt-1 truncate max-w-full">{table.assignedWaiter}</p>
                )}
                <span className={`mt-2 text-[11px] font-medium ${config.text} rounded-full px-2.5 py-0.5`}>
                  {config.label}
                </span>
              </button>
            );
          })}
        </div>

        {tables.length === 0 && (
          <div className="text-center py-20">
            <p className="text-slate-400">
              No tables found. Add tables in the Tables page first.
            </p>
          </div>
        )}
      </div>
    );
  }

  // Ordering view for selected table
  if (pos.posView === "invoice") {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => { setSelectedTable(null); pos.setTableId(null); }} className="px-0 py-0 gap-2 text-slate-600 hover:text-slate-800">
            <span className="font-medium">{selectedTable.name}</span>
          </Button>
          <span className="text-xs text-slate-400">Table selected · Invoice view</span>
        </div>
        <InvoicePOSView pos={pos} mode="restaurant" />
      </div>
    );
  }
  const cartProps: CartPanelProps = {
    cart: pos.cart,
    discount: pos.discount,
    setDiscount: pos.setDiscount,
    discountType: pos.discountType,
    setDiscountType: pos.setDiscountType,
    showDiscount: pos.showDiscount,
    setShowDiscount: pos.setShowDiscount,
    totalTax: pos.totalTax,
    taxName: pos.taxName,
    taxInclusive: pos.taxInclusive,
    customers: pos.customers,
    selectedCustomer: pos.selectedCustomer,
    setSelectedCustomer: pos.setSelectedCustomer,
    customerSearch: pos.customerSearch,
    setCustomerSearch: pos.setCustomerSearch,
    customerDropdownOpen: pos.customerDropdownOpen,
    setCustomerDropdownOpen: pos.setCustomerDropdownOpen,
    pointsToRedeem: pos.pointsToRedeem,
    setPointsToRedeem: pos.setPointsToRedeem,
    redeemValue: pos.redeemValue,
    setRedeemValue: pos.setRedeemValue,
    subtotal: pos.subtotal,
    grandTotal: pos.grandTotal,
    updateQty: pos.updateQty,
    setQty: pos.setQty,
    setItemNote: pos.setItemNote,
    setItemCourse: pos.setItemCourse,
    setItemSeat: pos.setItemSeat,
    heldSales: pos.heldSales,
    heldSalesCount: pos.heldSales.length,
    onHoldSale: pos.holdSale,
    onOpenHeldSales: () => pos.setShowHeldSales(true),
    onQuickAddCustomer: pos.quickAddCustomer,
    onShowDiscount: () => pos.setShowDiscount(true),
    onShowSplit: () => pos.setShowSplit(true),
    onShowCheckout: () => pos.setShowCheckout(true),
    onQuickAddProduct: pos.quickAdd,
    products: pos.products,
    mode: "restaurant",
  };

  return (
    <div className="flex flex-col gap-3 md:h-[calc(100vh-200px)]">
      <div className="flex items-center justify-between">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => { setSelectedTable(null); pos.setTableId(null); }}
          className="px-0 py-0 gap-2 text-slate-600 hover:text-slate-800"
        >
          <svg
            className="w-5 h-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 19l-7-7 7-7"
            />
          </svg>
          <span className="font-medium">{selectedTable.name}</span>
        </Button>
        {selectedTable.assignedWaiter && (
          <span className="text-sm text-slate-400">Waiter: {selectedTable.assignedWaiter}</span>
        )}
      </div>

      <PosShell
        containerClassName="flex-1 min-h-0"
        left={
          <div className="space-y-3">
            <div className="sticky top-0 z-10 bg-[var(--bg-page)] pb-2 -mt-0.5 pt-0.5 space-y-2">
              <PosSearchBar
                products={pos.products}
                onAdd={pos.quickAdd}
                onAddUnit={pos.addToCartWithUnit}
                mode="restaurant"
                placeholder="Search products by name, barcode or SKU..."
                scannerActive={showScanner}
                onToggleScanner={() => setShowScanner((v) => !v)}
              />
              <CategoryRail categories={categories} active={activeCategory} onSelect={setActiveCategory} />
            </div>

            {pos.fetchError && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <p className="font-medium">{pos.fetchError}</p>
                  <Button variant="danger-soft" size="xs" className="mt-1" onClick={() => window.location.reload()}>Retry</Button>
                </div>
              </div>
            )}

            <ProductGrid
              products={filtered}
              onAdd={pos.quickAdd}
              emptyTitle={pos.products.length === 0 ? "Start Serving" : "No products here"}
              emptyDescription={
                pos.products.length === 0
                  ? "Your menu is empty. Add your first product or load demo products."
                  : "Try a different category."
              }
              emptyAction={
                pos.products.length === 0 ? (
                  <div className="flex flex-col gap-3 items-center">
                    <Button asChild className="w-full max-w-xs px-6 py-3">
                      <Link href="/products">+ Add Product</Link>
                    </Button>
                    <Button
                      className="w-full max-w-xs px-6 py-3 bg-sales-light text-sales hover:bg-sales/15"
                      onClick={async () => {
                        try {
                          const samples = [
                            { name: "Chicken Biryani", sellingPrice: 90, costPrice: 45, trackStock: true, stock: 50 },
                            { name: "Iced Coffee", sellingPrice: 34, costPrice: 15, trackStock: true, stock: 80 },
                            { name: "Fresh Lime Juice", sellingPrice: 26, costPrice: 8, trackStock: true, stock: 80 },
                            { name: "Chocolate Cake", sellingPrice: 45, costPrice: 20, trackStock: true, stock: 30 },
                            { name: "Coca-Cola 500ml", sellingPrice: 15, costPrice: 10, trackStock: true, stock: 100, barcode: "8901072100028" },
                          ];
                          for (const p of samples) { await api.post("/products", p); }
                          window.location.reload();
                        } catch { alert("Failed to create demo products"); }
                      }}
                    >
                      <Zap className="w-4 h-4" /> Quick-fill Demo Products
                    </Button>
                  </div>
                ) : undefined
              }
            />
          </div>
        }
        right={
          <PosCart
            {...cartProps}
            saleLoading={pos.saleLoading}
            handleCheckout={pos.handleCheckout}
            waiters={pos.waiters}
            showCheckout={pos.showCheckout}
            setShowCheckout={pos.setShowCheckout}
            showSplit={pos.showSplit}
            setShowSplit={pos.setShowSplit}
            handleSplitComplete={pos.handleSplitComplete}
            completedSale={pos.completedSale}
            dismissCompletedSale={pos.dismissCompletedSale}
            onQuickAddCustomer={pos.quickAddCustomer}
            tableName={selectedTable?.name}
          />
        }
      />

      <PosMobileCart {...cartProps} />

      {pos.showHeldSales && (
        <HeldSalesPanel
          heldSales={pos.heldSales}
          onResume={pos.loadHeldSale}
          onDiscard={pos.discardHeldSale}
          onClose={() => pos.setShowHeldSales(false)}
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

      {pos.unitModal && (
        <UnitModal
          product={pos.unitModal.product}
          onSelect={(unit) => {
            pos.addToCartWithUnit(pos.unitModal!.product, unit);
            pos.setUnitModal(null);
          }}
          onClose={() => pos.setUnitModal(null)}
        />
      )}

      {pos.variantModal && (() => {
        const vm = pos.variantModal!;
        return (
        <Modal
          open
          onClose={() => pos.setVariantModal(null)}
          title={`Select Variant â€” ${vm.product.name}`}
          size="sm"
          footer={
            <Button variant="secondary" onClick={() => pos.setVariantModal(null)}>Cancel</Button>
          }
        >
          <div className="space-y-2">
            {vm.product.variants?.map((v) => (
              <Button key={v.id} onClick={() => pos.addToCartWithVariant(vm.product, v)}
                variant="secondary"
                className="w-full justify-between py-3 bg-slate-50 hover:bg-slate-100 border-transparent">
                <div className="text-left">
                  <p className="font-medium">{v.name}</p>
                  <p className="text-xs text-slate-400">{v.sku || v.barcode || ""}</p>
                </div>
                <span className="font-bold text-sales">{formatCurrency(vm.product.sellingPrice + v.priceAdjustment)}</span>
              </Button>
            ))}
          </div>
        </Modal>
        );
      })()}

      <BarcodeScannerModal
        open={showScanner}
        title="Scan Product Barcode"
        onClose={() => setShowScanner(false)}
        onDetected={(code) => {
          setShowScanner(false);
          const match = findProductAndUnitByCode(pos.products, code);
          if (match?.unit) pos.addToCartWithUnit(match.product, match.unit);
          else if (match) pos.quickAdd(match.product);
          else toast(`No product found for barcode "${code}"`, "error");
        }}
      />
    </div>
  );
}

export default function RestaurantPOSPage() {
  return <FeatureGate route="/pos/restaurant"><RestaurantPOSPageInner /></FeatureGate>;
}
