import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { EventsGateway } from "../../common/events.gateway";
import { CreateTierDto } from "./dto/create-tier.dto";
import { UpdateTierDto } from "./dto/update-tier.dto";
import { RedeemPointsDto } from "./dto/redeem-points.dto";

interface TierSummary {
  id: string;
  name: string;
  minSpend: number;
  minPoints: number;
  multiplier: number;
  discount: number;
}

@Injectable()
export class LoyaltyService {
  constructor(
    private prisma: PrismaService,
    private events: EventsGateway
  ) {}

  async findAllTiers(tenantId: string) {
    return this.prisma.loyaltyTier.findMany({
      where: { tenantId },
      orderBy: [{ minSpend: "asc" }, { minPoints: "asc" }],
    });
  }

  async createTier(tenantId: string, data: CreateTierDto) {
    return this.prisma.loyaltyTier.create({
      data: { ...data, tenantId },
    });
  }

  async updateTier(id: string, tenantId: string, data: UpdateTierDto) {
    const tier = await this.prisma.loyaltyTier.findFirst({
      where: { id, tenantId },
    });
    if (!tier) throw new NotFoundException("Tier not found");
    const updated = await this.prisma.loyaltyTier.update({ where: { id }, data });
    if (data.minSpend != null || data.minPoints != null || data.multiplier != null) {
      await this.recalculateAll(tenantId).catch(() => {});
    }
    return updated;
  }

  async removeTier(id: string, tenantId: string) {
    const tier = await this.prisma.loyaltyTier.findFirst({
      where: { id, tenantId },
    });
    if (!tier) throw new NotFoundException("Tier not found");
    return this.prisma.loyaltyTier.delete({ where: { id } });
  }

  async findTransactions(customerId: string, tenantId: string) {
    return this.prisma.loyaltyTransaction.findMany({
      where: { customerId, tenantId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
  }

  async redeem(
    tenantId: string,
    body: RedeemPointsDto
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: body.customerId, tenantId },
    });
    if (!customer) throw new NotFoundException("Customer not found");
    if (customer.loyaltyPoints < body.points)
      throw new BadRequestException("Insufficient loyalty points");

    const balanceAfter = customer.loyaltyPoints - body.points;
    const [transaction] = await this.prisma.$transaction([
      this.prisma.loyaltyTransaction.create({
        data: {
          tenantId,
          customerId: customer.id,
          type: "redeem",
          points: body.points,
          balanceAfter,
          saleId: body.saleId,
          description: `Redeemed ${body.points} points`,
        },
      }),
      this.prisma.customer.update({
        where: { id: customer.id },
        data: { loyaltyPoints: balanceAfter },
      }),
    ]);
    return transaction;
  }

