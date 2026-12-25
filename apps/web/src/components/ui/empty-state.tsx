import { type ReactNode } from "react";
import {cn} from "@/lib/utils";

interface EmptyStateProps {
  icon?: ReactNode;
  title?: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title = "No data", description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("text-center py-16 px-4", className)}>
      {icon && (
        <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-700/60 flex items-center justify-center text-slate-400 dark:text-slate-400 mb-4">
          {icon}
        </div>
      )}
      {title && <p className="font-semibold text-slate-700 dark:text-slate-200">{title}</p>}
      {description && (
        <p className="text-sm text-slate-400 dark:text-slate-500 mt-1">{description}</p>
      )}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export default EmptyState;
