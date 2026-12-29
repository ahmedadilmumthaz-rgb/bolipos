import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

export interface BusinessPreset {
  label: string;
  businessMode: string;
  modules: string[];
  description: string;
}

export const BUSINESS_PRESETS: Record<string, BusinessPreset> = {
  restaurant: { label: "Restaurant", businessMode: "restaurant", modules: ["POS", "Kitchen", "Reservations", "Delivery", "Inventory", "Customers", "Loyalty"], description: "Tables, kitchen display, reservations, waitlist and QR ordering." },
  cafe: { label: "Café", businessMode: "cafe", modules: ["POS", "Kitchen", "Inventory", "Delivery", "Customers", "Loyalty"], description: "Point of sale, kitchen, inventory and takeaway delivery." },
  spa: { label: "Spa & Wellness", businessMode: "spa", modules: ["POS", "Inventory", "Reservations", "Delivery", "Customers", "Loyalty", "Accounting"], description: "Appointments, services, packages, POS and client records." },
  retail: { label: "Retail Store", businessMode: "retail", modules: ["POS", "Inventory", "Purchasing", "Delivery", "Customers", "Loyalty"], description: "POS, barcode inventory, replenishment, customers and delivery." },
  hardware: { label: "Hardware Store", businessMode: "retail", modules: ["POS", "Inventory", "Purchasing", "Delivery", "Accounting", "AssetManagement", "Customers"], description: "Retail plus credit control, purchasing and fixed assets." },
  wholesale: { label: "Wholesale Distributor", businessMode: "wholesale", modules: ["POS", "Inventory", "Purchasing", "Delivery", "Accounting", "Customers"], description: "AR, RFQ, supplier portal, purchasing and delivery." },
  trading: { label: "General Trading", businessMode: "wholesale", modules: ["POS", "Inventory", "Purchasing", "Accounting", "Customers"], description: "Purchasing, credit control and accounting." },
  service: { label: "Service Business", businessMode: "hybrid", modules: ["POS", "Accounting", "AssetManagement", "Customers"], description: "Invoicing, quotes, AR and fixed assets." },
};

@Injectable()
export class OnboardingService {
  constructor(private prisma: PrismaService) {}

