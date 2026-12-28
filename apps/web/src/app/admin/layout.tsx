"use client";

import { useEffect, useState } from "react";
import { BarChart3, ClipboardList, CreditCard, HeartPulse, NotebookPen, Package, Store, Wand2 } from "lucide-react";

import { usePathname, useRouter } from "next/navigation";
import {useAuth} from "@/store/auth";
import Link from "next/link";

const navItems = [
  { label: "Dashboard", icon: <BarChart3 className="w-5 h-5" />, href: "/admin" },
  { label: "Tenants", icon: <Store className="w-5 h-5" />, href: "/admin/tenants" },
  { label: "Master Catalog", icon: <Package className="w-5 h-5" />, href: "/admin/master-catalog" },
  { label: "Plans", icon: <ClipboardList className="w-5 h-5" />, href: "/admin/plans" },
  { label: "Subscriptions", icon: <CreditCard className="w-5 h-5" />, href: "/admin/subscriptions" },
  { label: "Demo Tenants", icon: <Wand2 className="w-5 h-5" />, href: "/admin/demo-tenants" },
  { label: "Operations", icon: <HeartPulse className="w-5 h-5" />, href: "/admin/operations" },
  { label: "Audit Log", icon: <NotebookPen className="w-5 h-5" />, href: "/admin/audit-log" },
];

export default function AdminLayout({children}: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const tenant = useAuth((s) => s.tenant);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) { router.replace("/login"); return; }
    useAuth.getState().loadToken();
    const u = useAuth.getState().user;
    if (u?.role !== "platform_admin") {
      router.replace(u ? "/" : "/login");
      return;
    }
    setAuthed(true);
  }, []);

  if (!authed) return null;

  return (
    <div className="flex h-screen">
      <aside className="w-64 bg-gradient-to-b from-slate-950 to-slate-900 text-white flex flex-col shrink-0">
        <div className="p-6 border-b border-white/10">
          <h1 className="text-xl font-bold tracking-wide">BoliPOS</h1>
          <p className="text-xs text-slate-400 mt-1">Platform Admin</p>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-1">
          {navItems.map((item) => {
            const isActive = pathname === item.href || (item.href !== "/admin" && pathname.startsWith(item.href));
            return (
              <Link key={item.label} href={item.href}
                className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition ${
                  isActive ? "bg-sales/20 text-sales" : "text-slate-400 hover:text-white hover:bg-white/5"
                }`}>
                <span>{item.icon}</span>
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-white/10 p-4">
          <div className="bg-white/5 rounded-2xl p-4">
            <p className="text-xs text-slate-400 truncate">{user?.name || "Admin"}</p>
            <p className="text-xs text-slate-500 truncate">{user?.email}</p>
          </div>
          <button onClick={() => { useAuth.getState().logout(); router.replace("/login"); }}
            className="w-full mt-2 text-xs text-slate-500 hover:text-slate-300 transition text-center py-2">
            Sign Out
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto bg-slate-50">
        <div className="p-8">{children}</div>
      </main>
    </div>
  );
}
