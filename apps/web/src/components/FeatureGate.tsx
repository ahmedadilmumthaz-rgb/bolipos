"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { cachedGet } from "@/lib/api";
import { ROUTE_ACCESS, MODE_LABELS } from "@/lib/featureAccess";
import { LoadingText } from "@/components/ui";

/**
 * Blocks direct navigation to pages that don't belong to the tenant's
 * business mode (or whose module is disabled). Keeps retail mode focused.
 */
export default function FeatureGate({ route, children }: { route: string; children: ReactNode }) {
  const rule = ROUTE_ACCESS[route];
  const [state, setState] = useState<"loading" | "ready" | "blocked">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!rule) { setState("ready"); return; }
    let cancelled = false;
    const check = (settings: any) => {
      if (cancelled) return;
      const mode = settings?.businessMode || "retail";
      if (rule.modes && !rule.modes.includes(mode)) {
        const modeName = MODE_LABELS[mode] || mode;
        setMessage(`${rule.label} is not available in ${modeName} mode.`);
        setState("blocked");
        return;
      }
      if (rule.module) {
        let modules: string[] | null = null;
        try {
          modules = settings?.enabledModules ? JSON.parse(settings.enabledModules) : null;
        } catch {}
        if (modules && !modules.includes(rule.module)) {
          setMessage(`${rule.label} is disabled because the ${rule.module} module is not enabled for your store.`);
          setState("blocked");
          return;
        }
      }
      setState("ready");
    };
    cachedGet<any>("/settings")
      .then(check)
      .catch(() => {
        if (cancelled) return;
        let cachedMode: string | null = null;
        try { cachedMode = localStorage.getItem("businessMode"); } catch {}
        check({ businessMode: cachedMode || "retail" });
      });
    return () => { cancelled = true; };
  }, [route, rule]);

  if (state === "loading") return <LoadingText label="Loading..." />;

  if (state === "blocked") {
    return (
      <div className="flex flex-col items-center justify-center text-center py-16 px-4">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold mt-4 dark:text-slate-100">{rule?.label || "Feature"} unavailable</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-md">{message}</p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center justify-center rounded-xl bg-sales px-5 py-2.5 text-sm font-semibold text-white hover:bg-sales/90 transition"
        >
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}
