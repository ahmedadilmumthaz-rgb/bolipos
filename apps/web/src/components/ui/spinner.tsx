import {cn} from "@/lib/utils";

export function Spinner({className}: { className?: string }) {
  return (
    <svg
      className={cn("animate-spin text-current", className)}
      fill="none"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

export function LoadingText({ label = "Loading..." }: { label?: string }) {
  return (
    <p className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-sm">
      <Spinner className="w-4 h-4" />
      {label}
    </p>
  );
}
