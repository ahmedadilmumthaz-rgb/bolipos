import { type HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import {cn} from "@/lib/utils";

const cardVariants = cva("bg-white rounded-2xl border border-slate-200 dark:bg-slate-800 dark:border-slate-700", {
  variants: {
    variant: {
      default: "card-shadow",
      flat: "",
      elevated: "shadow-lg shadow-slate-200/50 dark:shadow-slate-900/40",
      interactive:
        "card-shadow transition hover:shadow-lg hover:border-sales/30 hover:-translate-y-0.5 cursor-pointer",
    },
    padding: {
      none: "",
      sm: "p-3",
      md: "p-5",
      lg: "p-6",
    },
  },
  defaultVariants: {
    variant: "default",
    padding: "none",
  },
});

export interface CardProps
  extends HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof cardVariants> {}

export function Card({ className, variant, padding, ...props }: CardProps) {
  return (
    <div className={cn(cardVariants({ variant, padding }), className)} {...props} />
  );
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 pt-5 pb-2 flex items-center justify-between gap-4", className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("card-title", className)} {...props} />;
}

export function CardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5", className)} {...props} />;
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-5 py-4 border-t border-slate-100 dark:border-slate-700 flex items-center justify-end gap-2", className)} {...props} />;
}
