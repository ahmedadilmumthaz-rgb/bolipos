"use client";

import {memo} from "react";
import {Search} from "lucide-react";
import type {Product, Modifier} from "@/lib/pos/usePOS";
import ProductCard from "./ProductCard";
import {EmptyState} from "@/components/ui";
import {cn} from "@/lib/utils";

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
    <div className={cn(
      "grid gap-3 md:gap-3.5",
      variant === "large"
        ? "grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
        : "grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
    )}>
      {products.map((product) => (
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
  );
}

export const ProductGrid = memo(ProductGridBase);
export default ProductGrid;