import { type ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import {cn} from "@/lib/utils";

const statCardVariants = cva("rounded-2xl p-6 card-shadow", {
  variants: {
    variant: {
      default: "bg-white dark:bg-slate-800",
      success: "bg-green-50 dark:bg-green-950/40",
      warning: "bg-amber-50 dark:bg-amber-950/40",
      danger: "bg-red-50 dark:bg-red-950/40",
      info: "bg-blue-50 dark:bg-blue-950/40",
      primary: "bg-sales-light dark:bg-sales/20",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

export interface StatCardProps
  extends VariantProps<typeof statCardVariants> {
  label: ReactNode;
  value: ReactNode;
  icon?: ReactNode;
  iconClassName?: string;
  valueClassName?: string;
  className?: string;
}

export function StatCard({ label, value, icon, variant, iconClassName, valueClassName, className }: StatCardProps) {
  return (
    <div className={cn(statCardVariants({variant}), className)}>
      {icon && (
        <div className={cn(
          "w-11 h-11 rounded-xl flex items-center justify-center mb-3",
          variant === "default"
            ? "bg-sales-light text-sales dark:bg-sales/20 dark:text-sales"
            : "bg-white/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300",
          iconClassName
        )}>
          {icon}
        </div>
      )}
      <p className="label">{label}</p>
      <p className={cn("text-2xl font-bold mt-2 text-slate-800 dark:text-slate-100", valueClassName)}>
        {value}
      </p>
    </div>
  );
}

export default StatCard;
