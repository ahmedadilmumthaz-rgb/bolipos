"use client";

import { useEffect, useState } from "react";
import {useRouter} from "next/navigation";
import { socketClient, useSocketConnected } from "@/lib/socket";
import {ToastProvider} from "@/components/Toast";
import {api, cachedGet} from "@/lib/api";
import {useAuth} from "@/store/auth";
import {syncEngine} from "@/lib/sync";
import {localDB} from "@/lib/db";
import {useOnlineStatus} from "@/hooks/useOnlineStatus";
import {setCurrency} from "@/lib/currency";
import {useCurrentOutlet} from "@/components/OutletDropdown";
import CommandPalette from "@/components/CommandPalette";
import ImpersonationBanner from "@/components/ImpersonationBanner";
import Sidebar, {modeLabels} from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import StatusBar from "@/components/layout/StatusBar";
import ShortcutsModal from "@/components/layout/ShortcutsModal";
import Fab from "@/components/layout/Fab";

const ALL_SIDEBAR_PERMS = ["can_refund", "can_void", "can_discount", "can_edit_price", "can_view_reports", "can_adjust_inventory", "can_verify_payments", "can_manage_users", "can_manage_settings", "can_view_accounting"];

const sidebarPermDefaults: Record<string, string[]> = {
  administrator: [...ALL_SIDEBAR_PERMS],
  owner: [...ALL_SIDEBAR_PERMS],
  manager: ["can_view_reports", "can_view_accounting"],
  supervisor: ["can_view_reports"],
  cashier: [],
  waiter: [],
  kitchen_staff: [],
  inventory_staff: [],
  accountant: ["can_view_reports", "can_view_accounting"],
  auditor: ["can_view_reports", "can_view_accounting"],
};

