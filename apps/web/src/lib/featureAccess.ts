export const ALL_MODES = ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"];

export const MODE_LABELS: Record<string, string> = {
  retail: "Retail Shop",
  cafe: "Cafe",
  restaurant: "Restaurant",
  spa: "Spa & Wellness",
  wholesale: "Wholesale",
  hybrid: "Hybrid",
};

export interface RouteRule {
  label: string;
  modes?: string[];
  module?: string;
  permission?: string;
}

/**
 * Single source of truth for which business modes / modules can access a page.
 * Sidebar, Command Palette, FAB, dashboard shortcuts and direct-route guards
 * all use these rules so retail mode never exposes restaurant features.
 */
export const ROUTE_ACCESS: Record<string, RouteRule> = {
  "/": { label: "Dashboard", modes: ALL_MODES },
  "/pos": { label: "POS", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "POS" },
  "/pos/retail": { label: "POS (Retail)", modes: ["retail", "spa", "wholesale", "hybrid"], module: "POS" },
  "/pos/cafe": { label: "POS (Cafe)", modes: ["cafe"], module: "POS" },
  "/pos/restaurant": { label: "POS (Restaurant)", modes: ["restaurant", "hybrid"], module: "POS" },

  "/tables": { label: "Table Layout", modes: ["cafe", "restaurant", "hybrid"], module: "Kitchen" },
  "/operations": { label: "Operations", modes: ["cafe", "restaurant", "hybrid"], module: "Kitchen" },
  "/kitchen": { label: "Kitchen", modes: ["cafe", "restaurant", "hybrid"], module: "Kitchen" },
  "/reservations": { label: "Reservations", modes: ["restaurant", "spa", "hybrid"], module: "Reservations" },
  "/qr-orders": { label: "QR Orders", modes: ["restaurant", "hybrid"], module: "Kitchen" },
  "/waiters": { label: "Waiters", modes: ["restaurant", "hybrid"], module: "Kitchen" },
  "/delivery": { label: "Delivery", modes: ALL_MODES, module: "Delivery" },
  "/analytics": { label: "Analytics", modes: ["cafe", "restaurant", "hybrid"], permission: "can_view_reports" },
  "/register-sessions": { label: "Register", modes: ALL_MODES, module: "POS" },

  "/products": { label: "Products", modes: ALL_MODES },
  "/categories": { label: "Categories", modes: ALL_MODES, module: "Inventory" },
  "/global-catalog": { label: "Global Catalog", modes: ALL_MODES, module: "Inventory" },
  "/inventory": { label: "Inventory", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Inventory" },
  "/inventory/outlet-requests": { label: "Outlet Requests", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Inventory" },
  "/inventory/integrity": { label: "Inventory Integrity", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Inventory" },
  "/stock-alerts": { label: "Stock Alerts", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Inventory" },
  "/ingredients": { label: "Ingredients", modes: ["cafe", "restaurant", "hybrid"], module: "Inventory" },
  "/production": { label: "Production", modes: ["cafe", "restaurant", "hybrid"], module: "Inventory" },
  "/purchasing": { label: "Purchasing", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing" },
  "/purchasing/replenishment": { label: "Replenishment", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing" },
  "/purchasing/analytics": { label: "Supplier Analytics", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing", permission: "can_view_reports" },
  "/purchase-requests": { label: "Purchase Requests", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing" },
  "/suppliers": { label: "Suppliers", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing" },
  "/rfqs": { label: "RFQs & Quotes", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing" },
  "/credit-notes": { label: "Credit Notes", modes: ["retail", "cafe", "restaurant", "spa", "wholesale", "hybrid"], module: "Purchasing" },

  "/customers": { label: "Customers", modes: ALL_MODES, module: "Customers" },
  "/crm": { label: "CRM", modes: ALL_MODES, module: "Customers" },
  "/loyalty": { label: "Loyalty", modes: ALL_MODES, module: "Loyalty" },

  "/sales": { label: "Sales History", modes: ALL_MODES },
  "/payments": { label: "Payments", modes: ALL_MODES },
  "/invoices": { label: "Invoices", modes: ALL_MODES },
  "/quotes": { label: "Quotes", modes: ALL_MODES },
  "/expenses": { label: "Expenses", modes: ALL_MODES },
  "/accounting": { label: "Accounting", modes: ALL_MODES, module: "Accounting", permission: "can_view_accounting" },
  "/accounts-receivable": { label: "Accounts Receivable", modes: ALL_MODES, module: "Accounting", permission: "can_view_accounting" },
  "/reconciliation": { label: "Reconciliation", modes: ALL_MODES, module: "Accounting", permission: "can_view_accounting" },
  "/fixed-assets": { label: "Fixed Assets", modes: ALL_MODES, module: "AssetManagement", permission: "can_view_accounting" },
  "/fixed-assets/categories": { label: "Asset Categories", modes: ALL_MODES, module: "AssetManagement", permission: "can_view_accounting" },
  "/fixed-assets/report": { label: "Asset Register Report", modes: ALL_MODES, module: "AssetManagement", permission: "can_view_accounting" },
  "/reports": { label: "Reports", modes: ALL_MODES, permission: "can_view_reports" },

  "/users": { label: "Users", modes: ALL_MODES, permission: "can_manage_users" },
  "/profile": { label: "Profile", modes: ALL_MODES },
  "/audit-logs": { label: "Audit Logs", modes: ALL_MODES },
  "/guide": { label: "User Guide", modes: ALL_MODES },
  "/settings": { label: "Settings", modes: ALL_MODES, permission: "can_manage_settings" },
  "/settings/email-templates": { label: "Email Templates", modes: ALL_MODES, permission: "can_manage_settings" },
  "/system/security-audit": { label: "Security Audit", modes: ALL_MODES, permission: "can_manage_settings" },
  "/system/permissions-audit": { label: "Permissions Audit", modes: ALL_MODES, permission: "can_manage_settings" },
  "/system/backups": { label: "Backups", modes: ALL_MODES, permission: "can_manage_settings" },
  "/billing": { label: "Billing & Plan", modes: ALL_MODES, permission: "can_manage_settings" },
};

export function isRouteAllowed(
  route: string,
  ctx: { businessMode?: string | null; enabledModules?: string[] | null; userPerms?: string[] | null },
): boolean {
  const rule = ROUTE_ACCESS[route];
  if (!rule) return true;
  if (rule.modes && (!ctx.businessMode || !rule.modes.includes(ctx.businessMode))) return false;
  if (ctx.enabledModules && rule.module && !ctx.enabledModules.includes(rule.module)) return false;
  if (ctx.userPerms && rule.permission && !ctx.userPerms.includes(rule.permission)) return false;
  return true;
}
