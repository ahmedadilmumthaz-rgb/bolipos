import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { getSettingsForContext } from "../../common/outlet.util";
import { ExcelExportService } from "../../common/excel-export.service";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function confidenceOf(n: number): number {
  if (n <= 0) return 0;
  if (n < 10) return Math.min(40, 30 + n);
  if (n < 50) return Math.min(70, 50 + Math.round((n - 10) / 2));
  if (n < 200) return Math.min(85, 70 + Math.round((n - 50) / 10));
  return 95;
}

function priorityOf(impact: "low" | "medium" | "high", severity: "positive" | "neutral" | "warning", confidence: number, extra: number): number {
  const IMPACT = { high: 40, medium: 25, low: 10 } as const;
  const SEV = { warning: 25, positive: 15, neutral: 10 } as const;
  return Math.min(100, IMPACT[impact] + SEV[severity] + Math.round(confidence / 10) + extra);
}

function daysSince(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 86400000));
}

function money(n: number): string {
  const v = Math.round(n);
  return `MVR ${v.toLocaleString("en-US")}`;
}

@Injectable()
export class FixedAssetsService {
  constructor(private prisma: PrismaService, private excel: ExcelExportService) {}

  // ── Categories ──────────────────────────────────────────

  async findAllCategories(tenantId: string) {
    return this.prisma.assetCategory.findMany({ where: { tenantId }, orderBy: { code: "asc" } });
  }

  async createCategory(tenantId: string, data: any) {
    return this.prisma.assetCategory.create({ data: { ...data, tenantId } });
  }

  async updateCategory(id: string, tenantId: string, data: any) {
    const cat = await this.prisma.assetCategory.findFirst({ where: { id, tenantId } });
    if (!cat) throw new NotFoundException("Category not found");
    return this.prisma.assetCategory.update({ where: { id }, data });
  }

  async deleteCategory(id: string, tenantId: string) {
    const cat = await this.prisma.assetCategory.findFirst({ where: { id, tenantId } });
    if (!cat) throw new NotFoundException("Category not found");
    const count = await this.prisma.fixedAsset.count({ where: { categoryId: id } });
    if (count > 0) throw new BadRequestException("Cannot delete category with assets");
    return this.prisma.assetCategory.delete({ where: { id } });
  }

  // ── Fixed Assets ────────────────────────────────────────

