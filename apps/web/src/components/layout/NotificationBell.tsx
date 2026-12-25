"use client";

import { useEffect, useState } from "react";
import { Bell, ChefHat, CreditCard, Package } from "lucide-react";

import {api} from "@/lib/api";
import {Dropdown} from "@/components/ui";

export default function NotificationBell() {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    api.get<any[]>("/notifications").then(setNotifications).catch(() => {});
    api.get<{ count: number }>("/notifications/unread-count")
      .then((r) => setUnreadCount(r.count)).catch(() => {});
  }, []);

  const markRead = async (id: string) => {
    await api.put(`/notifications/${id}/read`, {});
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
  };

  return (
    <Dropdown
      closeOnSelect={false}
      align="right"
      panelClassName="w-80 max-h-96 overflow-y-auto"
      trigger={(open) => (
        <button className="relative p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 transition">
          <span className="text-lg"><Bell className="w-4 h-4 inline-block" /></span>
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 bg-alert text-white text-xs w-5 h-5 rounded-full flex items-center justify-center font-bold">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </button>
      )}
    >
      {notifications.length === 0 ? (
        <p className="text-sm text-slate-400 text-center py-6">No notifications</p>
      ) : (
        notifications.map((n) => (
          <button
            key={n.id}
            onClick={() => { if (!n.isRead) markRead(n.id); }}
            className={`w-full text-left px-4 py-3 flex gap-3 items-start hover:bg-slate-50 dark:hover:bg-slate-700/50 transition ${!n.isRead ? "bg-sales-light/30" : ""}`}
          >
            <span className="text-sm min-h-10 flex items-center">
              {n.type === "low_stock" ? <Package className="w-4 h-4 inline" /> : n.type === "payment_pending" ? <CreditCard className="w-4 h-4 inline" /> : n.type === "kitchen_delay" ? <ChefHat className="w-4 h-4 inline" /> : <Bell className="w-4 h-4 inline" />}
            </span>
            <div className="flex-1 min-w-0">
              <p className={`text-sm ${!n.isRead ? "font-semibold" : ""}`}>{n.title}</p>
              {n.message && <p className="text-xs text-slate-500 truncate">{n.message}</p>}
              <p className="text-xs text-slate-400 mt-1">{new Date(n.createdAt).toLocaleDateString()}</p>
            </div>
            {!n.isRead && <span className="w-2 h-2 rounded-full bg-sales shrink-0 mt-2" />}
          </button>
        ))
      )}
    </Dropdown>
  );
}
