import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { CreateAccountDto } from "./dto/create-account.dto";
import { UpdateAccountDto } from "./dto/update-account.dto";
import { CreateJournalEntryDto, JournalLineDto } from "./dto/create-journal-entry.dto";

@Injectable()
export class AccountingService {
  constructor(private prisma: PrismaService) {}

  async autoPostSale(tenantId: string, sale: any) {
    const accountCode = sale.paymentMethod === "credit" ? "1300" : "1100";
    const [debitAccount, revenueAccount] = await Promise.all([
      this.prisma.account.findFirst({
        where: { tenantId, code: accountCode, isActive: true },
      }),
      this.prisma.account.findFirst({
        where: { tenantId, code: "4100", isActive: true },
      }),
    ]);
    if (!debitAccount || !revenueAccount) return;

    const label =
      sale.paymentMethod === "credit"
        ? "Charge to customer account"
        : `Payment via ${sale.paymentMethod}`;

    try {
      await this.prisma.journalEntry.create({
        data: {
          tenantId,
          date: new Date(),
          description: `Sale ${sale.id?.slice(0, 8)}`,
          reference: `SALE-${sale.id?.slice(0, 8)}`,
          approved: true,
          lines: {
            create: [
              {
                accountId: debitAccount.id,
                debit: sale.total,
                description: label,
              },
              {
                accountId: revenueAccount.id,
                credit: sale.total,
                description: "Sales revenue",
              },
            ],
          },
        },
      });
    } catch {
      // Silently skip if auto-posting fails (e.g. duplicate)
    }
  }

  async autoPostPayment(tenantId: string, customerName: string, amount: number, paymentMethod: string) {
    const [cashAccount, arAccount] = await Promise.all([
      this.prisma.account.findFirst({
        where: { tenantId, code: "1100", isActive: true },
      }),
      this.prisma.account.findFirst({
        where: { tenantId, code: "1300", isActive: true },
      }),
    ]);
    if (!cashAccount || !arAccount) return;

    try {
      await this.prisma.journalEntry.create({
        data: {
          tenantId,
          date: new Date(),
          description: `Payment received from ${customerName}`,
          reference: `PAY-${Date.now().toString(36).toUpperCase()}`,
          approved: true,
          lines: {
            create: [
              {
                accountId: cashAccount.id,
                debit: amount,
                description: `Payment via ${paymentMethod}`,
              },
              {
                accountId: arAccount.id,
                credit: amount,
                description: `Customer payment - ${customerName}`,
              },
            ],
          },
        },
      });
    } catch {
      // Silently skip if auto-posting fails
    }
  }

  async autoPostRefund(tenantId: string, sale: any) {
    const accountCode = sale.paymentMethod === "credit" ? "1300" : "1100";
    const [debitAccount, revenueAccount] = await Promise.all([
      this.prisma.account.findFirst({
        where: { tenantId, code: accountCode, isActive: true },
      }),
      this.prisma.account.findFirst({
        where: { tenantId, code: "4100", isActive: true },
      }),
    ]);
    if (!debitAccount || !revenueAccount) return;

    try {
      await this.prisma.journalEntry.create({
        data: {
          tenantId,
          date: new Date(),
          description: `Refund for sale ${sale.id?.slice(0, 8)}`,
          reference: `RFND-${sale.id?.slice(0, 8).toUpperCase()}`,
          approved: true,
          lines: {
            create: [
              {
                accountId: revenueAccount.id,
                debit: sale.total,
                description: "Sales refund / reversal",
              },
              {
                accountId: debitAccount.id,
                credit: sale.total,
                description: `Refund via ${sale.paymentMethod}`,
              },
            ],
          },
        },
      });
    } catch {
      // Silently skip if auto-posting fails
    }
  }

  async autoPostExpense(tenantId: string, expenseId: string, category: string, amount: number, description?: string) {
    const categoryToAccount: Record<string, string> = {
      rent: "5300", utilities: "5300", salary: "5200", wages: "5200",
      marketing: "5500", advertising: "5500", food: "5400", beverage: "5400",
      cogs: "5100", "cost of goods": "5100", other: "5600",
    };
    const accountCode = Object.entries(categoryToAccount).find(([key]) =>
      category.toLowerCase().includes(key)
    )?.[1] ?? "5600";

    const [expenseAccount, cashAccount] = await Promise.all([
      this.prisma.account.findFirst({ where: { tenantId, code: accountCode, isActive: true } }),
      this.prisma.account.findFirst({ where: { tenantId, code: "1100", isActive: true } }),
    ]);
    if (!expenseAccount || !cashAccount) return;

    try {
      await this.prisma.journalEntry.create({
        data: {
          tenantId, date: new Date(),
          description: `Expense: ${description || category}`,
          reference: `EXP-${expenseId.slice(0, 8).toUpperCase()}`,
          approved: true,
          lines: {
            create: [
              { accountId: expenseAccount.id, debit: amount, description: category },
              { accountId: cashAccount.id, credit: amount, description: `Payment for ${category}` },
            ],
          },
        },
      });
    } catch {
      // Silently skip if auto-posting fails
    }
  }