export default function DashboardLayout({children}: { children: React.ReactNode }) {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [businessMode, setBusinessMode] = useState<string | null>(() => {
    try { return localStorage.getItem("businessMode"); } catch { return null; }
  });
  const currentUser = useAuth((s) => s.user);
  const currentTenant = useAuth((s) => s.tenant);
  const storedPerms = currentUser?.permissions ? JSON.parse(currentUser.permissions) : null;
  const userPerms: string[] = storedPerms || sidebarPermDefaults[currentUser?.role || ""] || [];
  const [registerStatus, setRegisterStatus] = useState<{ isOpen: boolean; session: any } | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [enabledModules, setEnabledModules] = useState<string[] | null>(null);
  const [billingBanner, setBillingBanner] = useState<{ type: "warning" | "error" | "info"; message: string } | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [darkMode, setDarkMode] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem("collapsedSections") || "[]")); } catch { return new Set(); }
  });
  const online = useOnlineStatus();

  const toggleSection = (section: string) => {
    const next = new Set(collapsedSections);
    if (next.has(section)) next.delete(section); else next.add(section);
    setCollapsedSections(next);
    localStorage.setItem("collapsedSections", JSON.stringify([...next]));
  };

  useEffect(() => {
    const saved = localStorage.getItem("theme");
    if (saved === "dark" || (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
      setDarkMode(true);
      document.documentElement.classList.add("dark");
    }
  }, []);

  useEffect(() => {
    if (darkMode) { document.documentElement.classList.add("dark"); localStorage.setItem("theme", "dark"); }
    else { document.documentElement.classList.remove("dark"); localStorage.setItem("theme", "light"); }
  }, [darkMode]);

  useEffect(() => {
    const handler = (e: Event) => { e.preventDefault(); setInstallPrompt(e); };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const result = await installPrompt.userChoice;
    if (result.outcome === "accepted") setInstallPrompt(null);
  };
  const wsConnected = useSocketConnected();
  const outletState = useCurrentOutlet();

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) { router.replace("/login"); return; }
    let tokenValid = true;
    try {
      const payload = JSON.parse(atob(token.split(".")[1]));
      if (payload.exp && payload.exp < Date.now() / 1000) tokenValid = false;
    } catch { tokenValid = false; }
    if (!tokenValid) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      localStorage.removeItem("tenant");
      router.replace("/login");
      return;
    }
    useAuth.getState().loadToken();
    if (useAuth.getState().user?.role === "platform_admin") {
      router.replace("/admin/tenants");
      return;
    }
    setAuthed(true);
    socketClient.connect(token);

    const role = useAuth.getState().user?.role;
    if (window.location.pathname === "/" && ["owner", "administrator", "manager"].includes(role || "")) {
      router.replace("/dashboard/executive");
    }

    cachedGet<any>("/settings").then((s) => {
      const mode = s.businessMode || "retail";
      setBusinessMode(mode);
      try { localStorage.setItem("businessMode", mode); } catch {}
      setCurrency(s.currency || "MVR");
      if (s.enabledModules) {
        try { setEnabledModules(JSON.parse(s.enabledModules)); } catch {}
      }
    }).catch(() => {
      setBusinessMode((prev) => prev || "retail");
    });
    const onSettingsUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail || {};
      if (detail.businessMode) {
        setBusinessMode(detail.businessMode);
        try { localStorage.setItem("businessMode", detail.businessMode); } catch {}
      }
      if (Array.isArray(detail.enabledModules)) setEnabledModules(detail.enabledModules);
      else if (detail.enabledModules) {
        try { setEnabledModules(JSON.parse(detail.enabledModules)); } catch {}
      }
    };
    window.addEventListener("settings:updated", onSettingsUpdated);
    cachedGet<any>("/register/status").then(setRegisterStatus).catch(() => {});
    useAuth.getState().fetchProfile();

    cachedGet<any>("/billing").then((b) => {
      let banner: { type: "warning" | "error" | "info"; message: string } | null = null;
      if (b.status === "expired") {
        banner = { type: "error", message: "Your trial has expired. Upgrade to continue using BoliPOS." };
      } else if (b.status === "trial" && b.trialDaysLeft != null && b.trialDaysLeft <= 7) {
        banner = { type: "warning", message: `Your trial expires in ${b.trialDaysLeft} day${b.trialDaysLeft !== 1 ? "s" : ""}. Upgrade now to keep access.` };
      } else if (b.usage?.maxOutlets != null && b.usage.maxOutlets - b.usage.outlets <= 1) {
        banner = { type: "info", message: `You've used ${b.usage.outlets} of ${b.usage.maxOutlets} outlets. Upgrade for additional locations.` };
      }
      setBillingBanner(banner);
    }).catch(() => {});

    cachedGet<any>("/onboarding").then((o) => {
      if (o.onboardingCompleted === false && useAuth.getState().user?.role !== "platform_admin") {
        router.replace("/onboarding");
      }
    }).catch(() => {});

    syncEngine.start();

    const shortcutHandler = (e: KeyboardEvent) => {
      if (e.key === "?" && !e.ctrlKey && !e.metaKey) { setShowShortcuts(true); }
      if (e.key === "Escape") setShowShortcuts(false);
    };
    document.addEventListener("keydown", shortcutHandler);

    const pollPending = () => localDB.getPendingCount().then(setPendingSyncCount).catch(() => {});
    pollPending();
    const pendingInterval = setInterval(pollPending, 10000);

    return () => {
      clearInterval(pendingInterval);
      document.removeEventListener("keydown", shortcutHandler);
      window.removeEventListener("settings:updated", onSettingsUpdated);
    };
  }, [router]);

  if (!authed) return null;

  const modeLabel = businessMode ? modeLabels[businessMode] || businessMode : "Loading...";

  return (
    <div className="flex h-screen">
      <Sidebar
        businessMode={businessMode}
        modeLabel={modeLabel}
        currentTenant={currentTenant}
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed(!collapsed)}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        collapsedSections={collapsedSections}
        onToggleSection={toggleSection}
        enabledModules={enabledModules}
        userPerms={userPerms}
      />

      <main className="flex-1 overflow-y-auto">
        <ImpersonationBanner />
        <Header
          registerStatus={registerStatus}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode(!darkMode)}
          installPrompt={installPrompt}
          onInstall={handleInstall}
          outletState={outletState}
          wsConnected={wsConnected}
          onOpenMobile={() => setSidebarOpen(true)}
        />
        <StatusBar online={online} pendingSyncCount={pendingSyncCount} onShowShortcuts={() => setShowShortcuts(true)} />

        {billingBanner && (
          <div className={`px-5 lg:px-8 ${billingBanner.type === "error" ? "bg-red-50 border-b border-red-200 dark:bg-red-950/40 dark:border-red-900" : billingBanner.type === "warning" ? "bg-amber-50 border-b border-amber-200 dark:bg-amber-950/40 dark:border-amber-900" : "bg-sky-50 border-b border-sky-200 dark:bg-sky-950/40 dark:border-sky-900"}`}>
            <div className="flex items-center justify-between py-2.5">
              <p className={`text-sm font-medium ${billingBanner.type === "error" ? "text-red-700 dark:text-red-300" : billingBanner.type === "warning" ? "text-amber-700 dark:text-amber-300" : "text-sky-700 dark:text-sky-300"}`}>
                {billingBanner.message}
              </p>
              <div className="flex items-center gap-3">
                <a href="/billing" className={`text-xs font-semibold ${billingBanner.type === "error" ? "text-red-700 dark:text-red-300" : "text-sales dark:text-sales"} hover:underline whitespace-nowrap`}>Upgrade →</a>
                <button onClick={() => setBillingBanner(null)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-sm">✕</button>
              </div>
            </div>
          </div>
        )}

        <div className="p-5 lg:p-8 space-y-6 relative">
          <ToastProvider>{children}</ToastProvider>

          <ShortcutsModal open={showShortcuts} onClose={() => setShowShortcuts(false)} />
          <CommandPalette businessMode={businessMode} enabledModules={enabledModules} userPerms={userPerms} />
          <Fab businessMode={businessMode} />
        </div>
      </main>
    </div>
  );
}
