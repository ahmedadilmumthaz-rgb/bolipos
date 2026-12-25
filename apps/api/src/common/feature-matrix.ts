// Feature-access matrix: which modules each plan tier unlocks, plus the
// request-path -> module mapping used for plan enforcement.

export const PLAN_MODULES: Record<string, string[]> = {
  Trial: ["POS", "Inventory"],
  Starter: ["POS", "Inventory"],
  Business: ["POS", "Inventory", "Purchasing", "Accounting", "AssetManagement", "Delivery", "Loyalty"],
  Enterprise: ["POS", "Inventory", "Purchasing", "SupplierPortal", "Accounting", "AssetManagement", "Delivery", "Kitchen", "Reservations", "Loyalty"],
};

export const MODULE_PATH_PREFIXES: Record<string, string[]> = {
  Purchasing: ["/purchase-orders", "/purchase-requests", "/suppliers", "/supplier-returns", "/goods-receipts", "/credit-notes", "/replenishment", "/purchasing"],
  SupplierPortal: ["/rfqs"],
  Accounting: ["/accounting", "/accounts-receivable", "/reconciliation", "/expenses", "/invoices", "/quotes"],
  AssetManagement: ["/fixed-assets", "/asset-categories"],
  Delivery: ["/delivery"],
  Kitchen: ["/kitchen", "/ingredients", "/recipes", "/production"],
  Reservations: ["/reservations", "/waitlist"],
  Loyalty: ["/loyalty"],
};

export function moduleForPath(pathname: string): string | null {
  for (const [module, prefixes] of Object.entries(MODULE_PATH_PREFIXES)) {
    for (const p of prefixes) {
      if (pathname === p || pathname.startsWith(p + "/")) return module;
    }
  }
  return null;
}

export function planModules(planName?: string | null): string[] {
  return (planName && PLAN_MODULES[planName]) || PLAN_MODULES.Starter;
}

export const FEATURE_MATRIX = [
  { feature: "Point of Sale", starter: true, business: true, enterprise: true },
  { feature: "Inventory", starter: true, business: true, enterprise: true },
  { feature: "Loyalty", starter: false, business: true, enterprise: true },
  { feature: "Purchasing & Replenishment", starter: false, business: true, enterprise: true },
  { feature: "Accounts Receivable & Finance", starter: false, business: true, enterprise: true },
  { feature: "Fixed Assets", starter: false, business: true, enterprise: true },
  { feature: "Delivery", starter: false, business: true, enterprise: true },
  { feature: "RFQ & Supplier Portal", starter: false, business: false, enterprise: true },
  { feature: "Kitchen", starter: false, business: false, enterprise: true },
  { feature: "Reservations & Waitlist", starter: false, business: false, enterprise: true },
];