  async autoReverseExpense(tenantId: string, expenseId: string) {
    const ref = `EXP-${expenseId.slice(0, 8).toUpperCase()}`;
    const entry = await this.prisma.journalEntry.findFirst({
      where: { tenantId, reference: ref },
      include: { lines: true },
    });
    if (!entry) return;
    try {
      const lines = entry.lines.map((l) => ({
        accountId: l.accountId,
        debit: l.credit,
        credit: l.debit,
        description: `Reversal: ${l.description}`,
      }));
      await this.prisma.journalEntry.create({
        data: {
          tenantId, date: new Date(),
          description: `Reversal: ${entry.description}`,
          reference: `REV-${expenseId.slice(0, 8).toUpperCase()}`,
          approved: true,
          lines: { create: lines },
        },
      });
    } catch {
      // Silently skip
    }
  }

  async findAllAccounts(tenantId: string) {
    const accounts = await this.prisma.account.findMany({
      where: { tenantId },
      orderBy: { code: "asc" },
    });
    return this.buildTree(accounts);
  }

  private buildTree(accounts: any[]) {
    const map = new Map<string, any>();
    const roots: any[] = [];
    for (const a of accounts) {
      map.set(a.id, { ...a, children: [] });
    }
    for (const a of accounts) {
      const node = map.get(a.id);
      if (a.parentId && map.has(a.parentId)) {
        map.get(a.parentId).children.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }

  async createAccount(tenantId: string, data: CreateAccountDto) {
    if (data.parentId) {
      const parent = await this.prisma.account.findFirst({
        where: { id: data.parentId, tenantId },
      });
      if (!parent) throw new NotFoundException("Parent account not found");
    }
    return this.prisma.account.create({
      data: { ...data, tenantId },
    });
  }

  async updateAccount(id: string, tenantId: string, data: UpdateAccountDto) {
    const account = await this.prisma.account.findFirst({
      where: { id, tenantId },
    });
    if (!account) throw new NotFoundException("Account not found");
    return this.prisma.account.update({ where: { id }, data });
  }

  async removeAccount(id: string, tenantId: string) {
    const account = await this.prisma.account.findFirst({
      where: { id, tenantId },
    });
    if (!account) throw new NotFoundException("Account not found");
    const children = await this.prisma.account.count({
      where: { parentId: id },
    });
    if (children > 0)
      throw new BadRequestException(
        "Cannot delete account with sub-accounts"
      );
    return this.prisma.account.delete({ where: { id } });
  }

  async findAllEntries(tenantId: string) {
    return this.prisma.journalEntry.findMany({
      where: { tenantId },
      include: {
        lines: {
          include: { account: { select: { code: true, name: true } } },
        },
      },
      orderBy: { date: "desc" },
      take: 100,
    });
  }

  async createEntry(tenantId: string, data: CreateJournalEntryDto) {
    const { lines, ...entryData } = data;
    if (!lines || lines.length < 2)
      throw new BadRequestException("Entry must have at least 2 lines");

    const totalDebit = lines.reduce(
      (s: number, l: JournalLineDto) => s + (l.debit || 0),
      0
    );
    const totalCredit = lines.reduce(
      (s: number, l: JournalLineDto) => s + (l.credit || 0),
      0
    );
    if (Math.abs(totalDebit - totalCredit) > 0.01)
      throw new BadRequestException("Debits must equal credits");

    return this.prisma.journalEntry.create({
      data: {
        date: entryData.date ? new Date(entryData.date) : new Date(),
        description: entryData.description ?? "",
        reference: entryData.reference ?? "",
        tenantId,
        lines: {
          create: lines.map((l: JournalLineDto) => ({
            accountId: l.accountId,
            description: l.description,
            debit: l.debit || 0,
            credit: l.credit || 0,
          })),
        },
      },
      include: {
        lines: {
          include: { account: { select: { code: true, name: true } } },
        },
      },
    });
  }

  async incomeStatement(tenantId: string, from?: string, to?: string) {
    const dateFilter: any = { tenantId };
    if (from || to) {
      dateFilter.date = {};
      if (from) dateFilter.date.gte = new Date(from);
      if (to) dateFilter.date.lte = new Date(to);
    }

    const incomeAccounts = await this.prisma.account.findMany({
      where: { tenantId, type: "income", isActive: true },
    });
    const expenseAccounts = await this.prisma.account.findMany({
      where: { tenantId, type: "expense", isActive: true },
    });

    const incomeMap = new Map<string, number>();
    const expenseMap = new Map<string, number>();

    for (const acc of incomeAccounts) incomeMap.set(acc.id, 0);
    for (const acc of expenseAccounts) expenseMap.set(acc.id, 0);

    const entries = await this.prisma.journalEntry.findMany({
      where: dateFilter,
      include: { lines: true },
    });

    for (const entry of entries) {
      for (const line of entry.lines) {
        if (incomeMap.has(line.accountId)) {
          incomeMap.set(line.accountId, incomeMap.get(line.accountId)! + line.credit);
        }
        if (expenseMap.has(line.accountId)) {
          expenseMap.set(line.accountId, expenseMap.get(line.accountId)! + line.debit);
        }
      }
    }

    const income = incomeAccounts.map((a) => ({
      account: a,
      amount: incomeMap.get(a.id) || 0,
    }));
    const expenses = expenseAccounts.map((a) => ({
      account: a,
      amount: expenseMap.get(a.id) || 0,
    }));
    const totalIncome = income.reduce((s, i) => s + i.amount, 0);
    const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);

    return {
      income,
      expenses,
      totalIncome,
      totalExpenses,
      netProfit: totalIncome - totalExpenses,
    };
  }

  async balanceSheet(tenantId: string) {
    const assetAccounts = await this.prisma.account.findMany({
      where: { tenantId, type: "asset", isActive: true },
    });
    const liabilityAccounts = await this.prisma.account.findMany({
      where: { tenantId, type: "liability", isActive: true },
    });
    const equityAccounts = await this.prisma.account.findMany({
      where: { tenantId, type: "equity", isActive: true },
    });

    const assetMap = new Map<string, number>();
    const liabilityMap = new Map<string, number>();
    const equityMap = new Map<string, number>();

    for (const a of assetAccounts) assetMap.set(a.id, 0);
    for (const a of liabilityAccounts) liabilityMap.set(a.id, 0);
    for (const a of equityAccounts) equityMap.set(a.id, 0);

    const allEntries = await this.prisma.journalEntry.findMany({
      include: { lines: true },
    });

    for (const entry of allEntries) {
      for (const line of entry.lines) {
        if (assetMap.has(line.accountId)) {
          assetMap.set(line.accountId, assetMap.get(line.accountId)! + line.debit - line.credit);
        }
        if (liabilityMap.has(line.accountId)) {
          liabilityMap.set(line.accountId, liabilityMap.get(line.accountId)! + line.credit - line.debit);
        }
        if (equityMap.has(line.accountId)) {
          equityMap.set(line.accountId, equityMap.get(line.accountId)! + line.credit - line.debit);
        }
      }
    }

    const assets = assetAccounts.map((a) => ({
      account: a,
      balance: assetMap.get(a.id) || 0,
    }));
    const liabilities = liabilityAccounts.map((a) => ({
      account: a,
      balance: liabilityMap.get(a.id) || 0,
    }));
    const equity = equityAccounts.map((a) => ({
      account: a,
      balance: equityMap.get(a.id) || 0,
    }));

    const totalAssets = assets.reduce((s, a) => s + a.balance, 0);
    const totalLiabilities = liabilities.reduce((s, l) => s + l.balance, 0);
    const totalEquity = equity.reduce((s, e) => s + e.balance, 0);

    return {
      assets,
      liabilities,
      equity,
      totalAssets,
      totalLiabilities,
      totalEquity,
    };
  }

  async cashFlow(tenantId: string, from?: string, to?: string) {
    const dateFilter: any = { tenantId };
    if (from || to) {
      dateFilter.date = {};
      if (from) dateFilter.date.gte = new Date(from);
      if (to) dateFilter.date.lte = new Date(to);
    }

    const entries = await this.prisma.journalEntry.findMany({
      where: dateFilter,
      include: { lines: { include: { account: { select: { code: true, name: true, type: true } } } } },
      orderBy: { date: "asc" },
    });

    const inflows: { date: Date; description: string; amount: number; category: string }[] = [];
    const outflows: { date: Date; description: string; amount: number; category: string }[] = [];

    for (const entry of entries) {
      for (const line of entry.lines) {
        const type = line.account.type;
        if (type === "income" && line.credit > 0) {
          inflows.push({ date: entry.date, description: entry.description, amount: line.credit, category: line.account.name });
        }
        if (type === "expense" && line.debit > 0) {
          outflows.push({ date: entry.date, description: entry.description, amount: line.debit, category: line.account.name });
        }
      }
    }

    const days = new Map<string, { inflow: number; outflow: number }>();
    for (const i of inflows) {
      const key = i.date.toISOString().slice(0, 10);
      const d = days.get(key) || { inflow: 0, outflow: 0 };
      d.inflow += i.amount;
      days.set(key, d);
    }
    for (const o of outflows) {
      const key = o.date.toISOString().slice(0, 10);
      const d = days.get(key) || { inflow: 0, outflow: 0 };
      d.outflow += o.amount;
      days.set(key, d);
    }

    return {
      inflows,
      outflows,
      daily: Array.from(days.entries()).map(([date, v]) => ({ date, ...v, net: v.inflow - v.outflow })),
      totalInflow: inflows.reduce((s, i) => s + i.amount, 0),
      totalOutflow: outflows.reduce((s, o) => s + o.amount, 0),
    };
  }
}
