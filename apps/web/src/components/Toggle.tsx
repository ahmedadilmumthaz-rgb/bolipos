"use client";

import { useId } from "react";

export default function Toggle({
  enabled,
  onChange,
  label,
  disabled,
}: {
  enabled: boolean;
  onChange: () => void;
  /** Accessible name for screen readers (the switch itself has no visible text). */
  label?: string;
  disabled?: boolean;
}) {
  // Fallback accessible name when no label is passed.
  const autoId = useId();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-labelledby={label ? undefined : autoId}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-sales focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-900 disabled:cursor-not-allowed disabled:opacity-50 ${
        enabled ? "bg-sales" : "bg-slate-300 dark:bg-slate-600"
      }`}
    >
      <span
        className={`pointer-events-none block h-5 w-5 rounded-full bg-white shadow-md ring-1 ring-black/5 transition-transform duration-200 ${
          enabled ? "translate-x-5" : "translate-x-0"
        }`}
      />
      {!label && <span id={autoId} className="sr-only">Toggle</span>}
    </button>
  );
}
