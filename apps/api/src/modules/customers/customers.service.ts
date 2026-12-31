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

  /** Normalize optional fields and validate the customer group/tier belongs to the tenant. */
  private async normalizeCustomerData(tenantId: string, data: any) {
    const out: any = { ...data };
    for (const key of ["phone", "email", "address", "gstTin", "notes", "tags"]) {
      if (out[key] === "") out[key] = null;
    }
    if ("dateOfBirth" in out) {
      out.dateOfBirth = out.dateOfBirth ? new Date(out.dateOfBirth) : null;
      if (out.dateOfBirth && Number.isNaN(out.dateOfBirth.getTime())) {
        throw new BadRequestException("Invalid date of birth");
      }
    }
    if ("creditTermDays" in out && out.creditTermDays !== undefined && out.creditTermDays !== null) {
      const n = Number(out.creditTermDays);
      out.creditTermDays = Number.isFinite(n) && n >= 0 ? Math.round(n) : 30;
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
    if ("tierId" in out) {
      if (!out.tierId) {
        out.tierId = null;
      } else {
        const tier = await this.prisma.loyaltyTier.findFirst({
          where: { id: out.tierId, tenantId },
          select: { id: true },
        });
        if (!tier) throw new BadRequestException("Loyalty tier not found");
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

  // ─── Enhanced customer view: bills, ledger, margin and timeline ──────────

  private round2(n: number) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  private round4(n: number) {
    return Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;
  }

  private billNumber(saleId: string, index: number) {
    return `${index + 1}/${saleId.slice(-6).toUpperCase()}`;
  }

  /**
   * Build a customer's bills with FIFO payment allocation, per-line tax,
   * estimated cost/margin (from current product cost) and due dates.
   * Payment records are not stored per-invoice in the legacy model, so FIFO
   * allocation gives deterministic bill-level outstanding balances.
   */
  async getBills(id: string, tenantId: string) {
    const customer = await this.findOne(id, tenantId);
    const creditTermDays = Number((customer as any).creditTermDays ?? 30);
    const [sales, payments, outlets] = await Promise.all([
      this.prisma.sale.findMany({
        where: { customerId: id, tenantId, status: { not: "held" } },
        include: {
          items: {
            include: {
              product: {
                select: {
                  id: true, name: true, sku: true, barcode: true, costPrice: true,
                  unit: { select: { name: true } },
                },
              },
            },
          },
          user: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.customerPayment.findMany({
        where: { customerId: id, tenantId },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.outlet.findMany({ where: { tenantId }, select: { id: true, name: true } }),
    ]);
    const outletName = new Map(outlets.map((o) => [o.id, o.name]));

    const pool = payments.map((p) => ({
      id: p.id,
      amountRemaining: Number(p.amount) || 0,
      amount: Number(p.amount) || 0,
      paymentMethod: p.paymentMethod,
      note: p.note,
      createdAt: p.createdAt,
    }));

    const now = new Date();
    let billIndex = 0;
    const bills = sales.map((sale) => {
      const billNumber = this.billNumber(sale.id, billIndex++);
      const itemsTotal = sale.items.reduce((s, i) => s + (Number(i.totalPrice) || 0), 0) || 1;
      let allocatedTax = 0;
      const items = sale.items.map((item, idx) => {
        const product = (item as any).product;
        const unitScale = Number((item as any).unitScale) > 0 ? Number((item as any).unitScale) : 1;
        const quantity = Number(item.quantity) || 0;
        const unitPrice = Number(item.unitPrice) || 0;
        const totalPrice = Number(item.totalPrice) || 0;
        const lineTax = idx === sale.items.length - 1
          ? this.round2((Number(sale.tax) || 0) - allocatedTax)
          : this.round2((Number(sale.tax) || 0) * (totalPrice / itemsTotal));
        allocatedTax = this.round2(allocatedTax + lineTax);
        const baseCost = product?.costPrice != null ? Number(product.costPrice) : null;
        const unitCostPrice = baseCost != null ? this.round4(baseCost * unitScale) : null;
        const totalCostPrice = unitCostPrice != null ? this.round2(unitCostPrice * quantity) : null;
        const marginValue = totalCostPrice != null ? this.round2(totalPrice - totalCostPrice) : null;
        const marginPct = totalCostPrice != null && totalPrice > 0
          ? this.round2(((totalPrice - totalCostPrice) / totalPrice) * 100)
          : null;
        return {
          id: item.id,
          productId: item.productId,
          name: item.productName || product?.name || "Item",
          sku: product?.sku || null,
          barcode: product?.barcode || null,
          quantity,
          unitName: (item as any).unitName || product?.unit?.name || "pcs",
          unitScale,
          baseQuantity: this.round4(quantity * unitScale),
          unitPrice,
          salesPrice: unitPrice,
          unitCostPrice,
          totalCostPrice,
          totalPrice,
          totalTax: lineTax,
          marginValue,
          marginPct,
          modifiers: item.modifiers || null,
          note: item.note || null,
        };
      });
      const totalCost = items.reduce((s, i) => s + (i.totalCostPrice || 0), 0);
      const hasCost = items.some((i) => i.totalCostPrice != null);
      const total = Number(sale.total) || 0;
      const isCredit = sale.paymentMethod === "credit";
      const voided = ["voided", "refunded"].includes(sale.status);

      let paidAmount = 0;
      const appliedPayments: any[] = [];
      if (!voided) {
        if (isCredit) {
          let remaining = total;
          for (const p of pool) {
            if (remaining <= 0.005) break;
            if (p.amountRemaining <= 0.005) continue;
            const take = Math.min(remaining, p.amountRemaining);
            p.amountRemaining = this.round2(p.amountRemaining - take);
            remaining = this.round2(remaining - take);
            paidAmount = this.round2(paidAmount + take);
            appliedPayments.push({ id: p.id, amount: take, paymentMethod: p.paymentMethod, note: p.note, createdAt: p.createdAt });
          }
        } else {
          paidAmount = total;
        }
      }
      const outstanding = voided ? 0 : Math.max(0, this.round2(total - paidAmount));
      const paymentStatus = voided
        ? "void"
        : outstanding <= 0.005
          ? "paid"
          : paidAmount > 0.005
            ? "partial"
            : "unpaid";
      const dueDate = isCredit ? new Date(sale.createdAt.getTime() + creditTermDays * 86400000) : null;
      const daysUntilDue = dueDate ? Math.ceil((dueDate.getTime() - now.getTime()) / 86400000) : null;
      const settledAt = paymentStatus === "paid"
        ? (appliedPayments.length > 0 ? appliedPayments[appliedPayments.length - 1].createdAt : (isCredit ? null : sale.createdAt))
        : null;

      return {
        id: sale.id,
        saleId: sale.id,
        billNumber,
        receiptSlug: sale.receiptSlug,
        outletId: sale.outletId,
        outletName: sale.outletId ? (outletName.get(sale.outletId) || "Main") : "Main",
        type: "Sale",
        saleStatus: sale.status,
        paymentMethod: sale.paymentMethod,
        subtotal: Number(sale.subtotal) || 0,
        discount: Number(sale.discount) || 0,
        tax: Number(sale.tax) || 0,
        total,
        paidAmount,
        outstandingAmount: outstanding,
        paymentStatus,
        items,
        itemCount: items.length,
        totalCost: hasCost ? this.round2(totalCost) : null,
        grossProfit: hasCost ? this.round2(total - totalCost) : null,
        marginValue: hasCost ? this.round2(total - totalCost) : null,
        marginPct: hasCost && total > 0 ? this.round2(((total - totalCost) / total) * 100) : null,
        dueDate,
        daysUntilDue,
        isOverdue: !!(dueDate && paymentStatus !== "paid" && daysUntilDue != null && daysUntilDue < 0),
        createdAt: sale.createdAt,
        updatedAt: sale.updatedAt,
        createdBy: sale.user?.name || null,
        settledAt,
        lastUpdatedAt: appliedPayments.length > 0 ? appliedPayments[appliedPayments.length - 1].createdAt : sale.updatedAt,
        lastUpdatedBy: sale.user?.name || null,
        appliedPayments,
        tags: (customer as any).tags || null,
        notes: sale.note || null,
      };
    });

    const billsDesc = [...bills].reverse();
    const totalSpent = this.round2(bills.filter((b) => b.saleStatus !== "voided" && b.saleStatus !== "refunded").reduce((s, b) => s + b.total, 0));
    const totalOutstanding = this.round2(bills.reduce((s, b) => s + b.outstandingAmount, 0));
    const lastSale = sales.length ? sales[sales.length - 1] : null;
    const lastPayment = payments.length ? payments[payments.length - 1] : null;
    const lastActivityAt = [lastSale?.updatedAt || lastSale?.createdAt || null, lastPayment?.createdAt || null]
      .filter(Boolean)
      .sort((a: any, b: any) => new Date(b).getTime() - new Date(a).getTime())[0] || null;
    const lastActivityBy = lastActivityAt && lastSale && lastPayment
      ? (new Date(lastSale.updatedAt || lastSale.createdAt).getTime() >= new Date(lastPayment.createdAt).getTime() ? lastSale.user?.name : null)
      : lastSale?.user?.name || null;

    const summary = {
      totalBills: bills.length,
      totalSpent,
      totalOutstanding,
      accountOutstanding: Number(customer.outstandingBalance) || 0,
      creditLimit: Number(customer.creditLimit) || 0,
      creditTermDays,
      availableCredit: Math.max(0, this.round2((Number(customer.creditLimit) || 0) - (Number(customer.outstandingBalance) || 0))),
      priceLevel: (customer as any).group?.name || "Standard",
      customerGroup: (customer as any).group || null,
      loyaltyProgram: (customer as any).tier?.name || null,
      loyaltyPoints: customer.loyaltyPoints ?? 0,
      customerCode: `Customer/${id.slice(-6).toUpperCase()}`,
      lastVisit: lastSale?.createdAt || null,
      lastActivityAt,
      lastActivityBy,
      unpaidBills: bills.filter((b) => b.outstandingAmount > 0.005).length,
      overdueBills: bills.filter((b) => b.isOverdue).length,
    };
    return { customer, summary, bills: billsDesc, payments };
  }

  async getTimeline(id: string, tenantId: string) {
    const customer = await this.findOne(id, tenantId);
    const [sales, payments, loyalty, tierHistory] = await Promise.all([
      this.prisma.sale.findMany({
        where: { customerId: id, tenantId },
        include: { items: { select: { id: true } }, user: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.customerPayment.findMany({ where: { customerId: id, tenantId }, orderBy: { createdAt: "asc" } }),
      this.prisma.loyaltyTransaction.findMany({ where: { customerId: id, tenantId }, orderBy: { createdAt: "asc" } }),
      this.prisma.loyaltyTierHistory.findMany({ where: { customerId: id, tenantId }, orderBy: { createdAt: "asc" } }),
    ]);
    const events: any[] = [];
    events.push({
      id: `created-${customer.id}`, type: "customer", title: "Customer created",
      description: customer.phone ? `Phone ${customer.phone}` : customer.email || null,
      createdAt: customer.createdAt, userName: null, amount: null,
    });
    let idx = 0;
    for (const sale of sales) {
      if (sale.status === "held") continue;
      const billNumber = this.billNumber(sale.id, idx++);
      events.push({
        id: `sale-${sale.id}`, type: "sale", title: `Sale ${billNumber}`,
        description: `${sale.items.length} item(s) · ${String(sale.paymentMethod || "cash").replace(/_/g, " ")} · ${sale.status}`,
        createdAt: sale.createdAt, userName: sale.user?.name || null, amount: Number(sale.total) || 0,
      });
    }
    for (const p of payments) {
      events.push({
        id: `payment-${p.id}`, type: "payment", title: "Payment received",
        description: `${String(p.paymentMethod || "cash").replace(/_/g, " ")}${p.note ? ` · ${p.note}` : ""}`,
        createdAt: p.createdAt, userName: null, amount: -Number(p.amount || 0),
      });
    }
    for (const t of loyalty) {
      events.push({
        id: `loyalty-${t.id}`, type: "loyalty", title: `Loyalty ${t.type === "redeem" ? "redeemed" : "earned"}`,
        description: `${t.points > 0 ? "+" : ""}${t.points} points${t.description ? ` · ${t.description}` : ""} · balance ${t.balanceAfter}`,
        createdAt: t.createdAt, userName: null, amount: null,
      });
    }
    for (const h of tierHistory) {
      events.push({
        id: `tier-${h.id}`, type: "tier", title: "Loyalty tier changed",
        description: `${h.fromTierName || "—"} → ${h.toTierName || "—"}${h.reason ? ` · ${h.reason}` : ""}`,
        createdAt: h.createdAt, userName: null, amount: null,
      });
    }
    return events.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async getProfile(id: string, tenantId: string) {
    const data = await this.getBills(id, tenantId);
    const [timeline, creditTransactions] = await Promise.all([
      this.getTimeline(id, tenantId),
      this.getCreditTransactions(id, tenantId, {}),
    ]);
    return { ...data, timeline, creditTransactions };
  }
}