  async getStatus(tenantId: string) {
    const [tenant, settings] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { businessType: true, onboardingCompleted: true, name: true } }),
      this.prisma.tenantSettings.findUnique({ where: { tenantId }, select: { businessMode: true, enabledModules: true } }),
    ]);
    if (!tenant) throw new NotFoundException("Tenant not found");

    return {
      businessType: tenant.businessType,
      onboardingCompleted: tenant.onboardingCompleted,
      tenantName: tenant.name,
      currentMode: settings?.businessMode || "retail",
      currentModules: settings?.enabledModules ? JSON.parse(settings.enabledModules) : null,
      presets: BUSINESS_PRESETS,
      checklist: await this.checklist(tenantId),
    };
  }

  async apply(tenantId: string, businessType: string, seedDemo: boolean) {
    const preset = BUSINESS_PRESETS[businessType];
    if (!preset) throw new BadRequestException(`Unknown business type: ${businessType}`);

    const enabledModules = JSON.stringify(preset.modules);
    await this.prisma.tenantSettings.upsert({
      where: { tenantId },
      update: { businessMode: preset.businessMode, enabledModules },
      create: { tenantId, businessMode: preset.businessMode, enabledModules },
    });

    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { businessType, modules: preset.modules },
    });
    // Keep outlet settings aligned with the chosen business mode so the
    // sidebar/navigation immediately reflect it for outlet-scoped sessions.
    await this.prisma.outletSettings.updateMany({
      where: { tenantId },
      data: { businessMode: preset.businessMode },
    });
    await this.prisma.outlet.updateMany({
      where: { tenantId },
      data: { type: preset.businessMode },
    });

    let seeded: Record<string, number> | null = null;
    if (seedDemo) {
      seeded = await this.seedDemo(tenantId, businessType);
    }

    return {
      businessType,
      label: preset.label,
      businessMode: preset.businessMode,
      modules: preset.modules,
      seeded,
      checklist: await this.checklist(tenantId),
    };
  }

  async complete(tenantId: string) {
    const tenant = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { onboardingCompleted: true },
    });
    return { onboardingCompleted: tenant.onboardingCompleted, checklist: await this.checklist(tenantId) };
  }

  async seedDemo(tenantId: string, businessType: string): Promise<Record<string, number>> {
    const preset = BUSINESS_PRESETS[businessType];
    if (!preset) throw new BadRequestException(`Unknown business type: ${businessType}`);

    const counts: Record<string, number> = { products: 0, categories: 0, suppliers: 0, customers: 0, tables: 0 };

    // Categories
    const catNames: Record<string, string[]> = {
      restaurant: ["Starters", "Mains", "Desserts", "Beverages"],
      cafe: ["Coffee", "Food", "Desserts"],
      retail: ["Beverages", "Snacks", "Household"],
      hardware: ["Building Materials", "Tools", "Electrical", "Paint"],
      wholesale: ["Beverages", "Dry Goods", "Packaging"],
      trading: ["Electronics", "Apparel", "Household"],
      service: ["Services"],
    };
    const names = catNames[businessType] || ["General"];
    const catIds: string[] = [];
    for (const n of names) {
      const existing = await this.prisma.category.findFirst({ where: { tenantId, name: n } });
      if (existing) { catIds.push(existing.id); continue; }
      const c = await this.prisma.category.create({ data: { tenantId, name: n } });
      catIds.push(c.id);
      counts.categories++;
    }

    // Products
    const productSpecs: Record<string, [string, number, number, string][]> = {
      restaurant: [["Margherita Pizza", 120, 40, "Mains"], ["Grilled Fish", 180, 60, "Mains"], ["Garlic Bread", 45, 15, "Starters"], ["Chocolate Cake", 60, 20, "Desserts"], ["Fresh Juice", 30, 8, "Beverages"]],
      cafe: [["Cappuccino", 45, 15, "Coffee"], ["Latte", 50, 18, "Coffee"], ["Sandwich", 70, 25, "Food"], ["Brownie", 40, 12, "Desserts"]],
      retail: [["Coca Cola 500ml", 15, 10, "Beverages"], ["Mineral Water 1.5L", 12, 8, "Beverages"], ["Chips Large", 20, 14, "Snacks"], ["Detergent 1kg", 65, 45, "Household"]],
      hardware: [["Cement 50kg", 95, 70, "Building Materials"], ["PVC Pipe 2in", 120, 85, "Building Materials"], ["Hammer", 80, 55, "Tools"], ["Wire 2.5mm Roll", 350, 260, "Electrical"], ["White Paint 4L", 220, 150, "Paint"]],
      wholesale: [["Coca Cola 24pk", 280, 210, "Beverages"], ["Rice 25kg", 450, 380, "Dry Goods"], ["Cooking Oil 5L", 180, 140, "Dry Goods"], ["Carton Boxes", 90, 60, "Packaging"]],
      trading: [["Smartphone", 2500, 1800, "Electronics"], ["T-Shirt", 150, 90, "Apparel"], ["Kitchen Set", 800, 550, "Household"]],
      service: [["Consultation (hour)", 800, 0, "Services"], ["Maintenance Visit", 500, 0, "Services"]],
    };
    const specs = productSpecs[businessType] || [];
    for (const [name, sell, cost, catName] of specs) {
      const existing = await this.prisma.product.findFirst({ where: { tenantId, name } });
      if (existing) continue;
      const catIdx = names.indexOf(catName);
      await this.prisma.product.create({
        data: {
          tenantId, name, sellingPrice: sell, costPrice: cost,
          trackStock: true, stock: 50, lowStockThreshold: 10, reorderLevel: 15, targetStock: 60,
          categoryId: catIdx >= 0 ? catIds[catIdx] : undefined,
        },
      });
      counts.products++;
    }

    // Supplier (purchasing-oriented types)
    if (["restaurant", "cafe", "retail", "hardware", "wholesale", "trading"].includes(businessType)) {
      const existingSupplier = await this.prisma.supplier.findFirst({ where: { tenantId } });
      if (!existingSupplier) {
        await this.prisma.supplier.create({ data: { tenantId, name: "Island Supply Co", phone: "7700000", email: "supply@island.mv" } });
        counts.suppliers++;
      }
    }

    // Customers (AR-oriented types)
    if (["retail", "hardware", "wholesale", "trading", "service"].includes(businessType)) {
      const existingCustomer = await this.prisma.customer.findFirst({ where: { tenantId, name: "Ahmed Construction" } });
      if (!existingCustomer) {
        await this.prisma.customer.create({ data: { tenantId, name: "Ahmed Construction", phone: "9991234", creditLimit: 50000 } });
        counts.customers++;
      }
    }

    // Tables (restaurant/cafe)
    if (["restaurant", "cafe"].includes(businessType)) {
      const existingTables = await this.prisma.restaurantTable.count({ where: { tenantId } });
      if (existingTables === 0) {
        for (const t of ["T1", "T2", "T3", "T4"]) {
          await this.prisma.restaurantTable.create({ data: { tenantId, name: t, seats: 4 } });
          counts.tables++;
        }
      }
    }

    return counts;
  }

  async checklist(tenantId: string) {
    const [outlets, products, suppliers, customers, sales, purchaseOrders, users] = await Promise.all([
      this.prisma.outlet.count({ where: { tenantId } }),
      this.prisma.product.count({ where: { tenantId } }),
      this.prisma.supplier.count({ where: { tenantId } }),
      this.prisma.customer.count({ where: { tenantId } }),
      this.prisma.sale.count({ where: { tenantId } }),
      this.prisma.purchaseOrder.count({ where: { tenantId } }),
      this.prisma.user.count({ where: { tenantId } }),
    ]);
    const items = [
      { key: "outlet", label: "Outlet setup", done: outlets > 0 },
      { key: "products", label: "Products", done: products > 0 },
      { key: "suppliers", label: "Suppliers", done: suppliers > 0 },
      { key: "customers", label: "Customers", done: customers > 0 },
      { key: "team", label: "Team members", done: users > 0 },
      { key: "firstSale", label: "First sale", done: sales > 0 },
      { key: "firstPO", label: "First purchase order", done: purchaseOrders > 0 },
    ];
    const done = items.filter((i) => i.done).length;
    return { items, progress: items.length > 0 ? Math.round((done / items.length) * 100) : 0, done, total: items.length };
  }
}
