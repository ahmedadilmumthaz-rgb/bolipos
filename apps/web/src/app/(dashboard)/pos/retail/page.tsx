"use client";

import { useState, useRef, useCallback, useMemo } from "react";
import Link from "next/link";
import { AlertTriangle, Zap } from "lucide-react";
import {formatCurrency} from "@/lib/currency";
import {usePOS} from "@/lib/pos/usePOS";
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
import {api} from "@/lib/api";
import {findProductAndUnitByCode} from "@/lib/barcode";
import { Button, Input, Modal, LoadingText } from "@/components/ui";

export default function RetailPOSPage() {
  const pos = usePOS();
  const [activeCategory, setActiveCategory] = useState("All");
  const [quickCreate, setQuickCreate] = useState<{ barcode: string } | null>(null);
  const [qcForm, setQcForm] = useState({ name: "", sellingPrice: 0 });
  const [qcLoading, setQcLoading] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const scannerRef = useRef<any>(null);
  const scannerContainerRef = useRef<HTMLDivElement>(null);

  const startScanner = useCallback(async () => {
    setShowScanner(true);
    const {Html5Qrcode} = await import("html5-qrcode");
    const scanner = new Html5Qrcode("barcode-scanner");
    scannerRef.current = scanner;
    scanner.start({ facingMode: "environment" },
      { fps: 10, qrbox: { width: 250, height: 150 } },
      (decodedText: string) => {
        scanner.stop().catch(() => {});
        setShowScanner(false);
        const match = findProductAndUnitByCode(pos.products, decodedText);
        if (match?.unit) { pos.addToCartWithUnit(match.product, match.unit); }
        else if (match) { pos.quickAdd(match.product); }
        else { setQuickCreate({ barcode: decodedText.trim() }); setQcForm({ name: "", sellingPrice: 0 }); }
      },
      () => {}
    ).catch(() => { setShowScanner(false); });
  }, [pos.products, pos.quickAdd]);

  const stopScanner = useCallback(() => {
    if (scannerRef.current) { scannerRef.current.stop().catch(() => {}); scannerRef.current = null; }
    setShowScanner(false);
  }, []);

  const activeOnly = useMemo(
    () => pos.products.filter((p) => p.isActive !== false),
    [pos.products]
  );
  const filtered = useMemo(
    () => activeOnly.filter((p) => activeCategory === "All" || p.category?.name === activeCategory),
    [activeOnly, activeCategory]
  );

  const categories = useMemo(
    () => ["All", ...new Set(pos.products.map((p) => p.category?.name).filter(Boolean))] as string[],
    [pos.products]
  );

  const handleQuickCreate = async () => {
    if (!qcForm.name || !quickCreate) return;
    setQcLoading(true);
    try {
      const product = await api.post<any>("/products", {
        name: qcForm.name,
        sellingPrice: qcForm.sellingPrice || 0,
        barcode: quickCreate.barcode,
        trackStock: false,
      });
      pos.quickAdd({ ...product, isActive: true, category: product.category || undefined });
      setQuickCreate(null);
    } catch { alert("Failed to create product"); }
    finally { setQcLoading(false); }
  };

  if (pos.loading)
    return <LoadingText label="Loading POS..." />;

  if (pos.posView === "invoice") {
    return <InvoicePOSView pos={pos} mode="retail" />;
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
    mode: "retail",
  };

  return (
    <div className="flex flex-col md:h-[calc(100vh-140px)]">
      <PosShell
        containerClassName="flex-1 min-h-0"
        left={
          <div className="space-y-3">
            <div className="sticky top-0 z-10 bg-[var(--bg-page)] pb-2 -mt-0.5 pt-0.5 space-y-2">
              <PosSearchBar
                products={pos.products}
                onAdd={pos.quickAdd}
                onAddUnit={pos.addToCartWithUnit}
                onUnknownBarcode={(b) => { setQuickCreate({ barcode: b }); setQcForm({ name: "", sellingPrice: 0 }); }}
                mode="retail"
                scannerActive={showScanner}
                onToggleScanner={() => { if (!showScanner) startScanner(); else stopScanner(); }}
                placeholder="Search by name, barcode, or SKU..."
                autoFocus
              />
              {showScanner && (
                <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                  <div id="barcode-scanner" ref={scannerContainerRef} className="w-full aspect-video bg-black rounded-xl overflow-hidden" />
                  <p className="text-xs text-slate-400 mt-2 text-center">Point camera at a barcode</p>
                </div>
              )}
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
              emptyTitle={pos.products.length === 0 ? "Start Selling" : "No products here"}
              emptyDescription={
                pos.products.length === 0
                  ? "Your store is empty. Add your first product or load demo products to get started."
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
                            { name: "Coca-Cola 500ml", sellingPrice: 15, costPrice: 10, trackStock: true, stock: 100, barcode: "8901072100028" },
                            { name: "Iced Coffee", sellingPrice: 34, costPrice: 15, trackStock: true, stock: 80 },
                            { name: "Chicken Biryani", sellingPrice: 90, costPrice: 45, trackStock: true, stock: 50 },
                            { name: "Fresh Lime Juice", sellingPrice: 26, costPrice: 8, trackStock: true, stock: 80 },
                            { name: "Chocolate Cake", sellingPrice: 45, costPrice: 20, trackStock: true, stock: 30 },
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

      {quickCreate && (
        <Modal
          open
          onClose={() => setQuickCreate(null)}
          title="Product Not Found"
          size="sm"
          footer={
            <div className="flex gap-2 w-full">
              <Button className="flex-1 bg-sales hover:bg-sales/90" onClick={handleQuickCreate} disabled={qcLoading || !qcForm.name}>
                {qcLoading ? "Creating..." : "Create & Add to Cart"}
              </Button>
              <Button variant="secondary" onClick={() => setQuickCreate(null)}>Cancel</Button>
            </div>
          }
        >
          <p className="text-sm text-slate-400 mb-4">Barcode: <strong>{quickCreate.barcode}</strong></p>
          <div className="space-y-3">
            <Input placeholder="Product name *" value={qcForm.name} onChange={(e) => setQcForm({ ...qcForm, name: e.target.value })} autoFocus />
            <Input type="number" placeholder="Selling price" value={qcForm.sellingPrice || ""} onChange={(e) => setQcForm({ ...qcForm, sellingPrice: Number(e.target.value) })} />
          </div>
        </Modal>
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
          title={`Select Variant — ${vm.product.name}`}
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
    </div>
  );
}
