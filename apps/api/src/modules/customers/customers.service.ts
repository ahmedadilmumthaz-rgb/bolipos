import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { AccountingService } from "../accounting/accounting.service";
import { CreateCustomerDto } from "./dto/create-customer.dto";
import { UpdateCustomerDto } from "./dto/update-customer.dto";
import { ReceivePaymentDto } from "./dto/receive-payment.dto";

interface CreditTransactionQuery {
  from?: string;
  to?: string;
}

@Injectable()
export class CustomersService {
  constructor(
    private prisma: PrismaService,
    private accounting: AccountingService,
  ) {}

  async findAll(tenantId: string) {
    return this.prisma.customer.findMany({
      where: { tenantId },
      include: { group: { select: { id: true, name: true, discountPct: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async findAllPaginated(tenantId: string, search?: string, skip?: number, take?: number) {
    const where: any = { tenantId };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { phone: { contains: search } },
        { email: { contains: search, mode: "insensitive" } },
      ];
    }
    const [data, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        include: { group: { select: { id: true, name: true, discountPct: true } } },
        orderBy: { createdAt: "desc" },
        skip: skip ?? 0,
        take: take ?? 20,
      }),
      this.prisma.customer.count({ where }),
    ]);
    return { data, total };
  }

  async findOne(id: string, tenantId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
      include: { group: { select: { id: true, name: true, discountPct: true } }, tier: true },
    });
    if (!customer) throw new NotFoundException("Customer not found");
    return customer;
  }

  /** Normalize optional fields and validate the customer group belongs to the tenant. */
  private async normalizeCustomerData(tenantId: string, data: any) {
    const out: any = { ...data };
    for (const key of ["phone", "email", "address", "gstTin", "notes"]) {
      if (out[key] === "") out[key] = null;
    }
    if ("groupId" in out) {
      if (!out.groupId) {
        out.groupId = null;
      } else {
        const group = await this.prisma.customerGroup.findFirst({
          where: { id: out.groupId, tenantId },
          select: { id: true },
        });
        if (!group) throw new BadRequestException("Customer group not found");
      }
    }
    return out;
  }

  async create(tenantId: string, data: CreateCustomerDto) {
    const normalized = await this.normalizeCustomerData(tenantId, data);
    return this.prisma.customer.create({
      data: { ...normalized, tenantId },
    });
  }

  async update(id: string, tenantId: string, data: UpdateCustomerDto) {
    await this.findOne(id, tenantId);
    const normalized = await this.normalizeCustomerData(tenantId, data);
    return this.prisma.customer.update({ where: { id }, data: normalized });
  }

  async remove(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    return this.prisma.customer.delete({ where: { id } });
  }

  async receivePayment(tenantId: string, customerId: string, data: ReceivePaymentDto) {
    const customer = await this.findOne(customerId, tenantId);
    const amount = data.amount;
    const newBalance = Math.max(0, customer.outstandingBalance - amount);

    await this.prisma.$transaction(async (tx) => {
      await tx.customerPayment.create({
        data: {
          tenantId,
          customerId: customer.id,
          amount,
          paymentMethod: data.paymentMethod ?? "cash",
          note: data.note,
        },
      });
      await tx.customer.update({
        where: { id: customer.id },
        data: { outstandingBalance: newBalance },
      });
    });

    // Auto-post to accounting
    this.accounting.autoPostPayment(tenantId, customer.name, amount, data.paymentMethod ?? "cash").catch(() => {});

    return {
      id: customer.id,
      name: customer.name,
      outstandingBalance: newBalance,
      amountReceived: amount,
    };
  }

  async getStats(tenantId: string) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [totalCustomers, newThisMonth, allSales, groupDist] = await Promise.all([
      this.prisma.customer.count({ where: { tenantId } }),
      this.prisma.customer.count({ where: { tenantId, createdAt: { gte: monthStart } } }),
      this.prisma.sale.findMany({
        where: { tenantId, customerId: { not: null }, status: "completed" },
        select: { customerId: true, total: true, createdAt: true },
      }),
      this.prisma.customerGroup.findMany({
        where: { tenantId },
        select: { id: true, name: true, _count: { select: { customers: true } } },
      }),
    ]);

    const perCustomer: Record<string, { totalSpent: number; visitCount: number; lastVisit: Date }> = {};
    for (const sale of allSales) {
      if (!sale.customerId) continue;
      if (!perCustomer[sale.customerId]) {
        perCustomer[sale.customerId] = { totalSpent: 0, visitCount: 0, lastVisit: sale.createdAt };
      }
      perCustomer[sale.customerId].totalSpent += sale.total;
      perCustomer[sale.customerId].visitCount += 1;
      if (sale.createdAt > perCustomer[sale.customerId].lastVisit) {
        perCustomer[sale.customerId].lastVisit = sale.createdAt;
      }
    }

    const customerIds = Object.keys(perCustomer);
    const customers = customerIds.length > 0
      ? await this.prisma.customer.findMany({
          where: { id: { in: customerIds }, tenantId },
          select: { id: true, name: true, phone: true },
        })
      : [];
    const customerMap = new Map(customers.map((c) => [c.id, c]));

    const topCustomers = customerIds
      .map((id) => ({
        id,
        name: customerMap.get(id)?.name ?? "Unknown",
        phone: customerMap.get(id)?.phone ?? "",
        totalSpent: perCustomer[id].totalSpent,
        visitCount: perCustomer[id].visitCount,
        averageOrder: Math.round((perCustomer[id].totalSpent / perCustomer[id].visitCount) * 100) / 100,
        lastVisit: perCustomer[id].lastVisit,
      }))
      .sort((a, b) => b.totalSpent - a.totalSpent)
      .slice(0, 10);

    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const activeCustomers = customerIds.filter((id) => perCustomer[id].lastVisit >= thirtyDaysAgo).length;

    // Monthly new customer trend (last 6 months)
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const monthlyNewCustomers = await this.prisma.$queryRaw<
      { month: string; count: bigint }[]
    >`
      SELECT to_char("createdAt", 'YYYY-MM') as month, COUNT(*)::int as count
      FROM "Customer"
      WHERE "tenantId" = ${tenantId} AND "createdAt" >= ${sixMonthsAgo}
      GROUP BY month ORDER BY month ASC
    `;

    return {
      totalCustomers,
      newCustomersThisMonth: newThisMonth,
      activeCustomers,
      inactiveCustomers: totalCustomers - activeCustomers,
      topCustomers,
      customerGroups: groupDist.map((g) => ({ name: g.name, count: g._count.customers })),
      monthlyNewCustomers: monthlyNewCustomers.map((r: any) => ({ month: r.month, count: Number(r.count) })),
    };
  }

  async getCreditTransactions(id: string, tenantId: string, query: CreditTransactionQuery) {
    await this.findOne(id, tenantId);

    const saleWhere: any = {
      customerId: id,
      tenantId,
      paymentMethod: "credit",
    };
    const paymentWhere: any = {
      customerId: id,
      tenantId,
    };

    if (query.from || query.to) {
      const createdAt: any = {};
      if (query.from) createdAt.gte = new Date(query.from);
      if (query.to) createdAt.lte = new Date(query.to);
      saleWhere.createdAt = createdAt;
      paymentWhere.createdAt = createdAt;
    }

    const [sales, payments] = await Promise.all([
      this.prisma.sale.findMany({
        where: saleWhere,
        include: { items: true },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.customerPayment.findMany({
        where: paymentWhere,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    // Merge and sort by date descending
    const merged: any[] = [];
    for (const sale of sales) {
      merged.push({
        id: sale.id,
        date: sale.createdAt,
        type: "charge",
        total: sale.total,
        note: sale.note,
        items: sale.items.map((item) => ({
          name: item.productName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          totalPrice: item.totalPrice,
        })),
      });
    }
    for (const payment of payments) {
      merged.push({
        id: payment.id,
        date: payment.createdAt,
        type: "payment",
        total: -payment.amount,
        note: payment.note ?? `Payment via ${payment.paymentMethod}`,
        items: [],
      });
    }
    merged.sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());

    let runningBalance = 0;
    // Reverse to compute running balance chronologically, then re-reverse
    const chronological = [...merged].reverse();
    const balanceMap = new Map<string, number>();
    for (const t of chronological) {
      runningBalance += t.total;
      balanceMap.set(t.id, runningBalance);
    }
    for (const t of merged) {
      t.runningBalance = balanceMap.get(t.id);
    }

    return merged;
  }

  async getSales(id: string, tenantId: string, query: CreditTransactionQuery) {
    await this.findOne(id, tenantId);
    const where: any = { customerId: id, tenantId };
    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) where.createdAt.gte = new Date(query.from);
      if (query.to) where.createdAt.lte = new Date(query.to);
    }
    return this.prisma.sale.findMany({
      where,
      include: { items: true },
      orderBy: { createdAt: "desc" },
    });
  }
}
