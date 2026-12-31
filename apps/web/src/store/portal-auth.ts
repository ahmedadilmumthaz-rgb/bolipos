"use client";

import { create } from "zustand";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export interface PortalSupplier {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  boatName?: string | null;
  island?: string | null;
  rating?: number | null;
}

interface PortalAuthState {
  token: string | null;
  supplier: PortalSupplier | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  loadToken: () => void;
}

export const usePortalAuth = create<PortalAuthState>((set) => ({
  token: null,
  supplier: null,
  loading: false,

  loadToken: () => {
    if (typeof window === "undefined") return;
    const token = localStorage.getItem("portalToken");
    const supplierStr = localStorage.getItem("portalSupplier");
    set({
      token,
      supplier: supplierStr ? JSON.parse(supplierStr) : null,
    });
  },

  login: async (email, password) => {
    set({ loading: true });
    try {
      const res = await fetch(`${API_BASE}/portal/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message || "Invalid email or password");
      }
      const data = await res.json();
      localStorage.setItem("portalToken", data.accessToken);
      localStorage.setItem("portalSupplier", JSON.stringify(data.supplier));
      set({ token: data.accessToken, supplier: data.supplier });
    } finally {
      set({ loading: false });
    }
  },

  logout: () => {
    localStorage.removeItem("portalToken");
    localStorage.removeItem("portalSupplier");
    set({ token: null, supplier: null });
  },
}));

export async function portalFetch<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("portalToken") : null;
  const res = await fetch(`${API_BASE}${endpoint}`, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options?.headers,
    },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const msg = body?.message || body?.error || res.statusText || `HTTP ${res.status}`;
    throw new Error(Array.isArray(msg) ? msg[0] : msg);
  }
  return res.json();
}

export const portalApi = {
  get: <T>(endpoint: string) => portalFetch<T>(endpoint),
  post: <T>(endpoint: string, data: unknown) =>
    portalFetch<T>(endpoint, { method: "POST", body: JSON.stringify(data) }),
  put: <T>(endpoint: string, data: unknown) =>
    portalFetch<T>(endpoint, { method: "PUT", body: JSON.stringify(data) }),
};

export async function portalUpload<T = any>(endpoint: string, file: File, fieldName = "file"): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("portalToken") : null;
  const fd = new FormData();
  fd.append(fieldName, file);
  const res = await fetch(`${API_BASE}${endpoint}`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: fd,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message || "Upload failed");
  return data as T;
}

export async function portalBlobUrl(endpoint: string): Promise<string> {
  const token = typeof window !== "undefined" ? localStorage.getItem("portalToken") : null;
  const res = await fetch(`${API_BASE}${endpoint}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Unable to download file");
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}