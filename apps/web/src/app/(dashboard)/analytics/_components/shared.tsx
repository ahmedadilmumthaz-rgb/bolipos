export interface SummaryRow {
  revenue: number; credit: number; refunds: number; discounts: number; orders: number;
  covers: number; avgOrder: number; revenuePerTable: number; revenuePerEmployee: number;
}

export interface DashboardResponse {
  date: string;
  summary: SummaryRow;
  ops: {
    openTables: number; occupiedTables: number; cleaningTables: number; reservedTables: number;
    waitlist: number; kitchenQueue: number; kitchenPreparing: number; kitchenReady: number;
    avgWaitMin: number; avgTurnoverMin: number; seatsUtilization: number; tableUtilization: number;
    totalSeats: number; occupiedSeats: number;
  };
  reservations: { total: number; confirmed: number; seated: number; completed: number; cancelled: number; guests: number };
  hourlyRevenue: { hour: number; label: string; value: number }[];
  hourlyOrders: { hour: number; label: string; value: number }[];
  salesByMethod: { method: string; revenue: number; count: number }[];
  topDishes: { name: string; qty: number; revenue: number }[];
  occupancyByFloor: { id: string; name: string; open: number; occupied: number; cleaning: number; capacity: number; utilization: number }[];
  upcomingReservations: { id: string; customerName: string; guestCount: number; time: string }[];
  recentSales: { id: string; total: number; paymentMethod: string; tableId: string | null; note: string | null; userId: string; createdAt: string; cashier: string }[];
}

export interface WaiterStat {
  id: string; name: string; active: boolean; orders: number; tablesServed: number; revenue: number;
  avgBill: number; avgTurnoverMin: number; avgServiceMin: number; refunds: number; voids: number; discounts: number; tips: number;
}
export interface CashierStat {
  id: string; name: string; sales: number; revenue: number; cashSales: number; cardSales: number;
  creditSales: number; refunds: number; voids: number; shifts: number; openShifts: number; variance: number; avgShiftMin: number; avgCheckoutMin: number;
}
export interface KitchenStaffStat {
  name: string; orders: number; served: number; avgPrepMin: number; delayed: number; delayRate: number;
  avgTicketSize: number; busiestHour: string; slowestDish: string; fastestDish: string;
}
export interface CleanerStat {
  name: string; tasksCompleted: number; openTasks: number; overdue: number; avgCleaningMin: number; tablesCleaned: number;
}
export interface EmployeesResponse {
  waiters: WaiterStat[]; cashiers: CashierStat[]; kitchen: KitchenStaffStat[]; cleaners: CleanerStat[];
}

export interface KitchenResponse {
  summary: {
    total: number; served: number; active: number; queue: number; preparing: number; ready: number; cancelled: number;
    avgPrepMin: number; delayed: number; delayRate: number; completionRate: number; utilization: number;
  };
  statusCounts: Record<string, number>;
  ordersPerHour: { hour: number; label: string; value: number }[];
  rushHours: { hour: number; label: string; avg: number; predicted: boolean }[];
  avgPrepSeries: { date: string; avgPrepMin: number; orders: number; delayed: number }[];
  topDishes: { name: string; qty: number; avgPrepMin: number }[];
  slowestDishes: { name: string; qty: number; avgPrepMin: number }[];
  prepRiskDishes: { name: string; qty: number; avgPrepMin: number; delayed: number; delayRate: number }[];
  bottlenecks: { id: string; name: string; total: number; served: number; delayed: number; delayRate: number; load: number }[];
  stations: { id: string; name: string; total: number; served: number; avgPrepMin: number; delayed: number; delayRate: number; utilization: number; load: number; bottleneck: boolean }[];
}

