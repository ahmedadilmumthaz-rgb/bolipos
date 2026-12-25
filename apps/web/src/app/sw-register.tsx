"use client";

import {useEffect} from "react";
import {syncEngine} from "@/lib/sync";
import {useOnlineStatus} from "@/hooks/useOnlineStatus";

export function ServiceWorkerRegister() {
  const online = useOnlineStatus();

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => console.log("SW registered"))
        .catch((err) => console.warn("SW registration failed:", err));
    }

    syncEngine.start();
  }, []);

  return (
    <div
      className={`fixed bottom-5 right-5 z-50 px-4 py-2 rounded-xl text-white text-sm font-medium transition-all duration-300 ${
        online ? "opacity-0 pointer-events-none" : "opacity-100 bg-orange-600"
      }`}
    >
      You are offline — changes will sync when connected
    </div>
  );
}
