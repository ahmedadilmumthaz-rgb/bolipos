"use client";

import { useState, useRef, useEffect } from "react";
import { Building2, ChevronDown } from "lucide-react";

import { useAuth } from "@/store/auth";

export default function StoreDropdown() {
  const user = useAuth((s) => s.user);
  const tenant = useAuth((s) => s.tenant);
  const tenants = useAuth((s) => s.tenants);
  const switchTenant = useAuth((s) => s.switchTenant);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // Only staff on the store's tenant get a switcher; owners/admins manage multiple stores.
  const canSwitch = user && tenants.length > 1;

  if (!canSwitch) return null;

  const onPick = async (id: string) => {
    if (id === useAuth.getState().tenant?.slug) return;
    setBusy(true);
    setOpen(false);
    try {
      await switchTenant(id);
      window.location.href = "/";
    } catch {
      setBusy(false);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} disabled={busy}
        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 text-sm min-h-10 hover:bg-slate-100 transition disabled:opacity-50">
        <Building2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
        <span className="text-slate-700 dark:text-slate-200 max-w-[140px] truncate">{tenant?.name || "Store"}</span>
        <span className="text-slate-400 text-xs"><ChevronDown className="w-4 h-4 inline-block" /></span>
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 w-64 bg-white rounded-2xl card-shadow border border-slate-200 z-50 py-2">
          <p className="px-4 py-1.5 text-xs text-slate-400">Switch store</p>
          {tenants.map((t) => {
            const isCurrent = t.slug === tenant?.slug;
            return (
              <button key={t.id} onClick={() => onPick(t.id)} disabled={busy}
                className={`w-full text-left px-4 py-2.5 text-sm flex items-center gap-3 transition disabled:opacity-50 ${isCurrent ? "bg-sales-light text-sales font-medium" : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-700/60"}`}>
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${isCurrent ? "bg-sales" : "bg-slate-300 dark:bg-slate-600"}`} />
                <div className="min-w-0">
                  <p className="truncate">{t.name}</p>
                  <p className="text-xs text-slate-400 capitalize">{t.role}{t.isPrimary ? " · Home" : ""}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
