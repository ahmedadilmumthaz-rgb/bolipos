"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {cn} from "@/lib/utils";

interface DropdownProps {
  trigger: (open: boolean) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: "left" | "right";
  className?: string;
  panelClassName?: string;
  closeOnSelect?: boolean;
}

export function Dropdown({
  trigger,
  children,
  align = "left",
  className,
  panelClassName,
  closeOnSelect = true,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", keyHandler);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", keyHandler);
    };
  }, []);

  const close = () => setOpen(false);

  return (
    <div ref={ref} className={cn("relative", className)}>
      {trigger(open)}
      {open && (
        <div
          className={cn(
            "absolute top-full mt-2 z-50 bg-white dark:bg-slate-800 rounded-2xl card-shadow border border-slate-200 dark:border-slate-700 py-2 min-w-[11rem]",
            align === "left" ? "left-0" : "right-0",
            panelClassName
          )}
          onClick={() => {
            if (closeOnSelect) close();
          }}
        >
          {typeof children === "function" ? children(close) : children}
        </div>
      )}
    </div>
  );
}

export function DropdownItem({
  className,
  onClick,
  active,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full text-left px-4 py-2.5 text-sm flex items-center gap-3 transition",
        active
          ? "bg-sales-light text-sales dark:bg-sales/25 dark:text-sales"
          : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700/50",
        className
      )}
      {...props}
    />
  );
}

export default Dropdown;
