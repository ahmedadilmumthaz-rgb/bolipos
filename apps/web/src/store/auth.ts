import {create} from "zustand";
import {api, cachedGet, invalidateCache} from "@/lib/api";

interface AuthUser {
  id: string;
  tenantId: string;
  outletId?: string;
  name: string;
  email: string;
  role: string;
  permissions?: string;
  emailVerified?: boolean;
}

interface AuthTenant {
  slug: string;
  name: string;
  modules?: string[];
  plan?: string;
  storeId?: string;
  assignedPlan?: { name: string; maxOutlets: number; maxUsers: number };
}

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  tenant: AuthTenant | null;
  tenants: MyTenant[];
  loading: boolean;
  login: (email: string, password: string, storeId?: string, outletCode?: string) => Promise<void>;
  register: (data: { tenantName: string; email: string; password: string; name: string; businessType?: string }) => Promise<void>;
  fetchProfile: () => Promise<void>;
  fetchTenants: () => Promise<void>;
  switchTenant: (tenantId: string) => Promise<void>;
  logout: () => void;
  loadToken: () => void;
}

export interface MyTenant {
  id: string;
  name: string;
  slug: string;
  storeId?: string;
  modules?: string[];
  role: string;
  isPrimary: boolean;
}

export const useAuth = create<AuthState>((set, get) => ({
  token: null,
  user: null,
  tenant: null,
  tenants: [],
  loading: false,

  loadToken: () => {
    const token = localStorage.getItem("token");
    const userStr = localStorage.getItem("user");
    const tenantStr = localStorage.getItem("tenant");
    if (token && userStr) {
      set({
        token,
        user: JSON.parse(userStr),
        tenant: tenantStr ? JSON.parse(tenantStr) : null,
      });
      get().fetchTenants();
    }
  },

  fetchProfile: async () => {
    try {
      const res = await cachedGet<{ user: AuthUser; tenant: AuthTenant }>("/auth/me");
      localStorage.setItem("user", JSON.stringify(res.user));
      localStorage.setItem("tenant", JSON.stringify(res.tenant));
      set({ user: res.user, tenant: res.tenant });
    } catch { /* ignore */ }
  },

  fetchTenants: async () => {
    try {
      const list = await cachedGet<MyTenant[]>("/auth/my-tenants");
      set({ tenants: list });
    } catch { /* ignore */ }
  },

  switchTenant: async (tenantId: string) => {
    set({ loading: true });
    try {
      const res = await api.post<{
        accessToken: string;
        user: AuthUser;
        tenant: AuthTenant;
        outlets: { id: string; name: string }[];
      }>("/auth/switch-tenant", { tenantId });
      const outletId = res.outlets?.[0]?.id;
      localStorage.setItem("token", res.accessToken);
      localStorage.setItem("user", JSON.stringify(res.user));
      localStorage.setItem("tenant", JSON.stringify(res.tenant));
      if (outletId) localStorage.setItem("currentOutletId", outletId);
      else localStorage.removeItem("currentOutletId");
      set({ token: res.accessToken, user: res.user, tenant: res.tenant, loading: false });
      invalidateCache();
      get().fetchTenants();
    } catch (err) {
      set({ loading: false });
      throw err instanceof Error ? err : new Error("Store switch failed");
    }
  },

  login: async (email, password, storeId?, outletCode?) => {
    set({ loading: true });
    try {
      const res = await api.post<{
        accessToken: string;
        user: AuthUser;
        tenant: AuthTenant;
        outletId?: string;
      }>("/auth/login", { email, password, ...(storeId ? {storeId} : {}), ...(outletCode ? {outletCode} : {}) });
      const outletId = res.outletId || res.user.outletId;
      if (outletId) localStorage.setItem("currentOutletId", outletId);
      else localStorage.removeItem("currentOutletId");
      localStorage.setItem("token", res.accessToken);
      localStorage.setItem("user", JSON.stringify(res.user));
      localStorage.setItem("tenant", JSON.stringify(res.tenant));
      set({ token: res.accessToken, user: res.user, tenant: res.tenant, loading: false });
      invalidateCache();
      get().fetchTenants();
    } catch (err) {
      set({ loading: false });
      throw err instanceof Error ? err : new Error("Login failed");
    }
  },

  register: async (data) => {
    set({ loading: true });
    try {
      const res = await api.post<{
        accessToken: string;
        user: AuthUser;
        tenant: AuthTenant;
      }>("/auth/register", data);
      localStorage.setItem("token", res.accessToken);
      localStorage.setItem("user", JSON.stringify(res.user));
      localStorage.setItem("tenant", JSON.stringify(res.tenant));
      set({ token: res.accessToken, user: res.user, tenant: res.tenant, loading: false });
      get().fetchTenants();
    } catch {
      set({ loading: false });
      throw new Error("Registration failed");
    }
  },

  logout: () => {
    invalidateCache();
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    localStorage.removeItem("tenant");
    localStorage.removeItem("currentOutletId");
    set({ token: null, user: null, tenant: null, tenants: [] });
  },
}));