  async findAll(tenantId: string, search?: string, status?: string, categoryId?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;
    if (categoryId) where.categoryId = categoryId;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { assetCode: { contains: search } },
        { assetTag: { contains: search } },
      ];
    }
    return this.prisma.fixedAsset.findMany({
      where,
      include: { category: { select: { id: true, name: true, code: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOne(id: string, tenantId: string) {
    const asset = await this.prisma.fixedAsset.findFirst({
      where: { id, tenantId },
      include: {
        category: { select: { id: true, name: true, code: true, miraAssetClass: true, capitalAllowanceRate: true } },
        documents: { orderBy: { createdAt: "desc" } },
        allowances: { orderBy: { taxYear: "desc" } },
        depreciationHistory: { orderBy: { periodDate: "desc" } },
        transfers: { orderBy: { transferDate: "desc" } },
        maintenances: { orderBy: { serviceDate: "desc" } },
      },
    });
    if (!asset) throw new NotFoundException("Asset not found");
    return asset;
  }

  async generateAssetCode(tenantId: string, outletId?: string | null): Promise<string> {
    const settings = await getSettingsForContext(this.prisma, tenantId, outletId);
    const prefix = settings?.assetPrefix || "AST";
    const nextNum = settings?.assetNextNumber ?? (await this.prisma.fixedAsset.count({ where: { tenantId } }) + 1);
    const year = new Date().getFullYear();
    const code = `${prefix}-${year}-${String(nextNum).padStart(5, "0")}`;

    // Increment next number
    const data = { assetNextNumber: { increment: 1 } };
    if (outletId) {
      await this.prisma.outletSettings.update({ where: { outletId }, data }).catch(() => {});
    } else if (settings) {
      await this.prisma.tenantSettings.update({ where: { tenantId }, data });
    }

    return code;
  }

  async create(tenantId: string, data: any, outletId?: string | null) {
    const assetCode = await this.generateAssetCode(tenantId, outletId);
    const cost = data.cost || 0;
    const salvageValue = data.salvageValue || 0;
    const accountingNetBookValue = cost - salvageValue;

    let taxWrittenDownValue = cost;
    let status = "active";
    if (data.lowValueImmediateDeduction) {
      taxWrittenDownValue = 0;
      status = "fully_expensed";
    }

    const asset = await this.prisma.fixedAsset.create({
      data: {
        ...data,
        tenantId,
        assetCode,
        status,
        accountingNetBookValue,
        taxWrittenDownValue,
        accountingAccumulatedDepreciation: 0,
        taxCapitalAllowanceClaimed: 0,
      },
      include: { category: { select: { id: true, name: true, code: true } } },
    });

    // Auto-post journal entry for low-value immediate deduction
    if (data.lowValueImmediateDeduction && cost > 0) {
      const [depExpenseAccount, fixedAssetAccount] = await Promise.all([
        this.prisma.account.findFirst({ where: { tenantId, code: "5700", isActive: true } }),
        this.prisma.account.findFirst({ where: { tenantId, code: "1500", isActive: true } }),
      ]);
      if (depExpenseAccount && fixedAssetAccount) {
        await this.prisma.journalEntry.create({
          data: {
            tenantId, date: new Date(),
            description: `Immediate deduction — ${data.name} (${assetCode})`,
            reference: `LVA-${assetCode}`,
            approved: true,
            lines: {
              create: [
                { accountId: depExpenseAccount.id, debit: cost, description: `Low-value asset written off: ${data.name}` },
                { accountId: fixedAssetAccount.id, credit: cost, description: `Asset cost written off: ${data.name}` },
              ],
            },
          },
        }).catch(() => {});
      }
    }

    return asset;
  }

  async update(id: string, tenantId: string, data: any) {
    await this.findOne(id, tenantId);
    const updateData: any = {};
    for (const key of Object.keys(data)) {
      if (data[key] !== undefined) updateData[key] = data[key];
    }
    if (updateData.cost !== undefined || updateData.salvageValue !== undefined) {
      const asset = await this.prisma.fixedAsset.findUnique({ where: { id } });
      const cost = updateData.cost ?? asset!.cost;
      const salvage = updateData.salvageValue ?? asset!.salvageValue;
      updateData.accountingNetBookValue = cost - salvage - (asset?.accountingAccumulatedDepreciation ?? 0);
    }
    return this.prisma.fixedAsset.update({
      where: { id },
      data: updateData,
      include: { category: { select: { id: true, name: true, code: true } } },
    });
  }

  async remove(id: string, tenantId: string) {
    const asset = await this.findOne(id, tenantId);
    const historyCount = await this.prisma.assetDepreciationHistory.count({ where: { assetId: id } });
    if (historyCount > 0) throw new BadRequestException("Cannot delete asset with depreciation history");
    return this.prisma.fixedAsset.delete({ where: { id } });
  }

  // ── Documents ───────────────────────────────────────────

  async addDocument(assetId: string, tenantId: string, data: { fileName: string; fileUrl: string; documentType: string }) {
    await this.findOne(assetId, tenantId);
    return this.prisma.assetDocument.create({ data: { ...data, assetId } });
  }

  async removeDocument(id: string, assetId: string, tenantId: string) {
    await this.findOne(assetId, tenantId);
    return this.prisma.assetDocument.delete({ where: { id } });
  }

  // ── Depreciation ────────────────────────────────────────

  async depreciate(assetId: string, tenantId: string) {
    const asset = await this.findOne(assetId, tenantId);
    if (asset.status !== "active") throw new BadRequestException("Only active assets can be depreciated");

    const now = new Date();
    const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const existing = await this.prisma.assetDepreciationHistory.findUnique({
      where: { assetId_periodDate: { assetId, periodDate: periodStart } },
    });
    if (existing) throw new BadRequestException("Depreciation already recorded for this period");

    let monthlyAmount: number;
    if (asset.depreciationMethod === "declining") {
      const annualRate = 2 / asset.usefulLifeYears;
      monthlyAmount = (asset.accountingNetBookValue > 0 ? asset.accountingNetBookValue : asset.cost) * annualRate / 12;
    } else {
      monthlyAmount = (asset.cost - asset.salvageValue) / asset.usefulLifeYears / 12;
    }
    if (monthlyAmount <= 0) throw new BadRequestException("Asset is fully depreciated");

    const newAccumDep = asset.accountingAccumulatedDepreciation + monthlyAmount;
    const newNBV = Math.max(0, asset.cost - asset.salvageValue - newAccumDep);

    // Auto-post journal entry
    const [depExpenseAccount, accumDepAccount] = await Promise.all([
      this.prisma.account.findFirst({ where: { tenantId, code: "5700", isActive: true } }),
      this.prisma.account.findFirst({ where: { tenantId, code: "1501", isActive: true } }),
    ]);

    await this.prisma.$transaction(async (tx) => {
      const history = await tx.assetDepreciationHistory.create({
        data: { assetId, periodDate: periodStart, amount: monthlyAmount },
      });

      await tx.fixedAsset.update({
        where: { id: assetId },
        data: {
          accountingAccumulatedDepreciation: newAccumDep,
          accountingNetBookValue: newNBV,
        },
      });

      if (depExpenseAccount && accumDepAccount) {
        const entry = await tx.journalEntry.create({
          data: {
            tenantId, date: now,
            description: `Depreciation — ${asset.name} (${asset.assetCode})`,
            reference: `DEP-${asset.assetCode}-${periodStart.toISOString().slice(0, 7)}`,
            approved: true,
            lines: {
              create: [
                { accountId: depExpenseAccount.id, debit: monthlyAmount, description: `Depreciation: ${asset.name}` },
                { accountId: accumDepAccount.id, credit: monthlyAmount, description: `Accumulated depreciation: ${asset.name}` },
              ],
            },
          },
        });
        await tx.assetDepreciationHistory.update({
          where: { id: history.id },
          data: { journalEntryId: entry.id },
        });
      }
    });

    return this.findOne(assetId, tenantId);
  }

  async batchDepreciate(tenantId: string) {
    const assets = await this.prisma.fixedAsset.findMany({
      where: { tenantId, status: "active", accountingNetBookValue: { gt: 0 } },
    });

    const results = { processed: 0, skipped: 0, errors: 0 };
    for (const asset of assets) {
      try {
        await this.depreciate(asset.id, tenantId);
        results.processed++;
      } catch (err: any) {
        if (err.message?.includes("already recorded")) results.skipped++;
        else results.errors++;
      }
    }
    return results;
  }

  // ── Capital Allowance ────────────────────────────────────

  async generateCapitalAllowance(assetId: string, tenantId: string, taxYear: number) {
    const asset = await this.findOne(assetId, tenantId);
    if (asset.status === "disposed") throw new BadRequestException("Cannot generate allowance for disposed asset");
    if (!asset.capitalAllowanceRate || asset.capitalAllowanceRate <= 0) throw new BadRequestException("Capital allowance rate not set");

    const existing = await this.prisma.assetCapitalAllowance.findUnique({
      where: { assetId_taxYear: { assetId, taxYear } },
    });
    if (existing) throw new BadRequestException("Allowance already exists for this tax year");

    const previousAllowance = await this.prisma.assetCapitalAllowance.findFirst({
      where: { assetId },
      orderBy: { taxYear: "desc" },
    });

    const openingValue = previousAllowance ? previousAllowance.closingValue : (asset.taxWrittenDownValue ?? asset.cost);
    const allowanceAmount = openingValue * (asset.capitalAllowanceRate / 100);
    const closingValue = openingValue - allowanceAmount;

    const allowance = await this.prisma.assetCapitalAllowance.create({
      data: { assetId, taxYear, openingValue, allowanceRate: asset.capitalAllowanceRate, allowanceAmount, closingValue },
    });

    await this.prisma.fixedAsset.update({
      where: { id: assetId },
      data: {
        taxWrittenDownValue: closingValue,
        taxCapitalAllowanceClaimed: { increment: allowanceAmount },
      },
    });

    return allowance;
  }

  async batchGenerateAllowance(tenantId: string, taxYear: number) {
    const assets = await this.prisma.fixedAsset.findMany({
      where: { tenantId, status: "active", capitalAllowanceRate: { gt: 0 } },
    });
    const results = { processed: 0, skipped: 0, errors: 0 };
    for (const asset of assets) {
      try {
        await this.generateCapitalAllowance(asset.id, tenantId, taxYear);
        results.processed++;
      } catch (err: any) {
        if (err.message?.includes("already exists")) results.skipped++;
        else results.errors++;
      }
    }
    return results;
  }

  // ── Disposal ─────────────────────────────────────────────

  async dispose(assetId: string, tenantId: string, data: {
    disposalDate: string; disposalReason: string; disposalValue: number;
    disposalReference?: string; approvedBy?: string;
  }) {
    const asset = await this.findOne(assetId, tenantId);
    if (asset.status !== "active") throw new BadRequestException("Only active assets can be disposed");

    const proceeds = data.disposalValue || 0;
    const nbv = asset.accountingNetBookValue;
    const gainLoss = proceeds - nbv;

    // MIRA balancing adjustment
    const taxWdv = asset.taxWrittenDownValue ?? asset.cost;
    let balancingAllowance = 0;
    let balancingCharge = 0;
    if (proceeds < taxWdv) {
      balancingAllowance = taxWdv - proceeds; // deductible
    } else if (proceeds > taxWdv) {
      balancingCharge = proceeds - taxWdv; // taxable
    }

    // Auto-post disposal journal entry
    const [cashAccount, fixedAssetAccount, accumDepAccount, gainAccount, lossAccount] = await Promise.all([
      this.prisma.account.findFirst({ where: { tenantId, code: "1100", isActive: true } }),
      this.prisma.account.findFirst({ where: { tenantId, code: "1500", isActive: true } }),
      this.prisma.account.findFirst({ where: { tenantId, code: "1501", isActive: true } }),
      this.prisma.account.findFirst({ where: { tenantId, code: "8100", isActive: true } }),
      this.prisma.account.findFirst({ where: { tenantId, code: "8200", isActive: true } }),
    ]);

    await this.prisma.$transaction(async (tx) => {
      await tx.fixedAsset.update({
        where: { id: assetId },
        data: {
          status: "disposed",
          disposalDate: new Date(data.disposalDate),
          disposalReason: data.disposalReason,
          disposalValue: proceeds,
          disposalReference: data.disposalReference,
          disposalGainLoss: gainLoss,
          approvedBy: data.approvedBy,
          accountingNetBookValue: 0,
          taxWrittenDownValue: 0,
          taxCapitalAllowanceClaimed: { increment: balancingAllowance - balancingCharge },
        },
      });

      if (cashAccount && fixedAssetAccount && accumDepAccount) {
        const lines: any[] = [
          { accountId: cashAccount.id, debit: proceeds, description: `Disposal proceeds: ${asset.name}` },
          { accountId: accumDepAccount.id, debit: asset.accountingAccumulatedDepreciation, description: `Accumulated depreciation written off: ${asset.name}` },
          { accountId: fixedAssetAccount.id, credit: asset.cost, description: `Asset cost written off: ${asset.name}` },
        ];
        if (gainLoss >= 0 && gainAccount) {
          lines.push({ accountId: gainAccount.id, credit: gainLoss, description: `Gain on disposal: ${asset.name}` });
        } else if (gainLoss < 0 && lossAccount) {
          lines.push({ accountId: lossAccount.id, debit: Math.abs(gainLoss), description: `Loss on disposal: ${asset.name}` });
        }
        if (balancingAllowance > 0) {
          lines.push({ accountId: accumDepAccount.id, debit: balancingAllowance, description: `Balancing allowance: ${asset.name}` });
        }
        if (balancingCharge > 0) {
          lines.push({ accountId: cashAccount.id, credit: balancingCharge, description: `Balancing charge: ${asset.name}` });
        }

        await tx.journalEntry.create({
          data: {
            tenantId, date: new Date(data.disposalDate),
            description: `Disposal — ${asset.name} (${asset.assetCode})`,
            reference: `DSP-${asset.assetCode}`,
            approved: true,
            lines: { create: lines },
          },
        });
      }
    });

    return this.findOne(assetId, tenantId);
  }

  // ── Transfers ────────────────────────────────────────────

  async addTransfer(assetId: string, tenantId: string, data: { toLocation: string; fromLocation?: string; transferDate: string; notes?: string }) {
    await this.findOne(assetId, tenantId);
    return this.prisma.assetTransfer.create({
      data: { ...data, assetId, transferDate: new Date(data.transferDate) },
    });
  }

  // ── Maintenance ──────────────────────────────────────────

  async addMaintenance(assetId: string, tenantId: string, data: { serviceDate: string; nextServiceDate?: string; vendor?: string; description: string; cost?: number }) {
    await this.findOne(assetId, tenantId);
    return this.prisma.assetMaintenance.create({
      data: {
        assetId,
        serviceDate: new Date(data.serviceDate),
        nextServiceDate: data.nextServiceDate ? new Date(data.nextServiceDate) : null,
        vendor: data.vendor,
        description: data.description,
        cost: data.cost ?? 0,
      },
    });
  }

  // ── Batch Allowance by Year ──────────────────────────────

  // ── Export ─────────────────────────────────────────────

  async exportCSV(tenantId: string, status?: string) {
    const assets = await this.findAll(tenantId, undefined, status);
    const header = "Asset Code,Asset Tag,Name,Category,Purchase Date,Cost,Salvage Value,Useful Life,Depreciation Method,Accum Depreciation,Net Book Value,MIRA Class,Allowance Rate,Tax WDV,Status,Location,Department\n";
    const rows = assets.map((a) => {
      const row = [
        a.assetCode, a.assetTag || "", `"${a.name.replace(/"/g, '""')}"`, a.category?.name || "",
        a.purchaseDate ? new Date(a.purchaseDate).toISOString().slice(0, 10) : "",
        a.cost, a.salvageValue, a.usefulLifeYears, a.depreciationMethod,
        (a as any).accountingAccumulatedDepreciation?.toFixed(2) || "0.00",
        a.accountingNetBookValue.toFixed(2),
        (a as any).miraAssetClass || "", (a as any).capitalAllowanceRate || "",
        (a as any).taxWrittenDownValue?.toFixed(2) || "0.00",
        a.status, a.location || "", a.department || "",
      ];
      return row.join(",");
    });
    return "\uFEFF" + header + rows.join("\n");
  }

  async exportXlsx(tenantId: string, status?: string) {
    const assets = await this.findAll(tenantId, undefined, status);
    const rows = assets.map((a) => ({
      "Asset Code": a.assetCode,
      "Asset Tag": a.assetTag || "",
      Name: a.name,
      Category: a.category?.name || "",
      "Purchase Date": a.purchaseDate ? new Date(a.purchaseDate).toISOString().slice(0, 10) : "",
      Cost: a.cost,
      "Salvage Value": a.salvageValue,
      "Useful Life": a.usefulLifeYears,
      "Depr Method": a.depreciationMethod,
      "Accum Depreciation": (a as any).accountingAccumulatedDepreciation || 0,
      "Net Book Value": a.accountingNetBookValue,
      "MIRA Class": (a as any).miraAssetClass || "",
      "Allowance Rate": (a as any).capitalAllowanceRate || "",
      "Tax WDV": (a as any).taxWrittenDownValue || 0,
      Status: a.status,
      Location: a.location || "",
      Department: a.department || "",
    }));
    const wb = await this.excel.createWorkbook(
      [
        { header: "Asset Code", key: "Asset Code", width: 16 },
        { header: "Asset Tag", key: "Asset Tag", width: 14 },
        { header: "Name", key: "Name", width: 28 },
        { header: "Category", key: "Category", width: 18 },
        { header: "Purchase Date", key: "Purchase Date", width: 14 },
        { header: "Cost", key: "Cost", width: 14 },
        { header: "Salvage Value", key: "Salvage Value", width: 14 },
        { header: "Useful Life", key: "Useful Life", width: 12 },
        { header: "Depr Method", key: "Depr Method", width: 14 },
        { header: "Accum Depreciation", key: "Accum Depreciation", width: 18 },
        { header: "Net Book Value", key: "Net Book Value", width: 16 },
        { header: "MIRA Class", key: "MIRA Class", width: 16 },
        { header: "Allowance Rate", key: "Allowance Rate", width: 14 },
        { header: "Tax WDV", key: "Tax WDV", width: 14 },
        { header: "Status", key: "Status", width: 14 },
        { header: "Location", key: "Location", width: 18 },
        { header: "Department", key: "Department", width: 16 },
      ],
      rows,
      "Asset Register"
    );
    return this.excel.toBuffer(wb);
  }

  async getNextTaxYear(tenantId: string): Promise<number> {
    const latest = await this.prisma.assetCapitalAllowance.findFirst({
      where: { asset: { tenantId } },
      orderBy: { taxYear: "desc" },
    });
    const currentYear = new Date().getFullYear();
    return latest ? Math.max(latest.taxYear + 1, currentYear) : currentYear;
  }

  // ── Analytics Dashboard ──────────────────────────────────

  async dashboard(tenantId: string) {
    const now = new Date();
    const yearStart = new Date(now.getFullYear(), 0, 1);
    const in30 = new Date(now.getTime() + 30 * 86400000);
    const in60 = new Date(now.getTime() + 60 * 86400000);

    const [assets, depHistory, maintenances] = await Promise.all([
      this.prisma.fixedAsset.findMany({
        where: { tenantId },
        include: {
          category: { select: { id: true, name: true, code: true } },
          maintenances: { orderBy: { serviceDate: "desc" } },
        },
      }),
      this.prisma.assetDepreciationHistory.findMany({ where: { asset: { tenantId } } }),
      this.prisma.assetMaintenance.findMany({ where: { asset: { tenantId } } }),
    ]);

    const active = assets.filter((a) => a.status !== "disposed");
    const totalCost = active.reduce((s, a) => s + a.cost, 0);
    const totalNBV = active.reduce((s, a) => s + a.accountingNetBookValue, 0);
    const depreciationThisYear = depHistory.filter((d) => d.periodDate >= yearStart).reduce((s, d) => s + d.amount, 0);
    const maintenanceThisYear = maintenances.filter((m) => m.serviceDate >= yearStart).reduce((s, m) => s + m.cost, 0);
    const maintenanceTotal = maintenances.reduce((s, m) => s + m.cost, 0);

    // Service due: active assets whose latest maintenance is older than 365 days or has nextServiceDate within 30 days
    const serviceDue = active
      .filter((a) => {
        const last = a.maintenances[0];
        if (!last) return daysSince(a.purchaseDate, now) > 365;
        if (last.nextServiceDate && last.nextServiceDate <= in30) return true;
        return daysSince(last.serviceDate, now) > 365;
      })
      .map((a) => ({ id: a.id, assetCode: a.assetCode, name: a.name, lastService: a.maintenances[0]?.serviceDate || a.purchaseDate }));

    // Warranties expiring within 60 days
    const warrantiesExpiring = active
      .filter((a) => a.warrantyExpiry && a.warrantyExpiry <= in60 && a.warrantyExpiry >= now)
      .map((a) => ({ id: a.id, assetCode: a.assetCode, name: a.name, warrantyExpiry: a.warrantyExpiry, daysLeft: daysSince(now, a.warrantyExpiry!) }));

    const insights = this.buildAssetInsights(assets, active, depHistory, maintenances, serviceDue, warrantiesExpiring, now, yearStart, { totalCost, totalNBV, depreciationThisYear, maintenanceThisYear, maintenanceTotal });

    return {
      generatedAt: now.toISOString(),
      summary: {
        totalAssets: active.length,
        totalCost: round2(totalCost),
        totalNBV: round2(totalNBV),
        depreciationThisYear: round2(depreciationThisYear),
        maintenanceThisYear: round2(maintenanceThisYear),
        assetsDueService: serviceDue.length,
        warrantiesExpiring: warrantiesExpiring.length,
      },
      serviceDue,
      warrantiesExpiring,
      insights,
    };
  }

  private buildAssetInsights(
    assets: any[],
    active: any[],
    depHistory: any[],
    maintenances: any[],
    serviceDue: any[],
    warrantiesExpiring: any[],
    now: Date,
    yearStart: Date,
    kpi: { totalCost: number; totalNBV: number; depreciationThisYear: number; maintenanceThisYear: number; maintenanceTotal: number },
  ): any[] {
    const insights: any[] = [];

    // 1. Underutilized / not serviced
    if (serviceDue.length > 0) {
      const worst = [...serviceDue].sort((a, b) => new Date(a.lastService).getTime() - new Date(b.lastService).getTime())[0];
      const days = daysSince(worst.lastService, now);
      insights.push({
        id: "asset-service-due",
        type: "asset",
        category: "operations",
        severity: "warning",
        title: `${serviceDue.length} asset${serviceDue.length !== 1 ? "s" : ""} due for service`,
        body: `${worst.name} has not been serviced for ${days} days.`,
        confidence: confidenceOf(serviceDue.length * 3),
        impact: serviceDue.length >= 3 ? "medium" : "low",
        priority: priorityOf("medium", "warning", confidenceOf(serviceDue.length), 15),
        recommendation: "Schedule maintenance for overdue assets to avoid breakdowns.",
        risk: "Deferred maintenance leads to higher repair costs and downtime.",
        basis: `active assets with no service in 12+ months, or a next-service date within 30 days`,
        action: { label: "View Assets", href: "/fixed-assets" },
        items: serviceDue.slice(0, 5).map((a) => ({ label: a.name, value: `${daysSince(a.lastService, now)}d`, sub: a.assetCode })),
      });
    }

    // 2. Warranty expiring
    if (warrantiesExpiring.length > 0) {
      insights.push({
        id: "asset-warranty-expiring",
        type: "asset",
        category: "operations",
        severity: "warning",
        title: `${warrantiesExpiring.length} warrant${warrantiesExpiring.length !== 1 ? "ies" : "y"} expiring within 60 days`,
        body: `Consider extending or budgeting for post-warranty repairs.`,
        confidence: confidenceOf(warrantiesExpiring.length * 3),
        impact: warrantiesExpiring.length >= 3 ? "medium" : "low",
        priority: priorityOf("medium", "warning", confidenceOf(warrantiesExpiring.length), 10),
        recommendation: "Review warranty terms and plan maintenance contracts before expiry.",
        basis: `assets with warrantyExpiry within the next 60 days`,
        items: warrantiesExpiring.slice(0, 5).map((a) => ({ label: a.name, value: `${a.daysLeft}d left`, sub: a.assetCode })),
      });
    }

    // 3. Depreciation summary
    if (kpi.depreciationThisYear > 0) {
      insights.push({
        id: "asset-depreciation-summary",
        type: "asset",
        category: "finance",
        severity: "neutral",
        title: `Assets lost ${money(kpi.depreciationThisYear)} in value this year`,
        body: `Current book value stands at ${money(kpi.totalNBV)} against ${money(kpi.totalCost)} original cost.`,
        confidence: confidenceOf(depHistory.length),
        impact: "low",
        priority: priorityOf("low", "neutral", confidenceOf(depHistory.length), 3),
        recommendation: "Use depreciation data for capital-budget planning.",
        basis: `sum of depreciation history in the current calendar year`,
        metrics: [
          { label: "Depr. this year", value: money(kpi.depreciationThisYear) },
          { label: "Current NBV", value: money(kpi.totalNBV) },
          { label: "Original cost", value: money(kpi.totalCost) },
        ],
      });
    }

    // 4. High maintenance cost
    const perAsset = new Map<string, { name: string; code: string; cost: number }>();
    for (const m of maintenances) {
      const a = assets.find((x) => x.id === m.assetId);
      if (!a) continue;
      const e = perAsset.get(m.assetId) || { name: a.name, code: a.assetCode, cost: 0 };
      e.cost += m.cost;
      perAsset.set(m.assetId, e);
    }
    const sorted = [...perAsset.values()].sort((a, b) => b.cost - a.cost);
    if (sorted.length > 0 && sorted[0].cost > 0) {
      insights.push({
        id: "asset-maintenance-cost",
        type: "asset",
        category: "operations",
        severity: sorted[0].cost > 5000 ? "warning" : "neutral",
        title: `${sorted[0].name} has the highest maintenance cost`,
        body: `${money(sorted[0].cost)} spent on maintenance${kpi.maintenanceTotal > 0 ? ` (${Math.round((sorted[0].cost / kpi.maintenanceTotal) * 100)}% of total ${money(kpi.maintenanceTotal)})` : ""}.`,
        confidence: confidenceOf(maintenances.length),
        impact: "low",
        priority: priorityOf("low", sorted[0].cost > 5000 ? "warning" : "neutral", confidenceOf(maintenances.length), 5),
        recommendation: "Assess whether repair or replacement is more economical for this asset.",
        basis: `total maintenance cost per asset`,
        items: sorted.slice(0, 4).map((e) => ({ label: e.name, value: money(e.cost), sub: e.code })),
      });
    }

    insights.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    return insights;
  }
}
