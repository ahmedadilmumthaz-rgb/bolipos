"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import {ChevronDown} from "lucide-react";

import {api} from "@/lib/api";
import {cachedGet} from "@/lib/api";
import {useAuth} from "@/store/auth";

const SWITCHABLE_ROLES = ["administrator", "owner", "manager"];

interface Outlet {
  id: string; name: string; type: string; isActive: boolean;
}

export interface CurrentOutletState {
  outlets: Outlet[];
  currentId: string | null;
  current: Outlet | undefined;
  switchOutlet: (id: string) => void;
  outletsLoading: boolean;
}

export function useCurrentOutlet() {
  const user = useAuth((s) => s.user);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("currentOutletId");
    if (saved) setCurrentId(saved);
    cachedGet<Outlet[]>("/outlets").then((list) => {
      // If user has an assigned outlet, restrict to that outlet only
      const filtered = user?.outletId
        ? list.filter((o) => o.id === user.outletId)
        : list;
      setOutlets(filtered);
      const saved = localStorage.getItem("currentOutletId");
      if (saved && filtered.some((o) => o.id === saved)) return;
      if (filtered.length > 0) {
        setCurrentId(filtered[0].id);
        localStorage.setItem("currentOutletId", filtered[0].id);
      }
    }).catch(() => {});
  }, [user?.outletId]);

  const switchOutlet = useCallback((id: string) => {
    setCurrentId(id);
    localStorage.setItem("currentOutletId", id);
    // Outlet scoped settings (business mode, tax, receipts, modules…) change
    // with the outlet — reload so every page picks up fresh data.
    try { window.location.reload(); } catch { /* ignore */ }
  }, []);

  const current = outlets.find((o) => o.id === currentId);

  return { outlets, currentId, current, switchOutlet, outletsLoading: outlets.length === 0 } as CurrentOutletState;
}

export default function OutletDropdown({ outlets, currentId, current, switchOutlet }: {
  outlets: Outlet[]; currentId: string | null; current: Outlet | undefined;
  switchOutlet: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const user = useAuth((s) => s.user);
  const canSwitch = user && SWITCHABLE_ROLES.includes(user.role);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  if (!canSwitch || outlets.length <= 1) return null;

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)}
        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 text-sm min-h-10 hover:bg-slate-100 transition">
        <span className="w-2 h-2 rounded-full bg-sales" />
        <span className="text-slate-700 max-w-[120px] truncate">{current?.name || "Select outlet"}</span>
        <span className="text-slate-400 text-xs"><ChevronDown className="w-4 h-4 inline-block" /></span>
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 w-56 bg-white rounded-2xl card-shadow border border-slate-200 z-50 py-2">
          {outlets.map((o) => (
            <button key={o.id} onClick={() => { switchOutlet(o.id); setOpen(false); window.location.reload(); }}
              className={`w-full text-left px-4 py-2.5 text-sm flex items-center gap-3 transition ${o.id === currentId ? "bg-sales-light text-sales font-medium" : "text-slate-600 hover:bg-slate-50"}`}>
              <span className="w-2 h-2 rounded-full bg-sales flex-shrink-0" />
              <div className="min-w-0">
                <p className="truncate">{o.name}</p>
                <p className="text-xs text-slate-400 capitalize">{o.type}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
