import { forwardRef, type SelectHTMLAttributes } from "react";
import {cn} from "@/lib/utils";

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  error?: boolean;
}

const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, error, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        "w-full h-[var(--input-h)] px-4 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-sales bg-white text-sm text-slate-800 transition cursor-pointer",
        "dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100",
        error && "border-red-400 focus:ring-red-500 dark:border-red-500",
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = "Select";

export {Select};
export default Select;
