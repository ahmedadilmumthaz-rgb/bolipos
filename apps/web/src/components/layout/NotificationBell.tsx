"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check, ChefHat, CreditCard, Package } from "lucide-react";

import {api} from "@/lib/api";
import {Dropdown} from "@/components/ui";

interface AppNotification {
  id: string;
  type: string;
  title: string;
  message?: string | null;
  link?: string | null;
  isRead: boolean;
  createdAt: string;
}

function NotificationIcon({ type }: { type: string }) {
  if (type === "low_stock") return <Package className="w-4 h-4 inline" />;
  if (type === "payment_pending") return <CreditCard className="w-4 h-4 inline" />;
  if (type === "kitchen_delay") return <ChefHat className="w-4 h-4 inline" />;
  return <Bell className="w-4 h-4 inline" />;
}

export default function NotificationBell() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get<AppNotification[]>("/notifications").then(setNotifications).catch(() => {}),
      api.get<{ count: number }>("/notifications/unread-count")
        .then((r) => setUnreadCount(Number(r?.count) || 0))
        .catch(() => {}),
    ]).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  const markRead = async (id: string, wasUnread: boolean) => {
    if (wasUnread) {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    try {
      await api.put(`/notifications/${id}/read`, {});
    } catch {
      // Refresh the true state if the request failed.
      load();
    }
  };

  const markAllRead = async () => {
    if (unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await api.put("/notifications/read-all", {});
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      load();
    } finally {
      setMarkingAll(false);
    }
  };

  const openNotification = async (n: AppNotification, close: () => void) => {
    await markRead(n.id, !n.isRead);
    if (n.link) {
      close();
      router.push(n.link);
    }
  };

  return (
    <Dropdown
      closeOnSelect={false}
      align="right"
      panelClassName="w-80 sm:w-96 max-h-[28rem] overflow-y-auto"
      onOpenChange={(open) => { if (open) load(); }}
      trigger={(open) => (
        <button
          type="button"
          aria-label="Notifications"
          aria-expanded={open}
          className="relative p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 transition"
        >
          <Bell className="w-4 h-4 inline-block" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 bg-alert text-white text-xs min-w-5 h-5 px-1 rounded-full flex items-center justify-center font-bold">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between gap-2 px-4 pb-2 mb-1 border-b border-slate-100 dark:border-slate-700">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Notifications {unreadCount > 0 && <span className="text-xs font-normal text-slate-400">({unreadCount} unread)</span>}
            </p>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                disabled={markingAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-sales hover:underline disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                {markingAll ? "Marking..." : "Mark all read"}
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">
              {loading ? "Loading notifications..." : "No notifications"}
            </p>
          ) : (
            notifications.map((n) => (
              <button
                type="button"
                key={n.id}
                onClick={() => openNotification(n, close)}
                className={`w-full text-left px-4 py-3 flex gap-3 items-start hover:bg-slate-50 dark:hover:bg-slate-700/50 transition ${!n.isRead ? "bg-sales-light/30" : ""}`}
              >
                <span className="text-sm min-h-10 flex items-center">
                  <NotificationIcon type={n.type} />
                </span>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm ${!n.isRead ? "font-semibold" : ""}`}>{n.title}</p>
                  {n.message && <p className="text-xs text-slate-500 line-clamp-2">{n.message}</p>}
                  <p className="text-xs text-slate-400 mt-1">{new Date(n.createdAt).toLocaleString()}</p>
                </div>
                {!n.isRead && <span className="w-2 h-2 rounded-full bg-sales shrink-0 mt-2" />}
              </button>
            ))
          )}
        </div>
      )}
    </Dropdown>
  );
}
