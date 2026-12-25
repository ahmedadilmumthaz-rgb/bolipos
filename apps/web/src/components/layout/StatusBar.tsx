"use client";

interface StatusBarProps {
  online: boolean;
  pendingSyncCount: number;
  onShowShortcuts: () => void;
}

export default function StatusBar({ online, pendingSyncCount, onShowShortcuts }: StatusBarProps) {
  return (
    <div className="px-5 lg:px-8 py-2 flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80">
      <div className="flex items-center gap-1.5" title={online ? "Connected" : "No internet connection"}>
        <span className={`w-2 h-2 rounded-full ${online ? "bg-success" : "bg-alert"}`} />
        <span>{online ? "Online" : "Offline"}</span>
      </div>
      <button onClick={onShowShortcuts} className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 font-mono" title="Keyboard shortcuts">? </button>
      <div className="flex items-center gap-1.5" title={pendingSyncCount > 0 ? `${pendingSyncCount} sale${pendingSyncCount > 1 ? "s" : ""} pending sync` : "All data synced"}>
        <span className={`w-2 h-2 rounded-full ${pendingSyncCount > 0 ? "bg-pending" : "bg-success"}`} />
        <span>{pendingSyncCount > 0 ? `${pendingSyncCount} pending` : "All synced"}</span>
      </div>
    </div>
  );
}
