"use client";

import { useEffect, useState } from "react";
import { BarChart3, ClipboardList, CreditCard, HeartPulse, Inbox, KeyRound, NotebookPen, Package, Store, Wand2 } from "lucide-react";

import { usePathname, useRouter } from "next/navigation";
import {useAuth} from "@/store/auth";
import {api} from "@/lib/api";
import { useToast } from "@/components/Toast";
import {Button, Input, Label, Modal} from "@/components/ui";
import Link from "next/link";

const navItems = [
  { label: "Dashboard", icon: <BarChart3 className="w-5 h-5" />, href: "/admin" },
  { label: "Tenants", icon: <Store className="w-5 h-5" />, href: "/admin/tenants" },
  { label: "Catalog Requests", icon: <Inbox className="w-5 h-5" />, href: "/admin/catalog-submissions" },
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
  const { toast } = useToast();
  const user = useAuth((s) => s.user);
  const tenant = useAuth((s) => s.tenant);
  const [authed, setAuthed] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [pwSaving, setPwSaving] = useState(false);
  const [pendingCatalog, setPendingCatalog] = useState(0);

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

  useEffect(() => {
    if (!authed) return;
    let active = true;
    const loadCount = () => {
      api.get<{ count: number }>("/platform/master-products/submissions/pending-count")
        .then((r) => { if (active) setPendingCatalog(Number(r?.count) || 0); })
        .catch(() => {});
    };
    loadCount();
    const timer = setInterval(loadCount, 60000);
    window.addEventListener("catalog-submissions:updated", loadCount);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("catalog-submissions:updated", loadCount);
    };
  }, [authed]);

  const changePassword = async () => {
    if (!pw.current || !pw.next) { toast("Fill in all password fields", "error"); return; }
    if (pw.next.length < 6) { toast("New password must be at least 6 characters", "error"); return; }
    if (pw.next !== pw.confirm) { toast("Passwords do not match", "error"); return; }
    setPwSaving(true);
    try {
      await api.post("/auth/change-password", { currentPassword: pw.current, newPassword: pw.next });
      toast("Password changed!", "success");
      setShowPassword(false);
      setPw({ current: "", next: "", confirm: "" });
    } catch (e) {
      toast((e as { message?: string })?.message || "Failed to change password", "error");
    }
    setPwSaving(false);
  };

  if (!authed) return null;

  return (
    <div className="flex h-screen">
      <aside className="w-64 bg-gradient-to-b from-slate-950 to-slate-900 text-white flex flex-col shrink-0">
        <div className="p-5 border-b border-white/10">
          <a href="/" className="flex items-center gap-2.5" aria-label="BoliPOS home">
            <img src="/icons/bolipos.svg" alt="BoliPOS" className="w-9 h-9 rounded-xl shrink-0" />
            <span className="text-xl font-bold tracking-wide">BoliPOS</span>
          </a>
          <p className="text-xs text-slate-400 mt-2 pl-[46px]">Platform Admin</p>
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
                <span className="flex-1">{item.label}</span>
                {item.href === "/admin/catalog-submissions" && pendingCatalog > 0 && (
                  <span className="min-w-5 h-5 px-1.5 rounded-full bg-amber-500 text-white text-[11px] font-bold flex items-center justify-center">
                    {pendingCatalog > 99 ? "99+" : pendingCatalog}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-white/10 p-4">
          <div className="bg-white/5 rounded-2xl p-4">
            <p className="text-xs text-slate-400 truncate">{user?.name || "Admin"}</p>
            <p className="text-xs text-slate-500 truncate">{user?.email}</p>
          </div>
          <button onClick={() => setShowPassword(true)}
            className="w-full mt-2 flex items-center justify-center gap-1.5 text-xs text-slate-400 hover:text-white transition text-center py-2">
            <KeyRound className="w-3.5 h-3.5" /> Change Password
          </button>
          <button onClick={() => { useAuth.getState().logout(); router.replace("/login"); }}
            className="w-full text-xs text-slate-500 hover:text-slate-300 transition text-center py-2">
            Sign Out
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto bg-slate-50">
        <div className="p-8">{children}</div>
      </main>

      <Modal
        open={showPassword}
        onClose={() => setShowPassword(false)}
        title="Change Admin Password"
        size="sm"
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setShowPassword(false)}>Cancel</Button>
            <Button className="flex-1" onClick={changePassword} disabled={pwSaving}>
              {pwSaving ? "Saving..." : "Change Password"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <Label>Current password</Label>
            <Input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} placeholder="Current password" autoComplete="current-password" />
          </div>
          <div>
            <Label>New password</Label>
            <Input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} placeholder="At least 6 characters" autoComplete="new-password" />
          </div>
          <div>
            <Label>Confirm new password</Label>
            <Input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} placeholder="Repeat new password" autoComplete="new-password" />
          </div>
        </div>
      </Modal>
    </div>
  );
}
