import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { AccountingService } from "../accounting/accounting.service";

@Injectable()
export class ExpensesService {
  constructor(
    private prisma: PrismaService,
    private accounting: AccountingService,
  ) {}

  async findAll(tenantId: string, outletId?: string, category?: string, from?: string, to?: string) {
    const where: any = { tenantId, ...(outletId ? { outletId } : {}) };
    if (category) where.category = category;
    if (from || to) {
      where.date = {};
      if (from) where.date.gte = new Date(from);
      if (to) where.date.lte = new Date(to);
    }
    return this.prisma.expense.findMany({
      where,
      orderBy: { date: "desc" },
    });
  }

  async findOne(id: string, tenantId: string) {
    const expense = await this.prisma.expense.findFirst({ where: { id, tenantId } });
    if (!expense) throw new NotFoundException("Expense not found");
    return expense;
  }

  async create(tenantId: string, data: { category: string; amount: number; gstAmount?: number; date?: string; description?: string; notes?: string; outletId?: string }) {
    const expense = await this.prisma.expense.create({
      data: {
        tenantId,
        outletId: data.outletId,
        category: data.category,
        amount: data.amount,
        gstAmount: data.gstAmount ?? 0,
        date: data.date ? new Date(data.date) : new Date(),
        description: data.description,
        notes: data.notes,
      },
    });
    this.accounting.autoPostExpense(tenantId, expense.id, expense.category, expense.amount, expense.description ?? undefined).catch(() => {});
    return expense;
  }

  async update(id: string, tenantId: string, data: { category?: string; amount?: number; gstAmount?: number; date?: string; description?: string; notes?: string }) {
    await this.findOne(id, tenantId);
    const updateData: any = {};
    if (data.category !== undefined) updateData.category = data.category;
    if (data.amount !== undefined) updateData.amount = data.amount;
    if (data.gstAmount !== undefined) updateData.gstAmount = data.gstAmount;
    if (data.date !== undefined) updateData.date = new Date(data.date);
    if (data.description !== undefined) updateData.description = data.description;
    if (data.notes !== undefined) updateData.notes = data.notes;
    return this.prisma.expense.update({ where: { id }, data: updateData });
  }

  async remove(id: string, tenantId: string) {
    const expense = await this.findOne(id, tenantId);
    this.accounting.autoReverseExpense(tenantId, expense.id).catch(() => {});
    return this.prisma.expense.delete({ where: { id } });
  }

  async getSummary(tenantId: string, outletId?: string, from?: string, to?: string) {
    const where: any = { tenantId };
    if (from || to) {
      where.date = {};
      if (from) where.date.gte = new Date(from);
      if (to) where.date.lte = new Date(to);
    }
    const expenses = await this.prisma.expense.findMany({ where });
    const total = expenses.reduce((s, e) => s + e.amount, 0);
    const totalGst = expenses.reduce((s, e) => s + e.gstAmount, 0);
    const byCategory: Record<string, number> = {};
    for (const e of expenses) {
      byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
    }
    return { total, totalGst, count: expenses.length, byCategory };
  }
}
