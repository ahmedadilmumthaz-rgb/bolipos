import { forwardRef, cloneElement, isValidElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import {cn} from "@/lib/utils";
import {Spinner} from "./spinner";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 font-medium transition rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-sales focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap select-none",
  {
    variants: {
      variant: {
        primary:
          "bg-sales text-white hover:bg-sales/90 active:bg-sales/80",
        secondary:
          "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 active:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700 dark:hover:bg-slate-700",
        outline:
          "bg-transparent text-slate-600 border border-slate-300 hover:bg-slate-100 dark:text-slate-300 dark:border-slate-600 dark:hover:bg-slate-800",
        ghost:
          "bg-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
        danger:
          "bg-red-600 text-white hover:bg-red-700 active:bg-red-800",
        "danger-soft":
          "bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-950/60",
        success:
          "bg-green-600 text-white hover:bg-green-700 active:bg-green-800",
        "success-soft":
          "bg-green-50 text-green-700 hover:bg-green-100 dark:bg-green-950/40 dark:text-green-400 dark:hover:bg-green-950/60",
        warning:
          "bg-amber-500 text-white hover:bg-amber-600 active:bg-amber-700",
        "warning-soft":
          "bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-400 dark:hover:bg-amber-950/60",
      },
      size: {
        xs: "text-xs h-8 px-2.5",
        sm: "text-sm h-9 px-3",
        md: "text-sm h-[var(--input-h)] px-4",
        lg: "text-base h-12 px-5",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
  asChild?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading, disabled, asChild, children, ...props }, ref) => {
    const classes = cn(buttonVariants({ variant, size }), className);
    if (asChild && isValidElement(children)) {
      return cloneElement(children as React.ReactElement<{ className?: string }>, {
        className: cn(classes, (children as React.ReactElement<{ className?: string }>).props.className),
      });
    }
    return (
      <button
        ref={ref}
        className={classes}
        disabled={disabled || loading}
        {...props}
      >
        {loading && <Spinner className="w-4 h-4" />}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";

export {buttonVariants};

