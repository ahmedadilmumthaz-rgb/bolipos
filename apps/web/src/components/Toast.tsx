"use client";

import { createContext, useContext, useState, useCallback, type ReactNode } from "react";
import {cn} from "@/lib/utils";

interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info" | "warning";
}

interface ToastContextValue {
  toast: (message: string, type?: Toast["type"]) => void;
}

const ToastContext = createContext<ToastContextValue>({ toast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

let nextId = 0;

export function ToastProvider({children}: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = useCallback((message: string, type: Toast["type"] = "info") => {
    const id = nextId++;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  return (
    <ToastContext.Provider value={{toast}}>
      {children}
      <div className="fixed bottom-4 right-4 z-[100] space-y-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              "px-5 py-3 rounded-2xl text-white text-sm font-medium shadow-lg transition-all animate-slide-up",
              t.type === "success" && "bg-green-600",
              t.type === "error" && "bg-red-600",
              t.type === "warning" && "bg-amber-600",
              (t.type === "info" || !["success", "error", "warning"].includes(t.type)) && "bg-slate-800"
            )}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
