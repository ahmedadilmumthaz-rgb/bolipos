import { Injectable, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { OnboardingService, BUSINESS_PRESETS } from "../onboarding/onboarding.service";
import * as bcrypt from "bcrypt";

const DEMO_PASSWORD = "demo1234";
const DEMO_EXPIRY_DAYS = 14;

@Injectable()
export class DemoTenantsService {
  constructor(private prisma: PrismaService, private onboarding: OnboardingService) {}

  async create(businessType: string) {
    const preset = BUSINESS_PRESETS[businessType];
    if (!preset) throw new BadRequestException(`Unknown business type: ${businessType}`);

    const base = preset.label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const suffix = Math.random().toString(36).slice(2, 6);
    const name = `${preset.label} Demo`;
    const slug = `${base}-${suffix}`;
    const storeId = String(Math.floor(100000 + Math.random() * 900000));

    const password = await bcrypt.hash(DEMO_PASSWORD, 12);

    const tenant = await this.prisma.$transaction(async (tx) => {
      const t = await tx.tenant.create({
        data: {
          name,
          slug,
          storeId,
          status: "trial",
          businessType,
          onboardingCompleted: true,
          isDemo: true,
          expiryDate: new Date(Date.now() + DEMO_EXPIRY_DAYS * 86400000),
          modules: preset.modules,
        },
      });

      await tx.tenantSettings.create({
        data: { tenantId: t.id, businessMode: preset.businessMode, enabledModules: JSON.stringify(preset.modules) },
      });

      // Owner + staff
      const owner = await tx.user.create({
        data: {
          tenantId: t.id,
          name: `${preset.label} Owner`,
          email: `owner@${slug}.demo`,
          password,
          role: "owner",
          emailVerified: true,
        },
      });
      await tx.user.create({
        data: { tenantId: t.id, name: "Demo Cashier", email: `cashier@${slug}.demo`, password, role: "cashier", emailVerified: true },
      });
      await tx.user.create({
        data: { tenantId: t.id, name: "Demo Manager", email: `manager@${slug}.demo`, password, role: "manager", emailVerified: true },
      });

      // Outlet
      const outlet = await tx.outlet.create({
        data: { tenantId: t.id, name: `${preset.label} Main`, type: preset.businessMode, code: `DM-${suffix.toUpperCase()}` },
      });
      await tx.outletSettings.create({ data: { tenantId: t.id, outletId: outlet.id, businessMode: preset.businessMode } });

      return { t, outlet };
    });

    // Seed catalog (products/categories/suppliers/customers/tables)
    const seeded = await this.onboarding.seedDemo(tenant.t.id, businessType);

    // Seed transactional history (sales, movements, POs)
    await this.seedHistory(tenant.t.id, tenant.outlet.id, businessType);

    return {
      id: tenant.t.id,
      name,
      slug,
      storeId,
      businessType,
      label: preset.label,
      loginEmail: `owner@${slug}.demo`,
      loginPassword: DEMO_PASSWORD,
      expiryDate: tenant.t.expiryDate,
      seeded,
    };
  }

  async list() {
    const demos = await this.prisma.tenant.findMany({
      where: { isDemo: true },
      include: {
        _count: { select: { products: true, sales: true, customers: true, users: true } },
        assignedPlan: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return demos.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      storeId: t.storeId,
      businessType: t.businessType,
      status: t.status,
      expiryDate: t.expiryDate,
      products: t._count.products,
      sales: t._count.sales,
      customers: t._count.customers,
      users: t._count.users,
      createdAt: t.createdAt,
    }));
  }

  private async seedHistory(tenantId: string, outletId: string, businessType: string) {
    const products = await this.prisma.product.findMany({ where: { tenantId }, take: 20 });
    if (products.length === 0) return;
    const owner = await this.prisma.user.findFirst({ where: { tenantId, role: "owner" } });
    const userId = owner?.id;
    if (!userId) return;

    const rnd = (seed: number) => {
      let s = seed;
      return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
    };
    const rand = rnd(42 + businessType.length);

    // ~20 sales across 14 days
    let saleCount = 0;
    for (let d = 13; d >= 0; d--) {
      const perDay = businessType === "restaurant" || businessType === "cafe" ? 3 : 2;
      for (let k = 0; k < perDay; k++) {
        const at = new Date(Date.now() - d * 86400000 - Math.floor(rand() * 6) * 3600000);
        const itemCount = 1 + Math.floor(rand() * 3);
        const picked = [...products].sort(() => rand() - 0.5).slice(0, itemCount);
        let subtotal = 0;
        const items: any[] = [];
        for (const p of picked) {
          const qty = 1 + Math.floor(rand() * 3);
          subtotal += p.sellingPrice * qty;
          items.push({ productId: p.id, productName: p.name, quantity: qty, unitPrice: p.sellingPrice, totalPrice: p.sellingPrice * qty });
        }
        const isCredit = businessType !== "service" && rand() > 0.85;
        const sale = await this.prisma.sale.create({
          data: {
            tenantId, outletId, userId,
            subtotal, discount: 0, tax: 0, total: subtotal,
            status: "completed", paymentMethod: isCredit ? "credit" : "cash",
            amountTendered: isCredit ? 0 : subtotal, changeDue: 0,
            createdAt: at,
            items: { create: items },
          },
        });
        // Stock movements + decrement
        for (const it of items) {
          const before = await this.prisma.product.findUnique({ where: { id: it.productId }, select: { stock: true } });
          const after = Math.max(0, (before?.stock ?? 0) - it.quantity);
          await this.prisma.product.update({ where: { id: it.productId }, data: { stock: after } });
          await this.prisma.stockMovement.create({
            data: {
              tenantId, outletId, productId: it.productId, type: "sale", quantity: -it.quantity,
              beforeQty: before?.stock ?? 0, afterQty: after, referenceType: "sale", referenceId: sale.id,
            },
          });
        }
        if (isCredit && items[0]) {
          // attribute credit sale to first customer if any
          const customer = await this.prisma.customer.findFirst({ where: { tenantId } });
          if (customer) {
            await this.prisma.customer.update({ where: { id: customer.id }, data: { outstandingBalance: { increment: subtotal } } });
          }
        }
        saleCount++;
      }
    }

    // 2 purchase orders + receipts
    const supplier = await this.prisma.supplier.findFirst({ where: { tenantId } });
    if (supplier) {
      for (let i = 0; i < 2; i++) {
        const poItems = products.slice(i * 2, i * 2 + 2).map((p) => ({ productId: p.id, quantity: 20, unitCost: p.costPrice || 10 }));
        const total = poItems.reduce((s, x) => s + x.quantity * x.unitCost, 0);
        const po = await this.prisma.purchaseOrder.create({
          data: {
            tenantId, supplierId: supplier.id, status: "received",
            poNumber: `PO-DEMO-${i + 1}`,
            subtotal: total, tax: 0, total,
            items: { create: poItems.map((x) => ({ productId: x.productId, quantity: x.quantity, unitCost: x.unitCost, totalCost: x.quantity * x.unitCost })) },
            createdAt: new Date(Date.now() - (i + 3) * 86400000),
          },
        });
        for (const x of poItems) {
          await this.prisma.product.update({ where: { id: x.productId }, data: { stock: { increment: x.quantity } } });
          await this.prisma.stockMovement.create({
            data: {
              tenantId, outletId, productId: x.productId, type: "purchase_receipt", quantity: x.quantity,
              referenceType: "purchase_order", referenceId: po.id,
            },
          });
        }
      }
    }

    return { sales: saleCount };
  }
}