export interface RestaurantResponse {
  summary: {
    revenue: number; credit: number; tax: number; discount: number; orders: number; avgOrder: number;
    tablesUsed: number; dineIn: number; qr: number; counter: number; delivery: number; reservations: number; online: number;
  };
  revenueByDay: { date: string; revenue: number; orders: number }[];
  revenueByHour: { hour: number; label: string; revenue: number; orders: number }[];
  ordersBySource: { source: string; label: string; orders: number; revenue: number }[];
  topDishes: { name: string; qty: number; revenue: number }[];
  reservations: { total: number; confirmed: number; seated: number; completed: number; cancelled: number; no_show: number; online: number; guests: number };
  kitchen: { total: number; completed: number };
  avgPartySize: number; reservationConversion: number; waitlistConversion: number;
  waitlist: { total: number; waiting: number; seated: number };
}

export interface ExecutiveResponse {
  range: { startDate: string; endDate: string };
  revenue: { current: number; previous: number; deltaPct: number | null };
  grossProfit: { current: number; previous: number; deltaPct: number | null };
  expenses: { current: number; previous: number; deltaPct: number | null; byCategory: Record<string, number> };
  netProfit: { current: number; previous: number; deltaPct: number | null };
  refunds: { current: number; previous: number };
  tax: number; discount: number;
  outstandingCredit: number; inventoryValue: number;
  topProducts: { name: string; qty: number; revenue: number }[];
  slowProducts: { name: string; qty: number; stock: number }[];
  bestWaiters: { id: string; name: string; revenue: number; orders: number }[];
  kitchen: { served: number; total: number; avgPrepMin: number; delayRate: number; completionRate: number };
  customers: { total: number; new: number; returning: number; repeatRate: number };
}

export interface SalesResponse {
  summary: {
    revenue: number; credit: number; tax: number; discount: number; orders: number; avgOrder: number;
    refunds: number; refundTransactions: number; voided: number; refundedItems: number;
  };
  revenueByDay: { date: string; revenue: number; credit: number; orders: number }[];
  revenueByHour: { hour: number; label: string; revenue: number; orders: number }[];
  salesByCategory: { name: string; revenue: number }[];
  salesByMethod: { method: string; revenue: number; orders: number }[];
}

export interface CustomersResponse {
  summary: {
    totalCustomers: number; activeCustomers: number; newCustomers: number; returning: number; repeatRate: number;
    averageLifetimeValue: number; creditOutstanding: number; pointsEarned: number; pointsRedeemed: number; redeems: number;
  };
  topCustomers: { id: string; name: string; phone: string | null; revenue: number; orders: number; avg: number }[];
  mostFrequent: { id: string; name: string; orders: number; revenue: number }[];
  customersAtRisk: { id: string; name: string; lastPurchase: string }[];
}

export interface ProductStat {
  id: string; name: string; sku: string | null; stock: number; value: number; sold30: number; revenue30: number;
  lowStock: boolean; deadStock: boolean; fast: boolean; slow: boolean; coverageDays: number | null;
}

export interface InventoryResponse {
  summary: {
    inventoryValue: number; products: number; lowStock: number; deadStock: number; fastMoving: number;
    slowMoving: number; adjustmentCount: number; wastageCount: number; wastageQty: number;
  };
  movementsByType: { type: string; quantity: number; count: number }[];
  purchaseRequests: { total: number; draft: number; sent: number; converted: number; cancelled: number };
  fastMoving: ProductStat[];
  slowMoving: ProductStat[];
  deadStock: ProductStat[];
  lowStock: ProductStat[];
}

export interface TimelineResponse {
  date: string; openingHour: string; closingHour: string;
  tables: {
    id: string; name: string; seats: number; status: string; floorId: string | null;
    sectionName: string | null; floorName: string | null;
    activities: { type: string; at: string; local: string; message?: string | null }[];
    reservations: { id: string; time: string; status: string; customerName: string; guestCount: number }[];
    sales: { at: string; local: string; total: number; note?: string | null }[];
  }[];
}

export function exportCsv(filename: string, columns: { key: string; label: string }[], rows: any[]) {
  const header = columns.map((c) => c.label).join(",");
  const lines = rows.map((r) =>
    columns.map((c) => {
      const v = r?.[c.key];
      const s = v == null ? "" : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    }).join(",")
  );
  const csv = "\uFEFF" + [header, ...lines].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
