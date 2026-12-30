"use client";

import {memo, useEffect, useMemo, useRef, useState} from "react";
import {Search} from "lucide-react";
import type {Product, Modifier} from "@/lib/pos/usePOS";
import ProductCard from "./ProductCard";
import {Button, EmptyState} from "@/components/ui";
import {cn} from "@/lib/utils";

/**
 * Large catalogs (thousands of products) must not create thousands of DOM
 * nodes at once. Render an initial page and load more as the cashier scrolls
 * (or taps "Load more").
 */
const PAGE_SIZE = 48;

export interface ProductGridProps {
  products: Product[];
  onAdd: (product: Product) => void;
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: React.ReactNode;
  variant?: "compact" | "large";
  onQuickAddModifier?: (product: Product, modifier: Modifier) => void;
  onToggleFavorite?: (product: Product, next: boolean) => void;
}

function ProductGridBase({ products, onAdd, emptyTitle, emptyDescription, emptyAction, variant = "compact", onQuickAddModifier, onToggleFavorite }: ProductGridProps) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [products]);

  const visibleProducts = useMemo(() => products.slice(0, visibleCount), [products, visibleCount]);
  const hasMore = visibleCount < products.length;

  useEffect(() => {
    if (!hasMore || typeof IntersectionObserver === "undefined") return;
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((count) => Math.min(products.length, count + PAGE_SIZE));
        }
      },
      { rootMargin: "400px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, products.length, visibleCount]);

  if (products.length === 0) {
    return (
      <EmptyState
        icon={<Search className="w-8 h-8 text-slate-300 dark:text-slate-600" />}
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  return (
    <div className="space-y-3">
      {products.length > PAGE_SIZE && (
        <p className="text-xs text-slate-400 dark:text-slate-500">
          Showing {visibleProducts.length.toLocaleString()} of {products.length.toLocaleString()} products
        </p>
      )}

      <div className={cn(
        "grid gap-3 md:gap-3.5",
        variant === "large"
          ? "grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
          : "grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
      )}>
        {visibleProducts.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            onAdd={onAdd}
            variant={variant}
            onQuickAddModifier={onQuickAddModifier}
            onToggleFavorite={onToggleFavorite}
          />
        ))}
      </div>

      {hasMore && (
        <div ref={sentinelRef} className="flex flex-col items-center gap-2 py-4">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setVisibleCount((count) => Math.min(products.length, count + PAGE_SIZE))}
          >
            Load more products ({products.length - visibleProducts.length} remaining)
          </Button>
        </div>
      )}
      {!hasMore && products.length > PAGE_SIZE && (
        <p className="text-center text-xs text-slate-400 dark:text-slate-500 py-2">
          End of catalog — {products.length.toLocaleString()} products
        </p>
      )}
    </div>
  );
}

// Ignore unstable `emptyAction` JSX when the catalog is non-empty so cart
// updates don't re-render the whole product grid.
export const ProductGrid = memo(ProductGridBase, (prev, next) => (
  prev.products === next.products &&
  prev.onAdd === next.onAdd &&
  prev.variant === next.variant &&
  prev.onQuickAddModifier === next.onQuickAddModifier &&
  prev.onToggleFavorite === next.onToggleFavorite &&
  prev.emptyTitle === next.emptyTitle &&
  prev.emptyDescription === next.emptyDescription &&
  (prev.products.length > 0 || prev.emptyAction === next.emptyAction)
));
export default ProductGrid;
