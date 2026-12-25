import { forwardRef, type TextareaHTMLAttributes } from "react";
import {cn} from "@/lib/utils";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean;
}

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        "w-full min-h-[var(--input-h)] px-4 py-2 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-sales bg-white text-sm text-slate-800 placeholder:text-slate-400 transition resize-y",
        "dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500",
        error && "border-red-400 focus:ring-red-500 dark:border-red-500",
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";

export {Textarea};
export default Textarea;
