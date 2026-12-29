"use client";

import {useState} from "react";
import { Banknote, Calendar, Package, ShoppingCart } from "lucide-react";

const ACTIONS = [
  { label: "New Sale", href: "/pos", icon: <ShoppingCart className="w-5 h-5" />, modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
  { label: "New Reservation", href: "/reservations", icon: <Calendar className="w-5 h-5" />, modes: ["restaurant", "spa", "hybrid"] },
  { label: "Receive Stock", href: "/purchasing", icon: <Package className="w-5 h-5" />, modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
  { label: "Add Expense", href: "/accounting", icon: <Banknote className="w-5 h-5" />, modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"] },
];

export default function Fab({ businessMode = null }: { businessMode?: string | null }) {
  const [fabOpen, setFabOpen] = useState(false);
  const actions = ACTIONS.filter((a) => !a.modes || (businessMode && a.modes.includes(businessMode)));

  if (actions.length === 0) return null;

  return (
    <div className="fixed bottom-6 right-6 z-40">
      <div className="relative">
        <button onClick={() => setFabOpen(!fabOpen)}
          className="w-14 h-14 bg-sales text-white rounded-full shadow-lg hover:bg-sales/90 transition flex items-center justify-center text-2xl">
          {fabOpen ? "✕" : "+"}
        </button>
        {fabOpen && (
          <>
            <div className="fixed inset-0 z-[-1]" onClick={() => setFabOpen(false)} />
            <div className="absolute bottom-16 right-0">
              <div className="bg-white dark:bg-slate-800 rounded-2xl card-shadow border border-slate-200 dark:border-slate-700 p-2 space-y-1 min-w-44">
                {actions.map((action) => (
                  <a key={action.label} href={action.href} onClick={() => setFabOpen(false)}
                    className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm hover:bg-slate-50 dark:hover:bg-slate-700 transition">
                    <span>{action.icon}</span>
                    {action.label}
                  </a>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
