import { type HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import {cn} from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
        success: "bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-400",
        warning: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400",
        danger: "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-400",
        pending: "bg-yellow-100 text-yellow-800 dark:bg-yellow-950/50 dark:text-yellow-400",
        info: "bg-sky-100 text-sky-700 dark:bg-sky-950/50 dark:text-sky-400",
        primary: "bg-sales-light text-sales dark:bg-sales/25 dark:text-sales",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({variant}), className)} {...props} />;
}

export {badgeVariants};

export type StatusKey =
  | "completed"
  | "success"
  | "paid"
  | "active"
  | "open"
  | "approved"
  | "delivered"
  | "received"
  | "available"
  | "in_stock"
  | "fulfilled"
  | "verified"
  | "pending"
  | "held"
  | "partial"
  | "processing"
  | "awaiting"
  | "submitted"
  | "requested"
  | "reserved"
  | "pending_verification"
  | "draft"
  | "pending_payment"
  | "unpaid"
  | "due"
  | "refunded"
  | "voided"
  | "cancelled"
  | "failed"
  | "rejected"
  | "closed"
  | "inactive"
  | "out_of_stock"
  | "out"
  | "expired"
  | "lost"
  | "blocked"
  | "archived";

const STATUS_MAP: Record<string, BadgeProps["variant"]> = {
  completed: "success", success: "success", paid: "success", active: "success",
  open: "success", approved: "success", delivered: "success", received: "success",
  available: "success", in_stock: "success", fulfilled: "success", verified: "success",
  sync: "success", confirmed: "success",
  seated: "info", no_show: "warning",
  pending: "pending", held: "pending", partial: "pending", processing: "pending",
  awaiting: "pending", submitted: "pending", requested: "pending", reserved: "pending",
  pending_verification: "warning", draft: "neutral", pending_payment: "warning",
  pending_approval: "warning", unpaid: "warning", due: "warning",
  refunded: "info", active_sync: "info",
  voided: "danger", cancelled: "danger", failed: "danger", rejected: "danger",
  closed: "neutral", inactive: "neutral", out_of_stock: "danger", out: "danger",
  expired: "danger", lost: "danger", blocked: "danger", archived: "neutral",
};

export function statusVariant(status?: string | null): BadgeProps["variant"] {
  if (!status) return "neutral";
  return STATUS_MAP[status] || "neutral";
}
