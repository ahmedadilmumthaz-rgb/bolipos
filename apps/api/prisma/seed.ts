import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcrypt";

const prisma = new PrismaClient();

async function main() {
  // ── Seed Plans ──────────────────────────────────────────
  const plans = [
    { name: "Trial", maxUsers: 2, maxOutlets: 1, modules: ["pos", "inventory", "customers", "payments", "reporting"], monthlyPrice: 0 },
    { name: "Starter", maxUsers: 2, maxOutlets: 1, modules: ["pos", "inventory", "customers", "payments"], monthlyPrice: 0 },
    { name: "Business", maxUsers: 10, maxOutlets: 3, modules: ["pos", "inventory", "customers", "payments", "reporting", "loyalty", "purchasing"], monthlyPrice: 49 },
    { name: "Enterprise", maxUsers: 999, maxOutlets: 999, modules: ["pos", "inventory", "customers", "payments", "reporting", "loyalty", "purchasing", "accounting", "kitchen", "reservations", "delivery", "crm"], monthlyPrice: 149 },
  ];
  for (const p of plans) {
    await prisma.plan.upsert({ where: { name: p.name }, update: p, create: p });
    console.log("Plan:", p.name);
  }

  // ── Seed Platform Admin ─────────────────────────────────
  const adminPassword = await bcrypt.hash("admin123", 12);
  const existingAdmin = await prisma.user.findFirst({ where: { email: "admin@boliflow.com" } });
  if (!existingAdmin) {
    const platTenant = await prisma.tenant.create({
      data: {
        name: "BoliPOS Platform",
        slug: "bolipos-platform",
        storeId: String(Math.floor(100000 + Math.random() * 900000)),
        status: "active",
        plan: "Enterprise",
        modules: [],
      },
    });
    await prisma.user.create({
      data: {
        tenantId: platTenant.id,
        email: "admin@boliflow.com",
        password: adminPassword,
        name: "Platform Admin",
        role: "platform_admin",
        isActive: true,
        emailVerified: true,
      },
    });
    console.log("Platform admin: admin@boliflow.com / admin123");
  }

  // ── Seed Demo Tenant ────────────────────────────────────
  const businessPlan = await prisma.plan.findUnique({ where: { name: "Business" } });
  const tenant = await prisma.tenant.upsert({
    where: { slug: "demo-cafe" },
    update: { planId: businessPlan?.id },
    create: {
      name: "Demo Cafe",
      slug: "demo-cafe",
      storeId: String(Math.floor(100000 + Math.random() * 900000)),
      status: "active",
      plan: "premium",
      planId: businessPlan?.id,
      modules: ["pos", "inventory", "customers", "payments", "reporting", "tables"],
    },
  });

  // Create outlet (with code + per-outlet settings)
  const existingOutlets = await prisma.outlet.findFirst({ where: { tenantId: tenant.id } });
  let outlet = existingOutlets;
  if (!outlet) {
    outlet = await prisma.outlet.create({
      data: { tenantId: tenant.id, name: "Hulhumalé Main", type: "cafe", code: `DEMO${String(Math.floor(10 + Math.random() * 90))}` },
    });
  }
  const existingOutletSettings = await prisma.outletSettings.findUnique({ where: { outletId: outlet.id } });
  if (!existingOutletSettings) {
    await prisma.outletSettings.create({ data: { outletId: outlet.id, tenantId: tenant.id } });
  }

  // Create TenantSettings if missing
  const existingSettings = await prisma.tenantSettings.findUnique({ where: { tenantId: tenant.id } });
  if (!existingSettings) {
    await prisma.tenantSettings.create({ data: { tenantId: tenant.id } });
    console.log("TenantSettings created");
  }

  // Create admin user
  const existingUser = await prisma.user.findFirst({ where: { email: "admin@demo.com", tenantId: tenant.id } });
  if (!existingUser) {
    await prisma.user.create({
      data: {
        tenantId: tenant.id,
        outletId: outlet.id,
        email: "admin@demo.com",
        password: adminPassword,
        name: "Ahmed",
        role: "administrator",
        emailVerified: true,
      },
    });
  }
  console.log("Demo user: admin@demo.com / admin123");

  // Create categories
  const catNames = ["Main Course", "Beverages", "Desserts"];
  const categories: any[] = [];
  for (const name of catNames) {
    const existing = await prisma.category.findFirst({ where: { tenantId: tenant.id, name } });
    const cat = existing || await prisma.category.create({
      data: { tenantId: tenant.id, name, sortOrder: categories.length + 1 },
    });
    categories.push(cat);
  }

  // Create products (only if none exist)
  const existingProducts = await prisma.product.count({ where: { tenantId: tenant.id } });
  if (existingProducts === 0) {
    const productData = [
      { name: "Chicken Biryani", sellingPrice: 90, costPrice: 45, stock: 50, lowStockThreshold: 10, catIdx: 0 },
      { name: "Iced Coffee", sellingPrice: 34, costPrice: 15, stock: 100, lowStockThreshold: 20, catIdx: 1 },
      { name: "Fresh Lime Juice", sellingPrice: 26, costPrice: 8, stock: 80, lowStockThreshold: 15, catIdx: 1 },
      { name: "Chocolate Cake", sellingPrice: 45, costPrice: 20, stock: 30, lowStockThreshold: 5, catIdx: 2 },
    ];
    await prisma.product.createMany({
      data: productData.map((p) => ({
        tenantId: tenant.id,
        categoryId: categories[p.catIdx]?.id,
        name: p.name,
        sellingPrice: p.sellingPrice,
        costPrice: p.costPrice,
        trackStock: true,
        stock: p.stock,
        lowStockThreshold: p.lowStockThreshold,
        type: "standard",
      })),
    });
    console.log("Products created");
  }

  // ── Chart of Accounts: Asset Management ─────────────────
  // Upserted per tenant; existing accounts are left untouched.
  const assetAccounts = [
    { code: "1100", name: "Cash", type: "asset" },
    { code: "1500", name: "Fixed Assets (Cost)", type: "asset" },
    { code: "1501", name: "Accumulated Depreciation", type: "asset" },
    { code: "5700", name: "Depreciation Expense", type: "expense" },
    { code: "8100", name: "Gain on Disposal", type: "income" },
    { code: "8200", name: "Loss on Disposal", type: "expense" },
  ];
  for (const a of assetAccounts) {
    await prisma.account.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: a.code } },
      update: { name: a.name, type: a.type, isActive: true },
      create: { tenantId: tenant.id, code: a.code, name: a.name, type: a.type },
    });
  }
  console.log("Asset chart of accounts seeded");

  // ── Asset Categories (master, seeded but user-managed) ───
  const assetCategories = [
    { code: "BUILD", name: "Buildings", life: 40, method: "straight-line", miraClass: "building", rate: 4 },
    { code: "FURN", name: "Furniture & Fixtures", life: 10, method: "straight-line", miraClass: "furniture", rate: 10 },
    { code: "OFFICEQ", name: "Office Equipment", life: 5, method: "straight-line", miraClass: "office_equipment", rate: 20 },
    { code: "COMP", name: "Computers", life: 3, method: "straight-line", miraClass: "computer_software", rate: 33.33 },
    { code: "VEH", name: "Vehicles", life: 5, method: "straight-line", miraClass: "motor_vehicle", rate: 20 },
    { code: "MACH", name: "Machinery", life: 10, method: "straight-line", miraClass: "other", rate: 10 },
    { code: "SOFT", name: "Software", life: 3, method: "straight-line", miraClass: "computer_software", rate: 33.33 },
    { code: "LEASE", name: "Leasehold Improvements", life: 5, method: "straight-line", miraClass: "building", rate: 4 },
  ];
  for (const c of assetCategories) {
    const existing = await prisma.assetCategory.findFirst({ where: { tenantId: tenant.id, code: c.code } });
    if (!existing) {
      await prisma.assetCategory.create({
        data: {
          tenantId: tenant.id, code: c.code, name: c.name,
          defaultUsefulLifeYears: c.life, defaultDepreciationMethod: c.method,
          miraAssetClass: c.miraClass, capitalAllowanceRate: c.rate, isActive: true,
        },
      });
    }
  }
  console.log("Asset categories seeded");

  // ── Demo Ingredients & Recipes (idempotent) ───────────────
  const ingredientDefs: { name: string; sku: string; unit: string; costPrice: number; stock: number; lowStockThreshold: number }[] = [
    { name: "Chicken", sku: "ING-CHICKEN", unit: "g", costPrice: 60, stock: 5000, lowStockThreshold: 1000 },
    { name: "Basmati Rice", sku: "ING-RICE", unit: "g", costPrice: 20, stock: 8000, lowStockThreshold: 2000 },
    { name: "Biryani Masala", sku: "ING-MASALA", unit: "g", costPrice: 150, stock: 2000, lowStockThreshold: 500 },
    { name: "Coffee Beans", sku: "ING-COFFEE", unit: "g", costPrice: 120, stock: 3000, lowStockThreshold: 500 },
    { name: "Milk", sku: "ING-MILK", unit: "ml", costPrice: 12, stock: 10000, lowStockThreshold: 2000 },
    { name: "Ice", sku: "ING-ICE", unit: "g", costPrice: 2, stock: 20000, lowStockThreshold: 5000 },
    { name: "Sugar", sku: "ING-SUGAR", unit: "g", costPrice: 10, stock: 5000, lowStockThreshold: 1000 },
    { name: "Lime", sku: "ING-LIME", unit: "pcs", costPrice: 3, stock: 500, lowStockThreshold: 100 },
    { name: "Chocolate", sku: "ING-CHOCOLATE", unit: "g", costPrice: 40, stock: 4000, lowStockThreshold: 800 },
    { name: "Flour", sku: "ING-FLOUR", unit: "g", costPrice: 8, stock: 6000, lowStockThreshold: 1200 },
    { name: "Eggs", sku: "ING-EGGS", unit: "pcs", costPrice: 4, stock: 500, lowStockThreshold: 100 },
  ];

  const ingredientsById = new Map<string, any>();
  for (const def of ingredientDefs) {
    const existing = await prisma.ingredient.findFirst({ where: { tenantId: tenant.id, name: def.name } });
    const ing = existing || (await prisma.ingredient.create({ data: { tenantId: tenant.id, ...def } }));
    ingredientsById.set(def.name, ing);
  }

  const recipeDefs: { match: string[]; items: [string, number][] }[] = [
    { match: ["biryani"], items: [["Chicken", 250], ["Basmati Rice", 150], ["Biryani Masala", 15]] },
    { match: ["coffee", "iced"], items: [["Coffee Beans", 18], ["Milk", 150], ["Ice", 100], ["Sugar", 15]] },
    { match: ["lime"], items: [["Lime", 2], ["Sugar", 20], ["Ice", 100]] },
    { match: ["cake", "chocolate"], items: [["Chocolate", 50], ["Flour", 100], ["Eggs", 2], ["Sugar", 60]] },
  ];

  for (const recipe of recipeDefs) {
    const product = await prisma.product.findFirst({
      where: {
        tenantId: tenant.id,
        OR: recipe.match.map((m) => ({ name: { contains: m, mode: "insensitive" as const } })),
      },
    });
    if (!product) continue;
    for (const [ingName, qty] of recipe.items) {
      const ing = ingredientsById.get(ingName);
      if (!ing) continue;
      await prisma.recipeItem.upsert({
        where: { productId_ingredientId: { productId: product.id, ingredientId: ing.id } },
        update: { quantity: qty },
        create: { productId: product.id, ingredientId: ing.id, quantity: qty },
      });
    }
  }
  console.log("Demo ingredients & recipes seeded");

  // Create sample tables (only if none exist)
  const existingTables = await prisma.restaurantTable.count({ where: { tenantId: tenant.id } });
  if (existingTables === 0) {
    await prisma.restaurantTable.createMany({
      data: [
        { tenantId: tenant.id, outletId: outlet.id, name: "T1", seats: 2, posX: 10, posY: 10 },
        { tenantId: tenant.id, outletId: outlet.id, name: "T2", seats: 4, posX: 30, posY: 10 },
        { tenantId: tenant.id, outletId: outlet.id, name: "T3", seats: 4, posX: 50, posY: 10 },
        { tenantId: tenant.id, outletId: outlet.id, name: "T4", seats: 6, posX: 10, posY: 40 },
        { tenantId: tenant.id, outletId: outlet.id, name: "T5", seats: 6, posX: 30, posY: 40 },
      ],
    });
    console.log("Tables created");
  }

  console.log("Seed completed successfully");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
