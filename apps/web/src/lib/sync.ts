import {localDB} from "./db";
import {api, cachedGet, primeCache} from "./api";

function hasValidToken(): boolean {
  if (typeof window === "undefined") return false;
  const token = localStorage.getItem("token");
  if (!token) return false;
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    if (payload.exp && payload.exp < Date.now() / 1000) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      localStorage.removeItem("tenant");
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export class SyncEngine {
  private running = false;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private lastCatalogSync = 0;

  start() {
    if (this.running) return;
    if (!hasValidToken()) return;
    this.running = true;

    window.addEventListener("online", () => this.sync());
    window.addEventListener("focus", () => this.sync());

    this.intervalId = setInterval(() => this.sync(), 30000);

    setTimeout(() => this.sync(), 3000);
  }

  stop() {
    this.running = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  async sync() {
    if (!navigator.onLine) return;
    if (!hasValidToken()) return;

    try {
      await this.pushPendingSales();
      await this.pullLatestData();
    } catch (err) {
      console.warn("Sync failed, will retry:", err);
    }
  }

  private async pushPendingSales() {
    const pending = await localDB.getPendingSales();
    if (pending.length === 0) return;

    for (const sale of pending) {
      try {
        // Strip IndexedDB-local fields before sending to the API (the DTO
        // rejects unknown fields via forbidNonWhitelisted).
        const { localId, synced, ...saleBody } = sale;
        await api.post("/sales", saleBody);
        await localDB.removeSale(localId);
      } catch {
        break;
      }
    }
  }

  private async pullLatestData() {
    // Keep pending-sale sync frequent, but refresh the full offline catalog
    // less often so thousands of products don't re-download and re-write
    // IndexedDB every 30 seconds while the POS is in use.
    const now = Date.now();
    if (now - this.lastCatalogSync < 2 * 60 * 1000) return;

    const [products, categories, modifierGroups, customers, settings] = await Promise.all([
      api.get<any[]>("/products/pos").catch(() => [] as any[]),
      api.get<any[]>("/categories").catch(() => [] as any[]),
      api.get<any[]>("/modifiers/groups").catch(() => [] as any[]),
      api.get<any[]>("/customers").catch(() => [] as any[]),
      cachedGet<any>("/settings").then((s) => {
        // Feed the bootstrap cache so layout/POS reads reuse this fresh value.
        primeCache("/settings", s);
        return s;
      }).catch(() => null),
    ]);

    if (products.length > 0) {
      await localDB.cacheProducts(products);
      await localDB.setMeta("lastProductSync", new Date().toISOString());
    }

    if (customers.length > 0) {
      await localDB.cacheCustomers(customers);
      await localDB.setMeta("lastCustomerSync", new Date().toISOString());
    }

    if (categories.length > 0) {
      await localDB.cacheCategories(categories);
    }

    if (modifierGroups.length > 0) {
      await localDB.cacheModifierGroups(modifierGroups);
    }

    if (settings) {
      await localDB.cacheSettings(settings);
    }
    this.lastCatalogSync = Date.now();
  }
}

export const syncEngine = new SyncEngine();
