"use client";

import {memo} from "react";
import {cn} from "@/lib/utils";

export interface CategoryRailProps {
  categories: string[];
  active: string;
  onSelect: (category: string) => void;
  className?: string;
}

function CategoryRailBase({ categories, active, onSelect, className }: CategoryRailProps) {
  return (
    <div
      className={cn(
        "flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1 py-1",
        className
      )}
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
  );
}

export const CategoryRail = memo(CategoryRailBase);
export default CategoryRail;
