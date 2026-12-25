"use client";

import type {ReactNode} from "react";
import {cn} from "@/lib/utils";

export interface PosShellProps {
  left: ReactNode;
  right: ReactNode;
  containerClassName?: string;
  rightClassName?: string;
}

/**
 * Responsive POS layout: 60/40 on desktop (3fr/2fr), 55/45 on tablet
 * (11fr/9fr). The right (cart) column is hidden below md and is rendered
 * as a mobile slide-over drawer by the page.
 */
export default function PosShell({ left, right, containerClassName, rightClassName }: PosShellProps) {
  return (
    <div
      className={cn(
        "grid md:grid-cols-[11fr_9fr] lg:grid-cols-[3fr_2fr] gap-4",
        containerClassName
      )}
    >
      <section className="min-w-0 overflow-y-auto overflow-x-hidden pb-28 md:pb-0">{left}</section>
      <aside className={cn("hidden md:flex md:min-h-0 md:overflow-hidden", rightClassName)}>
        {right}
      </aside>
    </div>
  );
}
