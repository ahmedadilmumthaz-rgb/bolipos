"use client";

import {useRouter} from "next/navigation";
import { Hand, Moon, Smartphone, Sun } from "lucide-react";

import {api} from "@/lib/api";
import {useAuth} from "@/store/auth";
import {formatCurrency} from "@/lib/currency";
import {Button} from "@/components/ui";
import OutletDropdown, { type CurrentOutletState } from "@/components/OutletDropdown";
import StoreDropdown from "@/components/StoreDropdown";
import NotificationBell from "./NotificationBell";

interface HeaderProps {
  registerStatus: { isOpen: boolean; session: any } | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  installPrompt: any;
  onInstall: () => void;
  outletState: CurrentOutletState;
  wsConnected: boolean;
  onOpenMobile: () => void;
}

export default function Header({
  registerStatus, darkMode, onToggleDarkMode, installPrompt, onInstall, outletState, wsConnected, onOpenMobile,
}: HeaderProps) {
  const router = useRouter();

  return (
    <header className="bg-white dark:bg-slate-900 sticky top-0 z-30 border-b border-slate-200 dark:border-slate-700">
      <div className="px-5 lg:px-8 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <button className="lg:hidden text-2xl min-h-10 min-w-10" onClick={onOpenMobile}>☰</button>
          <div>
            <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Dashboard</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">Welcome back <Hand className="w-4 h-4 inline-block" /></p>
          </div>
        </div>
        <div className="hidden md:flex items-center gap-3">
          <StoreDropdown />
          <OutletDropdown outlets={outletState.outlets} currentId={outletState.currentId} current={outletState.current} switchOutlet={outletState.switchOutlet} />
          <a href="/register-sessions" className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 text-sm min-h-10 hover:bg-slate-100 dark:hover:bg-slate-700 transition">
            <span className={`w-2.5 h-2.5 rounded-full ${registerStatus?.isOpen ? "bg-success" : "bg-alert"}`} />
            <span className="text-slate-600 dark:text-slate-300">
              {registerStatus?.isOpen ? `Open · ${formatCurrency(registerStatus.session?.currentCash || 0)}` : "Closed"}
            </span>
          </a>
          <NotificationBell />
          <button onClick={onToggleDarkMode}
            className="flex items-center justify-center w-10 h-10 rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 transition min-h-0"
            title={darkMode ? "Light mode" : "Dark mode"}>
            <span className="text-lg">{darkMode ? <Sun className="w-4 h-4 inline" /> : <Moon className="w-4 h-4 inline" />}</span>
          </button>
          {installPrompt && (
            <Button size="sm" onClick={onInstall}><Smartphone className="w-4 h-4 inline-block" /> Install</Button>
          )}
          <button
            onClick={() => {
              const event = new KeyboardEvent("keydown", { ctrlKey: true, key: "k" });
              document.dispatchEvent(event);
            }}
            className="flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 transition min-h-10"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <span className="hidden lg:inline">Search...</span>
            <kbd className="text-xs bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 rounded ml-1">Ctrl+K</kbd>
          </button>
          <button onClick={() => { useAuth.getState().logout(); router.replace("/login"); }}
            className="hidden md:flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition min-h-10"
            title="Sign Out">
            Sign Out
          </button>
          <div className={`w-2.5 h-2.5 rounded-full ${wsConnected ? "bg-success" : "bg-alert"}`}
            title={wsConnected ? "Connected" : "Disconnected"}
          />
        </div>
        <div className="flex md:hidden items-center gap-1">
          <NotificationBell />
        </div>
      </div>
    </header>
  );
}
