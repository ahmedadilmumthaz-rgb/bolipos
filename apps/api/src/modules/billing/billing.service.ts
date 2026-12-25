import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { MailService } from "../../common/mail.service";

const TRIAL_DAYS = 14;

@Injectable()
export class BillingService {
  constructor(private prisma: PrismaService, private mailService: MailService) {}

  async getBilling(tenantId: string) {
    let tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        assignedPlan: true,
        subscriptions: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!tenant) throw new NotFoundException("Tenant not found");

    const now = new Date();

    // Trial auto-provisioning & expiry
    if (tenant.status === "trial" && !tenant.expiryDate) {
      tenant.expiryDate = new Date(now.getTime() + TRIAL_DAYS * 86400000);
      await this.prisma.tenant.update({ where: { id: tenantId }, data: { expiryDate: tenant.expiryDate } });
    }
    if (tenant.status === "trial" && tenant.expiryDate && tenant.expiryDate < now) {
      await this.prisma.tenant.update({ where: { id: tenantId }, data: { status: "expired" } });
      tenant.status = "expired";
    }

    const [users, outlets, products, sales] = await Promise.all([
      this.prisma.user.count({ where: { tenantId } }),
      this.prisma.outlet.count({ where: { tenantId } }),
      this.prisma.product.count({ where: { tenantId } }),
      this.prisma.sale.count({ where: { tenantId } }),
    ]);

    const trialDaysLeft = tenant.expiryDate ? Math.max(0, Math.ceil((tenant.expiryDate.getTime() - now.getTime()) / 86400000)) : null;

    return {
      status: tenant.status,
      expiryDate: tenant.expiryDate,
      trialDaysLeft: tenant.status === "trial" ? trialDaysLeft : null,
      plan: tenant.assignedPlan,
      latestSubscription: tenant.subscriptions[0] || null,
      usage: {
        users,
        outlets,
        products,
        sales,
        maxUsers: tenant.assignedPlan?.maxUsers ?? null,
        maxOutlets: tenant.assignedPlan?.maxOutlets ?? null,
      },
    };
  }

  async listPlans() {
    return this.prisma.plan.findMany({ orderBy: { monthlyPrice: "asc" } });
  }

  async activate(tenantId: string, data: { planId: string; paymentReference?: string; paymentMethod?: string }) {
    const plan = await this.prisma.plan.findUnique({ where: { id: data.planId } });
    if (!plan) throw new BadRequestException("Plan not found");
    if (!data.paymentReference?.trim()) throw new BadRequestException("Bank transfer reference is required");

    const subscription = await this.prisma.subscription.create({
      data: {
        tenantId,
        planId: plan.id,
        status: "pending_payment",
        paymentMethod: data.paymentMethod || "bank_transfer",
        paymentReference: data.paymentReference,
        amount: plan.monthlyPrice,
      },
      include: { plan: true },
    });

    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { planId: plan.id, status: tenantId ? "trial" : "trial" },
    });

    return subscription;
  }

  // ── Admin ────────────────────────────────────────────────

  async listSubscriptions(status?: string) {
    return this.prisma.subscription.findMany({
      where: status ? { status } : {},
      include: {
        tenant: { select: { id: true, name: true, slug: true, storeId: true } },
        plan: { select: { id: true, name: true, monthlyPrice: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async approve(id: string, adminId: string) {
    const sub = await this.prisma.subscription.findUnique({ where: { id }, include: { plan: true } });
    if (!sub) throw new NotFoundException("Subscription not found");
    if (sub.status !== "pending_payment") throw new BadRequestException("Only pending subscriptions can be approved");

    const invoiceNumber = await this.nextInvoiceNumber();
    const startDate = new Date();
    const expiryDate = new Date(startDate.getTime() + 30 * 86400000);

    await this.prisma.subscription.update({
      where: { id },
      data: {
        status: "active",
        invoiceNumber,
        startDate,
        expiryDate,
        activatedBy: adminId,
        activatedAt: startDate,
      },
    });

    await this.prisma.tenant.update({
      where: { id: sub.tenantId },
      data: { status: "active", planId: sub.planId, expiryDate },
    });

    // Notify the tenant owner
    const owner = await this.prisma.user.findFirst({ where: { tenantId: sub.tenantId, role: { in: ["owner", "administrator"] } } });
    if (owner) {
      this.mailService.sendPlatformTemplate("subscription-approved", owner.email, {
        name: owner.name,
        planName: sub.plan?.name || "Plan",
        invoiceNumber,
      }).catch(() => {});
    }

    return this.prisma.subscription.findUnique({ where: { id }, include: { tenant: { select: { name: true } }, plan: true } });
  }

  async reject(id: string, adminId: string, reason?: string) {
    const sub = await this.prisma.subscription.findUnique({ where: { id } });
    if (!sub) throw new NotFoundException("Subscription not found");
    if (sub.status !== "pending_payment") throw new BadRequestException("Only pending subscriptions can be rejected");

    return this.prisma.subscription.update({
      where: { id },
      data: { status: "rejected", activatedBy: adminId, activatedAt: new Date(), notes: reason || "Payment not verified" },
    });
  }

  async stats() {
    const [pending, active, expired, suspended, total, activeSubs] = await Promise.all([
      this.prisma.subscription.count({ where: { status: "pending_payment" } }),
      this.prisma.subscription.count({ where: { status: "active" } }),
      this.prisma.subscription.count({ where: { status: "expired" } }),
      this.prisma.subscription.count({ where: { status: "suspended" } }),
      this.prisma.subscription.count(),
      this.prisma.subscription.findMany({ where: { status: "active" }, select: { amount: true } }),
    ]);
    const mrr = activeSubs.reduce((s, x) => s + x.amount, 0);
    return { pending, active, expired, suspended, total, mrr };
  }

  private async nextInvoiceNumber(): Promise<string> {
    const count = await this.prisma.subscription.count({ where: { invoiceNumber: { not: null } } });
    return `INV-SUB-${String(count + 1).padStart(5, "0")}`;
  }
}