  async earnPoints(
    tenantId: string,
    customerId: string,
    saleTotal: number,
    saleId?: string
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
      include: { tier: true },
    });
    if (!customer) return;

    const multiplier = customer.tier?.multiplier ?? 1;
    const points = Math.floor(saleTotal * multiplier);

    const balanceAfter = customer.loyaltyPoints + points;
    const lifetimeSpendAfter = customer.lifetimeSpend + saleTotal;

    await this.prisma.$transaction([
      this.prisma.loyaltyTransaction.create({
        data: {
          tenantId,
          customerId: customer.id,
          type: "earn",
          points,
          balanceAfter,
          saleId,
          description: `Earned ${points} points from sale`,
        },
      }),
      this.prisma.customer.update({
        where: { id: customer.id },
        data: { loyaltyPoints: balanceAfter, lifetimeSpend: lifetimeSpendAfter },
      }),
    ]);

    await this.recalculateTier(tenantId, customerId, "spend_auto");
  }

  /** Highest active tier the customer qualifies for (lifetime spend + points), or null. */
  private async eligibleTier(
    tenantId: string,
    lifetimeSpend: number,
    loyaltyPoints: number
  ): Promise<TierSummary | null> {
    const tiers = await this.prisma.loyaltyTier.findMany({
      where: { tenantId, isActive: true },
      orderBy: [{ minSpend: "desc" }, { minPoints: "desc" }],
      select: {
        id: true,
        name: true,
        minSpend: true,
        minPoints: true,
        multiplier: true,
        discount: true,
      },
    });
    if (tiers.length === 0) return null;
    const eligible = tiers.filter(
      (t) => lifetimeSpend >= t.minSpend && loyaltyPoints >= t.minPoints
    );
    return eligible[0] || null;
  }

  /** Recompute lifetime spend from completed sales, reassign tier, log movement. */
  async recalculateCustomer(tenantId: string, customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      include: {
        tier: { select: { id: true, name: true } },
        sales: {
          where: { status: { notIn: ["refunded", "voided"] } },
          select: { total: true },
        },
      },
    });
    if (!customer || customer.tenantId !== tenantId) return null;

    const lifetimeSpend = customer.sales.reduce((s, x) => s + (x.total || 0), 0);

    await this.prisma.customer.update({
      where: { id: customerId },
      data: { lifetimeSpend },
    });

    const target = await this.eligibleTier(tenantId, lifetimeSpend, customer.loyaltyPoints);
    if (target && customer.tier?.id !== target.id) {
      await this.recordTierChange(
        tenantId,
        customerId,
        customer.tier?.id || null,
        customer.tier?.name || null,
        target.id,
        target.name,
        "spend_auto"
      );
      await this.prisma.customer.update({
        where: { id: customerId },
        data: { tierId: target.id },
      });
    }
    return { customerId, lifetimeSpend, tier: target?.name ?? customer.tier?.name ?? null };
  }

  /** Recompute all customers in the tenant (tier recalculation job). */
  async recalculateAll(tenantId: string) {
    const customers = await this.prisma.customer.findMany({
      where: { tenantId },
      select: { id: true },
    });
    const results: any[] = [];
    for (const c of customers) {
      const r = await this.recalculateCustomer(tenantId, c.id);
      if (r) results.push(r);
    }
    return { processed: results.length };
  }

  /** Spend-driven tier promotion from a completed sale. */
  async recalculateTier(tenantId: string, customerId: string, reason: string) {
    return this.recalculateCustomer(tenantId, customerId);
  }

  private async recordTierChange(
    tenantId: string,
    customerId: string,
    fromTierId: string | null,
    fromTierName: string | null,
    toTierId: string | null,
    toTierName: string | null,
    reason: string
  ) {
    if (fromTierId === toTierId) return;
    await this.prisma.loyaltyTierHistory.create({
      data: {
        tenantId,
        customerId,
        fromTierId,
        toTierId,
        fromTierName,
        toTierName,
        reason,
      },
    });
    this.events.emitToTenant(tenantId, "loyalty:tier", {
      customerId,
      fromTierName,
      toTierName,
      reason,
    });
  }

  /** Manually set a customer's tier (owner override). */
  async setTier(tenantId: string, customerId: string, tierId: string | null, reason = "manual") {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
      include: { tier: { select: { id: true, name: true } } },
    });
    if (!customer) throw new NotFoundException("Customer not found");

    let toTier: { id: string; name: string } | null = null;
    if (tierId) {
      toTier = await this.prisma.loyaltyTier.findFirst({
        where: { id: tierId, tenantId },
        select: { id: true, name: true },
      });
      if (!toTier) throw new NotFoundException("Tier not found");
    }

    if (customer.tier?.id !== tierId) {
      await this.recordTierChange(
        tenantId,
        customerId,
        customer.tier?.id || null,
        customer.tier?.name || null,
        toTier?.id || null,
        toTier?.name || null,
        reason
      );
    }
    return this.prisma.customer.update({
      where: { id: customerId },
      data: { tierId: tierId || null },
    });
  }

  async findTierHistory(tenantId: string, take = 50) {
    return this.prisma.loyaltyTierHistory.findMany({
      where: { tenantId },
      include: { customer: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      take,
    });
  }

  async findKPIs(tenantId: string) {
    const [tiers, customers, histories, recent] = await Promise.all([
      this.prisma.loyaltyTier.findMany({
        where: { tenantId },
        include: { _count: { select: { customers: true } } },
        orderBy: [{ minSpend: "asc" }, { minPoints: "asc" }],
      }),
      this.prisma.customer.findMany({
        where: { tenantId },
        include: {
          tier: { select: { id: true, name: true, minSpend: true } },
          sales: { where: { status: { notIn: ["refunded", "voided"] } }, select: { createdAt: true }, orderBy: { createdAt: "desc" } },
        },
        orderBy: { lifetimeSpend: "desc" },
        take: 20,
      }),
      this.prisma.loyaltyTierHistory.findMany({
        where: { tenantId },
        select: { createdAt: true, toTierName: true },
      }),
      this.prisma.loyaltyTierHistory.findMany({
        where: { tenantId },
        include: { customer: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    ]);

    const totalPoints = customers.reduce((s, c) => s + (c.loyaltyPoints || 0), 0);
    const totalSpend = customers.reduce((s, c) => s + (c.lifetimeSpend || 0), 0);

    const monthlyUpgrades = new Map<string, number>();
    for (const h of histories) {
      const key = h.createdAt.toISOString().slice(0, 7);
      monthlyUpgrades.set(key, (monthlyUpgrades.get(key) || 0) + 1);
    }

    return {
      tiers: tiers.map((t) => ({
        id: t.id,
        name: t.name,
        minSpend: t.minSpend,
        minPoints: t.minPoints,
        multiplier: t.multiplier,
        discount: t.discount,
        customers: t._count.customers,
      })),
      customersPerTier: tiers.map((t) => ({
        tierId: t.id,
        tierName: t.name,
        count: t._count.customers,
      })),
      topCustomers: customers.map((c) => ({
        id: c.id,
        name: c.name,
        tier: c.tier?.name || "Unassigned",
        loyaltyPoints: c.loyaltyPoints,
        lifetimeSpend: c.lifetimeSpend,
        lastVisit: c.sales[0]?.createdAt.toISOString() || null,
      })),
      summary: {
        totalCustomers: customers.length,
        totalPoints,
        pointsLiability: totalPoints,
        totalLifetimeSpend: totalSpend,
      },
      monthlyUpgrades: [...monthlyUpgrades.entries()]
        .map(([month, count]) => ({ month, count }))
        .sort((a, b) => a.month.localeCompare(b.month)),
      recentHistory: recent.map((h) => ({
        id: h.id,
        customerName: h.customer.name,
        fromTier: h.fromTierName,
        toTier: h.toTierName,
        reason: h.reason,
        createdAt: h.createdAt,
      })),
    };
  }
}