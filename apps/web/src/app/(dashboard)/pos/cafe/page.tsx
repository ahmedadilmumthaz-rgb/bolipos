"use client";

import FeatureGate from "@/components/FeatureGate";

import { useState, useCallback, useMemo } from "react";
import Link from "next/link";
import { AlertTriangle, Zap, Star, TrendingUp } from "lucide-react";
import {formatCurrency} from "@/lib/currency";
import {usePOS, type Product} from "@/lib/pos/usePOS";
import ModifierModal from "@/components/pos/ModifierModal";
import UnitModal from "@/components/pos/UnitModal";
import InvoicePOSView from "@/components/pos/InvoicePOSView";
import PosCart from "@/components/pos/PosCart";
import PosMobileCart from "@/components/pos/PosMobileCart";
import PosShell from "@/components/pos/PosShell";
import PosSearchBar from "@/components/pos/PosSearchBar";
import CategoryRail from "@/components/pos/CategoryRail";
import ProductGrid from "@/components/pos/ProductGrid";
import ProductCard from "@/components/pos/ProductCard";
import HeldSalesPanel from "@/components/pos/HeldSalesPanel";
import type {CartPanelProps} from "@/components/pos/CartPanel";
import {api} from "@/lib/api";
import {findProductAndUnitByCode} from "@/lib/barcode";
import BarcodeScannerModal from "@/components/BarcodeScannerModal";
import {useToast} from "@/components/Toast";
import { Button, Modal, LoadingText } from "@/components/ui";

function CafePOSPageInner() {
  const pos = usePOS();
  const {toast} = useToast();
  const [activeCategory, setActiveCategory] = useState("All");
  const [showScanner, setShowScanner] = useState(false);

  const activeOnly = useMemo(
    () => pos.products.filter((p) => p.isActive !== false),
    [pos.products]
  );

  const toggleFavorite = useCallback(async (product: any, next: boolean) => {
    try {
      await api.put(`/products/${product.id}`, { isFavorite: next });
    } catch {
      // local state already toggled; ignore persistence errors
    }
  }, []);

  const popular = useMemo(() => activeOnly.filter((p) => p.isPopular).slice(0, 10), [activeOnly]);
  const favorites = useMemo(() => activeOnly.filter((p) => p.isFavorite).slice(0, 10), [activeOnly]);

  const categories = useMemo(
    () => ["All", ...new Set(pos.products.map((p) => p.category?.name).filter(Boolean))] as string[],
    [pos.products]
  );

  const filtered = useMemo(
    () => activeOnly.filter((p) => activeCategory === "All" || p.category?.name === activeCategory),
    [activeOnly, activeCategory]
  );

  if (pos.loading)
    return <LoadingText label="Loading Cafe POS..." />;

  if (pos.posView === "invoice") {
    return <InvoicePOSView pos={pos} mode="cafe" />;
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
    mode: "cafe",
  };

  const renderRail = (title: string, icon: React.ReactNode, items: Product[]) =>
    items.length > 0 ? (
      <div>
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">
          {icon} {title}
        </h3>
        <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
          {items.map((product) => (
            <div key={product.id} className="w-40 shrink-0">
              <ProductCard
                product={product}
                onAdd={pos.quickAdd}
                variant="compact"
                onQuickAddModifier={pos.quickAddWithModifier}
                onToggleFavorite={toggleFavorite}
              />
            </div>
          ))}
        </div>
      </div>
    ) : null;

  return (
    <div className="flex flex-col md:h-[calc(100vh-140px)]">
      <PosShell
        containerClassName="flex-1 min-h-0"
        left={
          <div className="space-y-4">
            <div className="sticky top-0 z-10 bg-[var(--bg-page)] pb-2 -mt-0.5 pt-0.5 space-y-2">
              <PosSearchBar
                products={pos.products}
                onAdd={pos.quickAdd}
                onAddUnit={pos.addToCartWithUnit}
                onUnknownBarcode={() => {}}
                mode="cafe"
                placeholder="Search menu, barcode or SKU..."
                scannerActive={showScanner}
                onToggleScanner={() => setShowScanner((v) => !v)}
                autoFocus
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

            {activeCategory === "All" && renderRail("Popular", <TrendingUp className="w-4 h-4 text-orange-500" />, popular)}
            {activeCategory === "All" && renderRail("Favorites", <Star className="w-4 h-4 text-amber-500" />, favorites)}

            <ProductGrid
              products={filtered}
              onAdd={pos.quickAdd}
              variant="large"
              onQuickAddModifier={pos.quickAddWithModifier}
              onToggleFavorite={toggleFavorite}
              emptyTitle={pos.products.length === 0 ? "Start Serving" : "No products here"}
              emptyDescription={
                pos.products.length === 0
                  ? "Your menu is empty. Add your first product or load demo products."
                  : "Try a different category or search term."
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
                            { name: "Espresso", sellingPrice: 20, costPrice: 8, trackStock: true, stock: 200, isPopular: true },
                            { name: "Cappuccino", sellingPrice: 32, costPrice: 12, trackStock: true, stock: 150, isPopular: true },
                            { name: "Iced Coffee", sellingPrice: 34, costPrice: 15, trackStock: true, stock: 80, isFavorite: true },
                            { name: "Croissant", sellingPrice: 28, costPrice: 14, trackStock: true, stock: 40 },
                            { name: "Fresh Lime Juice", sellingPrice: 26, costPrice: 8, trackStock: true, stock: 80 },
                          ];
                          for (const p of samples) { await api.post("/products", p); }
                          window.location.reload();
                        } catch { alert("Failed to create demo products"); }
                      }}
                    >
                      <Zap className="w-4 h-4" /> Quick-fill Cafe Menu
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

export default function CafePOSPage() {
  return <FeatureGate route="/pos/cafe"><CafePOSPageInner /></FeatureGate>;
}
