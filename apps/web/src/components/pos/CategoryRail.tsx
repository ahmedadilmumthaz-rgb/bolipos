"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CategoryRailProps {
  categories: string[];
  active: string;
  onSelect: (category: string) => void;
  className?: string;
}

function CategoryRailBase({ categories, active, onSelect, className }: CategoryRailProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateArrows = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateArrows();
    const el = scrollerRef.current;
    if (!el) return;
    el.addEventListener("scroll", updateArrows, { passive: true });
    window.addEventListener("resize", updateArrows);
    return () => {
      el.removeEventListener("scroll", updateArrows);
      window.removeEventListener("resize", updateArrows);
    };
  }, [categories, updateArrows]);

  const scrollByAmount = (direction: -1 | 1) => {
    scrollerRef.current?.scrollBy({ left: direction * 220, behavior: "smooth" });
  };

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <button
        type="button"
        onClick={() => scrollByAmount(-1)}
        disabled={!canLeft}
        aria-label="Scroll categories left"
        title="Scroll left"
        className={cn(
          "shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-full border transition",
          canLeft
            ? "bg-white border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700"
            : "bg-white/50 border-slate-100 text-slate-300 cursor-default dark:bg-slate-800/40 dark:border-slate-800 dark:text-slate-600"
        )}
      >
        <ChevronLeft className="w-4 h-4" />
      </button>

      <div
        ref={scrollerRef}
        className="flex-1 min-w-0 flex gap-2 overflow-x-auto scrollbar-hide py-1"
      >
        {categories.map((cat) => {
          const isActive = cat === active;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => onSelect(cat)}
              className={cn(
                "shrink-0 h-10 px-4 rounded-full text-[13px] font-medium transition whitespace-nowrap",
                isActive
                  ? "bg-slate-900 text-white dark:bg-sales shadow-sm"
                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700"
              )}
            >
              {cat}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => scrollByAmount(1)}
        disabled={!canRight}
        aria-label="Scroll categories right"
        title="Scroll right"
        className={cn(
          "shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-full border transition",
          canRight
            ? "bg-white border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-700"
            : "bg-white/50 border-slate-100 text-slate-300 cursor-default dark:bg-slate-800/40 dark:border-slate-800 dark:text-slate-600"
        )}
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}

export const CategoryRail = memo(CategoryRailBase);
export default CategoryRail;
