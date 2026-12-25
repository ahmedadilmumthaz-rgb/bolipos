// ---- Tenant ----
export interface Tenant {
  id: string;
  name: string;
  slug: string;
  plan: string;
  modules: string[];
  createdAt: string;
  updatedAt: string;
}

// ---- Outlet ----
export interface Outlet {
  id: string;
  tenantId: string;
  name: string;
  type: OutletType;
  address?: string;
  phone?: string;
  isActive: boolean;
}

export type OutletType = "cafe" | "restaurant" | "retail" | "spa" | "wholesale";

// ---- User ----
export interface User {
  id: string;
  tenantId: string;
  outletId?: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export type UserRole =
  | "administrator"
  | "owner"
  | "manager"
  | "cashier"
  | "waiter"
  | "kitchen_staff"
  | "inventory_staff"
  | "accountant"
  | "auditor";

// ---- Product ----
export interface Product {
  id: string;
  tenantId: string;
  name: string;
  sku?: string;
  barcode?: string;
  categoryId?: string;
  sellingPrice: number;
  costPrice?: number;
  tax?: number;
  image?: string;
  description?: string;
  trackStock: boolean;
  stock?: number;
  lowStockThreshold?: number;
  type: ProductType;
  createdAt: string;
  updatedAt: string;
}

export type ProductType =
  | "retail"
  | "service"
  | "dish"
  | "combo"
  | "ingredient";

// ---- Category ----
export interface Category {
  id: string;
  tenantId: string;
  name: string;
  parentId?: string;
  sortOrder: number;
}

// ---- Customer ----
export interface Customer {
  id: string;
  tenantId: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  groupId?: string;
  tierId?: string;
  creditLimit: number;
  outstandingBalance: number;
  loyaltyPoints: number;
  notes?: string;
  createdAt: string;
}

// ---- Loyalty ----
export interface LoyaltyTier {
  id: string;
  tenantId: string;
  name: string;
  minPoints: number;
  discount: number;
  multiplier: number;
  isActive: boolean;
}

export interface LoyaltyTransaction {
  id: string;
  customerId: string;
  type: "earn" | "redeem";
  points: number;
  balanceAfter: number;
  saleId?: string;
  description?: string;
  createdAt: string;
}

// ---- Sale ----
export interface Sale {
  id: string;
  tenantId: string;
  outletId: string;
  userId: string;
  customerId?: string;
  tableId?: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  status: SaleStatus;
  paymentMethod: PaymentMethod;
  createdAt: string;
}

export interface SaleItem {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  modifiers?: string;
}

export type SaleStatus = "pending" | "completed" | "refunded" | "voided";
export type PaymentMethod =
  | "cash"
  | "bank_transfer"
  | "debit_card"
  | "credit_card"
  | "wallet"
  | "customer_credit"
  | "split";

// ---- Inventory Movement ----
export interface StockMovement {
  id: string;
  tenantId: string;
  outletId: string;
  productId: string;
  type: StockMovementType;
  quantity: number;
  reference?: string;
  notes?: string;
  createdAt: string;
}

export type StockMovementType =
  | "received"
  | "sold"
  | "adjusted"
  | "transferred"
  | "wastage"
  | "returned";

// ---- Table (Restaurant) ----
export interface RestaurantTable {
  id: string;
  tenantId: string;
  outletId: string;
  name: string;
  seats: number;
  status: TableStatus;
  assignedWaiter?: string;
  qrHash?: string;
  posX: number;
  posY: number;
}

export type TableStatus =
  | "available"
  | "occupied"
  | "reserved"
  | "cleaning"
  | "waiting_payment"
  | "closed";

// ---- Accounting ----
export interface Account {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  type: AccountType;
  parentId?: string;
  children?: Account[];
  isActive: boolean;
}

export type AccountType =
  | "asset"
  | "liability"
  | "equity"
  | "income"
  | "expense";

export interface JournalEntry {
  id: string;
  date: string;
  description: string;
  reference?: string;
  approved: boolean;
  lines: JournalLine[];
  createdAt: string;
}

export interface JournalLine {
  id: string;
  accountId: string;
  description?: string;
  debit: number;
  credit: number;
}

// ---- Settings ----
export interface TenantSettings {
  id: string;
  tenantId: string;
  businessMode: BusinessMode;
  currency: string;
  defaultTaxRate: number;
  timezone: string;
}

export type BusinessMode =
  | "retail"
  | "cafe"
  | "restaurant"
  | "spa"
  | "wholesale"
  | "hybrid";

// ---- Supplier ----
export interface Supplier {
  id: string;
  tenantId: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  taxId?: string;
  gstTin?: string;
  notes?: string;
  isActive: boolean;
  createdAt: string;
}
