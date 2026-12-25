const DB_NAME = "ewity-pos";
const DB_VERSION = 2;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;

      if (!db.objectStoreNames.contains("products")) {
        db.createObjectStore("products", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("customers")) {
        db.createObjectStore("customers", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("sales_queue")) {
        const store = db.createObjectStore("sales_queue", {
          keyPath: "localId",
          autoIncrement: true,
        });
        store.createIndex("synced", "synced", { unique: false });
      }
      if (!db.objectStoreNames.contains("meta")) {
        db.createObjectStore("meta", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("categories")) {
        db.createObjectStore("categories", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("modifierGroups")) {
        db.createObjectStore("modifierGroups", { keyPath: "id" });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest
): Promise<any> {
  return openDB().then((db) => {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      const store = transaction.objectStore(storeName);
      const request = fn(store);

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  });
}

export const localDB = {
  // Products
  async cacheProducts(products: any[]) {
    const db = await openDB();
    const tx = db.transaction("products", "readwrite");
    const store = tx.objectStore("products");
    for (const p of products) {
      store.put(p);
    }
  },

  async getProducts(): Promise<any[]> {
    return tx("products", "readonly", (store) => store.getAll());
  },

  // Customers
  async cacheCustomers(customers: any[]) {
    const db = await openDB();
    const tx = db.transaction("customers", "readwrite");
    const store = tx.objectStore("customers");
    for (const c of customers) {
      store.put(c);
    }
  },

  async getCustomers(): Promise<any[]> {
    return tx("customers", "readonly", (store) => store.getAll());
  },

  // Modifier Groups
  async cacheModifierGroups(groups: any[]) {
    const db = await openDB();
    const tx = db.transaction("modifierGroups", "readwrite");
    const store = tx.objectStore("modifierGroups");
    for (const g of groups) {
      store.put(g);
    }
  },

  async getModifierGroups(): Promise<any[]> {
    return tx("modifierGroups", "readonly", (store) => store.getAll());
  },

  // Settings
  async cacheSettings(settings: any) {
    const db = await openDB();
    const tx = db.transaction("settings", "readwrite");
    const store = tx.objectStore("settings");
    store.put({ key: "settings", value: settings });
  },

  async getSettings(): Promise<any | null> {
    const result = await tx("settings", "readonly", (store) => store.get("settings"));
    return result?.value ?? null;
  },

  // Categories
  async cacheCategories(categories: any[]) {
    const db = await openDB();
    const tx = db.transaction("categories", "readwrite");
    const store = tx.objectStore("categories");
    for (const c of categories) {
      store.put(c);
    }
  },

  async getCategories(): Promise<any[]> {
    return tx("categories", "readonly", (store) => store.getAll());
  },

  // Sales Queue (offline transactions)
  async enqueueSale(sale: any) {
    const clientSaleId =
      sale.clientSaleId || `local-${crypto.randomUUID()}`;
    return tx("sales_queue", "readwrite", (store) =>
      store.add({
        ...sale,
        clientSaleId,
        synced: 0,
        createdAt: new Date().toISOString(),
      })
    );
  },

  // Reserve stock locally when a sale is queued offline
  async reserveStock(productId: string, quantity: number) {
    const db = await openDB();
    return new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("products", "readwrite");
      const store = transaction.objectStore("products");
      const req = store.get(productId);
      req.onsuccess = () => {
        const product = req.result;
        if (product && typeof product.stock === "number") {
          product.stock = Math.max(0, product.stock - quantity);
          store.put(product);
        }
        resolve();
      };
      req.onerror = () => reject(req.error);
    });
  },

  async getPendingSales(): Promise<any[]> {
    const db = await openDB();
    const items: any[] = [];
    return new Promise((resolve) => {
      const tx = db.transaction("sales_queue", "readonly");
      const index = tx.objectStore("sales_queue").index("synced");
      const req = index.openCursor(IDBKeyRange.only(0));

      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          items.push(cursor.value);
          cursor.continue();
        } else {
          resolve(items);
        }
      };
    });
  },

  async getPendingCount(): Promise<number> {
    const pending = await this.getPendingSales();
    return pending.length;
  },

  async markSynced(localId: number) {
    return tx("sales_queue", "readwrite", (store) => {
      const req = store.get(localId);
      req.onsuccess = () => {
        const data = req.result;
        if (data) {
          data.synced = 1;
          store.put(data);
        }
      };
      return req;
    });
  },

  async removeSale(localId: number) {
    return tx("sales_queue", "readwrite", (store) => store.delete(localId));
  },

  // Meta
  async setMeta(key: string, value: string) {
    return tx("meta", "readwrite", (store) => store.put({ key, value }));
  },

  async getMeta(key: string): Promise<string | null> {
    const result = await tx("meta", "readonly", (store) => store.get(key));
    return result?.value ?? null;
  },
};
