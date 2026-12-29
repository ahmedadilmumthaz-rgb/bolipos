"use client";

import {memo, useState} from "react";
import {Plus, Star, TrendingUp} from "lucide-react";
import type {Product, Modifier} from "@/lib/pos/usePOS";
import {formatCurrency} from "@/lib/currency";
import {cn} from "@/lib/utils";

const FALLBACK_COLORS = ["#6366f1","#22c55e","#f97316","#ef4444","#8b5cf6","#ec4899","#06b6d4","#eab308","#14b8a6","#f59e0b"];
function generateColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) { hash = name.charCodeAt(i) + ((hash << 5) - hash); }
  return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length];
}

const IMG_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export interface ProductCardProps {
  product: Product;
  onAdd: (product: Product) => void;
  variant?: "compact" | "large";
  onQuickAddModifier?: (product: Product, modifier: Modifier) => void;
  onToggleFavorite?: (product: Product, next: boolean) => void;
}

function ProductCardBase({ product, onAdd, variant = "compact", onQuickAddModifier, onToggleFavorite }: ProductCardProps) {
  const [showFav, setShowFav] = useState(!!product.isFavorite);
  const outOfStock =
    product.trackStock && typeof product.stock === "number" && product.stock <= 0;
  const hasOptions =
    (product.modifierGroups && product.modifierGroups.length > 0) ||
    (product.variants && product.variants.length > 0);
  const hasUnits = (product.units?.length || 0) > 1;
  const large = variant === "large";

  const toggleFavorite = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !showFav;
    setShowFav(next);
    onToggleFavorite?.(product, next);
  };

  const quickAddCb = onQuickAddModifier;
  const firstGroup = product.modifierGroups && product.modifierGroups.length > 0
    ? product.modifierGroups[0]
    : undefined;
  const quickMods = large && quickAddCb && firstGroup && !firstGroup.required
    ? firstGroup.modifiers.slice(0, 4)
    : [];

  return (
    <button
      type="button"
      onClick={() => onAdd(product)}
      disabled={outOfStock}
      className={cn(
        "group relative w-full rounded-2xl bg-white border border-slate-200 dark:bg-slate-800 dark:border-slate-700 text-left transition hover:shadow-md hover:border-sales/30 dark:hover:border-sales/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-sales overflow-hidden",
        large ? "p-3 md:p-4" : "",
        outOfStock ? "opacity-60" : "active:scale-[0.98]"
      )}
    >
      <div className={cn("relative w-full overflow-hidden", large ? "aspect-[1/1] rounded-xl bg-slate-100 dark:bg-slate-700" : "")}>
        {product.image ? (
          <img
            src={IMG_BASE + product.image}
            alt=""
            loading="lazy"
            className={cn(
              "w-full object-cover bg-slate-100 dark:bg-slate-700",
              large ? "h-full" : "aspect-[4/3]"
            )}
          />
        ) : (
          <div
            className={cn(
              "w-full flex items-center justify-center text-white font-bold",
              large ? "aspect-[1/2] text-4xl" : "aspect-[4/3] text-3xl"
            )}
            style={{ backgroundColor: product.fallbackColor || generateColor(product.name) }}
          >
            {product.name.charAt(0).toUpperCase()}
          </div>
        )}

        {outOfStock && (
          <span className="absolute top-2 right-2 bg-slate-900/80 text-white text-[11px] font-medium px-2 py-0.5 rounded-full">
            Out of stock
          </span>
        )}
        {!outOfStock && typeof product.stock === "number" && product.stock > 0 && (
          <span className="absolute top-2 left-2 bg-white/90 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 text-[11px] font-medium px-2 py-0.5 rounded-full shadow-sm">
            {product.stock} left
          </span>
        )}

        {onToggleFavorite && (
          <button
            type="button"
            onClick={toggleFavorite}
            aria-label={showFav ? "Remove favorite" : "Add favorite"}
            className={cn(
              "absolute top-2 left-2 w-7 h-7 rounded-full flex items-center justify-center transition",
              showFav ? "bg-amber-400 text-white" : "bg-white/85 dark:bg-slate-900/70 text-slate-400 hover:text-amber-500"
            )}
            style={{ left: !outOfStock && typeof product.stock === "number" && product.stock > 0 ? undefined : "0.5rem" }}
          >
            <Star className="w-4 h-4" fill={showFav ? "currentColor" : "none"} />
          </button>
        )}

        {product.isPopular && (
          <span className={cn(
            "inline-flex items-center gap-1 bg-orange-500 text-white text-[11px] font-medium px-2 py-0.5 rounded-full shadow-sm",
            outOfStock ? "absolute top-2 right-2" : "absolute top-2 right-2"
          )}>
            <TrendingUp className="w-3.5 h-3.5" /> Popular
          </span>
        )}
      </div>

      <div className={cn("pt-3", large ? "pt-2" : "p-3")}>
        <p className="text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500 font-medium truncate">
          {product.category?.name || product.type}
        </p>
        <h3 className={cn(
          "leading-snug font-semibold text-slate-800 dark:text-slate-100 line-clamp-2 mt-0.5 min-h-[2.6em]",
          large ? "text-base" : "text-[15px]"
        )}>
          {product.name}
        </h3>
        <div className={cn("flex items-end justify-between gap-2", large ? "mt-3" : "mt-2")}>
          <p className={cn("font-bold text-slate-900 dark:text-slate-50", large ? "text-xl" : "text-lg")}>
            {formatCurrency(product.sellingPrice)}
          </p>
          <span
            className={cn(
              "inline-flex items-center justify-center rounded-full shrink-0 transition",
              large ? "w-11 h-11" : "w-9 h-9",
              outOfStock
                ? "bg-slate-200 text-slate-400 dark:bg-slate-700"
                : "bg-sales text-white group-hover:bg-sales/90 group-active:scale-95"
            )}
            aria-hidden
          >
            <Plus className={large ? "w-6 h-6" : "w-5 h-5"} />
          </span>
        </div>

        {quickMods.length > 0 && (
          <div className="flex gap-1 flex-wrap mt-2.5" onClick={(e) => e.stopPropagation()}>
            {quickMods.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={(e) => { e.stopPropagation(); quickAddCb && quickAddCb(product, m); }}
                className="text-[11px] px-2 py-1 rounded-full bg-slate-100 hover:bg-sales/15 text-slate-600 hover:text-sales dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-sales/20 font-medium transition"
              >
                + {m.name}
              </button>
            ))}
          </div>
        )}
        {hasOptions && quickMods.length === 0 && (
          <p className="text-[11px] text-sales dark:text-sales/80 font-medium mt-1">
            + add-ons or options
          </p>
        )}
        {hasUnits && (
          <p className="text-[11px] text-slate-400 dark:text-slate-500 font-medium mt-1">
            {product.units!.length} selling units (tap to choose)
          </p>
        )}
      </div>
    </button>
  );
}

export const ProductCard = memo(ProductCardBase);
export default ProductCard;