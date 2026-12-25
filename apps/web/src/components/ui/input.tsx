import { forwardRef, type InputHTMLAttributes } from "react";
import {cn} from "@/lib/utils";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  error?: boolean;
}

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, error, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "w-full h-[var(--input-h)] px-4 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-sales bg-white text-sm text-slate-800 placeholder:text-slate-400 transition",
        "dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500",
        error && "border-red-400 focus:ring-red-500 dark:border-red-500",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";

export {Input};
export default Input;
