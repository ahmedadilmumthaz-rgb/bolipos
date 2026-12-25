"use client";

import { useEffect, useState } from "react";
import {Key} from "lucide-react";


export default function ImpersonationBanner() {
  const [info, setInfo] = useState<{ name: string; slug: string } | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return;
    try {
      const payload = JSON.parse(atob(token.split(".")[1]));
      if (payload.imp) {
        const tenantStr = localStorage.getItem("tenant");
        const tenant = tenantStr ? JSON.parse(tenantStr) : null;
        setInfo({ name: tenant?.name || "this store", slug: tenant?.slug || "" });
      }
    } catch {}
  }, []);

  if (!info) return null;

  const exitImpersonation = () => {
    const originalToken = localStorage.getItem("original_token");
    if (originalToken) {
      localStorage.setItem("token", originalToken);
      localStorage.removeItem("original_token");
      // Clear the impersonated user/tenant — fetchProfile will reload
      localStorage.removeItem("user");
      localStorage.removeItem("tenant");
    } else {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      localStorage.removeItem("tenant");
    }
    window.location.href = "/admin/tenants";
  };

  return (
    <div className="bg-amber-500 text-white px-4 py-2.5 flex items-center justify-between text-sm">
      <div className="flex items-center gap-2">
        <span><Key className="w-4 h-4 inline-block" /></span>
        <span><strong>Impersonating:</strong> {info.name}</span>
        <span className="text-amber-200 text-xs">({info.slug})</span>
      </div>
      <button onClick={exitImpersonation}
        className="bg-white text-amber-700 px-4 py-1.5 rounded-lg font-semibold text-xs hover:bg-amber-50 transition">
        Exit
      </button>
    </div>
  );
}
