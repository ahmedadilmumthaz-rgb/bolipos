export const MODULES = [
  "pos",
  "inventory",
  "customers",
  "payments",
  "reporting",
  "employees",
  "tables",
  "kitchen_display",
  "reservations",
  "qr_ordering",
  "split_billing",
  "accounting",
  "loyalty",
  "purchasing",
  "production",
] as const;

export const BUSINESS_MODES = [
  "retail",
  "cafe",
  "restaurant",
  "spa",
  "wholesale",
  "hybrid",
] as const;

export const ROLES = [
  "administrator",
  "owner",
  "manager",
  "cashier",
  "waiter",
  "kitchen_staff",
  "inventory_staff",
  "accountant",
  "auditor",
] as const;

export const TABLE_STATUSES = [
  "available",
  "occupied",
  "reserved",
  "cleaning",
  "waiting_payment",
  "closed",
] as const;

export const SALE_STATUSES = ["pending", "completed", "refunded", "voided"] as const;

export const PAYMENT_METHODS = [
  "cash",
  "card",
  "bank_transfer",
  "credit",
] as const;

export const STOCK_MOVEMENT_TYPES = [
  "received",
  "sold",
  "adjusted",
  "transferred",
  "wastage",
  "returned",
] as const;
