export const PERMISSIONS = {
  // POS / sales
  CAN_REFUND: "can_refund",
  CAN_VOID: "can_void",
  CAN_DISCOUNT: "can_discount",
  CAN_EDIT_PRICE: "can_edit_price",
  CAN_VERIFY_PAYMENTS: "can_verify_payments",
  // Reporting & accounting
  CAN_VIEW_REPORTS: "can_view_reports",
  CAN_VIEW_ACCOUNTING: "can_view_accounting",
  // Module management
  CAN_MANAGE_INVENTORY: "can_manage_inventory",
  CAN_MANAGE_PURCHASING: "can_manage_purchasing",
  CAN_MANAGE_FINANCE: "can_manage_finance",
  CAN_MANAGE_ASSETS: "can_manage_assets",
  CAN_MANAGE_REGISTER: "can_manage_register",
  CAN_MANAGE_DELIVERY: "can_manage_delivery",
  CAN_MANAGE_CUSTOMERS: "can_manage_customers",
  CAN_MANAGE_RESERVATIONS: "can_manage_reservations",
  CAN_MANAGE_KITCHEN: "can_manage_kitchen",
  CAN_MANAGE_EMPLOYEES: "can_manage_employees",
  CAN_MANAGE_PRODUCTION: "can_manage_production",
  // System
  CAN_ADJUST_INVENTORY: "can_adjust_inventory",
  CAN_MANAGE_USERS: "can_manage_users",
  CAN_MANAGE_SETTINGS: "can_manage_settings",
  CAN_MANAGE_GLOBAL_CATALOG: "can_manage_global_catalog",
  CAN_MANAGE_PLATFORM: "can_manage_platform",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** Roles that can be assigned to users inside a tenant (never platform_admin). */
export const TENANT_ROLES = [
  "administrator", "owner", "manager", "supervisor", "cashier", "waiter",
  "kitchen_staff", "inventory_staff", "accountant", "auditor",
] as const;

export function isTenantRole(role?: string | null): boolean {
  return !!role && (TENANT_ROLES as readonly string[]).includes(role);
}

const ALL = Object.values(PERMISSIONS);

// Default permissions per role — can be overridden per user
export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  platform_admin: ALL,
  administrator: ALL.filter((p) => p !== PERMISSIONS.CAN_MANAGE_GLOBAL_CATALOG && p !== PERMISSIONS.CAN_MANAGE_PLATFORM),
  owner: ALL.filter((p) => p !== PERMISSIONS.CAN_MANAGE_GLOBAL_CATALOG && p !== PERMISSIONS.CAN_MANAGE_PLATFORM),
  manager: [
    PERMISSIONS.CAN_REFUND,
    PERMISSIONS.CAN_VOID,
    PERMISSIONS.CAN_DISCOUNT,
    PERMISSIONS.CAN_EDIT_PRICE,
    PERMISSIONS.CAN_VIEW_REPORTS,
    PERMISSIONS.CAN_VIEW_ACCOUNTING,
    PERMISSIONS.CAN_ADJUST_INVENTORY,
    PERMISSIONS.CAN_VERIFY_PAYMENTS,
    PERMISSIONS.CAN_MANAGE_INVENTORY,
    PERMISSIONS.CAN_MANAGE_PURCHASING,
    PERMISSIONS.CAN_MANAGE_FINANCE,
    PERMISSIONS.CAN_MANAGE_ASSETS,
    PERMISSIONS.CAN_MANAGE_REGISTER,
    PERMISSIONS.CAN_MANAGE_DELIVERY,
    PERMISSIONS.CAN_MANAGE_CUSTOMERS,
    PERMISSIONS.CAN_MANAGE_RESERVATIONS,
    PERMISSIONS.CAN_MANAGE_KITCHEN,
    PERMISSIONS.CAN_MANAGE_EMPLOYEES,
    PERMISSIONS.CAN_MANAGE_PRODUCTION,
  ],
  supervisor: [
    PERMISSIONS.CAN_REFUND,
    PERMISSIONS.CAN_VOID,
    PERMISSIONS.CAN_DISCOUNT,
    PERMISSIONS.CAN_VIEW_REPORTS,
    PERMISSIONS.CAN_MANAGE_REGISTER,
  ],
  cashier: [
    PERMISSIONS.CAN_DISCOUNT,
  ],
  accountant: [
    PERMISSIONS.CAN_VIEW_REPORTS,
    PERMISSIONS.CAN_VIEW_ACCOUNTING,
    PERMISSIONS.CAN_MANAGE_FINANCE,
  ],
  inventory_staff: [
    PERMISSIONS.CAN_ADJUST_INVENTORY,
    PERMISSIONS.CAN_MANAGE_INVENTORY,
  ],
  waiter: [],
  kitchen_staff: [
    PERMISSIONS.CAN_MANAGE_KITCHEN,
  ],
  auditor: [
    PERMISSIONS.CAN_VIEW_REPORTS,
    PERMISSIONS.CAN_VIEW_ACCOUNTING,
  ],
};
