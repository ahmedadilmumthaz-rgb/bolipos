import { type LabelHTMLAttributes } from "react";
import {cn} from "@/lib/utils";

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn("block text-[13px] font-medium text-slate-500 mb-1.5 dark:text-slate-400", className)}
      {...props}
    />
  );
}

export default Label;
