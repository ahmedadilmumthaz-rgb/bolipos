import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { UpdateSettingsDto } from "./dto/update-settings.dto";
import { seedOutletSettings } from "../../common/outlet.util";
import { encryptSecret } from "../../common/crypto.util";

/** Scalar fields that exist on OutletSettings (operational, per-outlet). */
const OUTLET_SETTINGS_FIELDS = [
  "businessMode", "currency", "defaultTaxRate", "timezone", "defaultPaymentMethod",
  "receiptHeader", "receiptFooter", "receiptShowPrices", "receiptPaperSize", "receiptColor",
  "businessName", "receiptLogo", "businessAddress", "businessPhone", "businessEmail", "businessRegNo",
  "denominations", "enabledPaymentMethods",
  "taxCalculationMode", "maxDiscountPercent", "roundingMode", "requireCustomer", "quickCashAmounts",
  "defaultPrinter", "taxName", "gstRate", "gstRegNo", "reservationBufferMin", "defaultGuestCount",
  "openingHour", "closingHour", "noShowGraceMin",
  "taxInclusivePricing", "defaultPrepMinutes", "autoRouteToStation",
  "invoicePrefix", "invoiceNextNumber", "quotePrefix", "quoteNextNumber", "defaultTerms", "publicNotes",
  "documentShowLogo", "documentShowWatermark", "documentShowAmountWords", "documentShowQR",
  "documentShowTaxBreakdown", "documentFooter",
  "expenseBudgets", "salesTargets",
  "assetPrefix", "assetNextNumber", "lowValueThreshold", "defaultDeprFrequency",
  "prPrefix", "prNextNumber", "autoCreatePR", "defaultPackageLabel", "defaultPackageInstructions",
  "poRequireApproval", "poApprovalThreshold",
];

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async findOne(tenantId: string, outletId?: string | null) {
    if (outletId) {
      let settings = await this.prisma.outletSettings.findUnique({
        where: { outletId },
      });
      if (!settings) {
        await seedOutletSettings(this.prisma, outletId, tenantId);
        settings = await this.prisma.outletSettings.findUnique({ where: { outletId } });
      }
      return this.sanitizeMailSettings(this.normalizeTaxRate(settings));
    }
    let settings = await this.prisma.tenantSettings.findUnique({
      where: { tenantId },
    });
    if (!settings) {
      settings = await this.prisma.tenantSettings.create({
        data: { tenantId },
      });
    }
    return this.sanitizeMailSettings(this.normalizeTaxRate(settings));
  }

  /**
   * Keep the two legacy tax-rate columns (gstRate + defaultTaxRate) aligned so
   * the UI and any API consumer always see the same effective rate.
   */
  private normalizeTaxRate<T extends Record<string, any> | null>(settings: T): T {
    if (!settings) return settings;
    const gstRate = Number((settings as any).gstRate) || 0;
    const defaultRate = Number((settings as any).defaultTaxRate) || 0;
    const rate = gstRate > 0 ? gstRate : defaultRate;
    return { ...(settings as any), gstRate: rate, defaultTaxRate: rate } as T;
  }

  private syncTaxRate(updateData: Record<string, any>) {
    if (updateData.gstRate !== undefined) {
      updateData.defaultTaxRate = updateData.gstRate;
    } else if (updateData.defaultTaxRate !== undefined) {
      updateData.gstRate = updateData.defaultTaxRate;
    }
  }

  /**
   * Removes secret fields and replaces them with credential-configured
   * indicators so decrypted secrets are never returned to the client.
   */
  private sanitizeMailSettings(settings: any) {
    if (!settings) return settings;
    const { smtpPass, mailgunApiKey, ...rest } = settings;
    return {
      ...rest,
      smtpConfigured: !!smtpPass,
      mailgunConfigured: !!mailgunApiKey,
    };
  }

  async update(tenantId: string, outletId: string | null | undefined, data: UpdateSettingsDto) {
    if (outletId) {
      await this.findOne(tenantId, outletId);
      const updateData: any = {};
      for (const key of Object.keys(data) as (keyof UpdateSettingsDto)[]) {
        if (data[key] !== undefined && OUTLET_SETTINGS_FIELDS.includes(key as string)) {
          updateData[key] = data[key];
        }
      }
      this.syncTaxRate(updateData);
      return this.prisma.outletSettings.update({
        where: { outletId },
        data: updateData,
      });
    }
    await this.findOne(tenantId);

    // Secret fields handled explicitly (encrypt on write, blank preserves).
    const SECRET_FIELDS = new Set(["smtpPass", "mailgunApiKey"]);

    const updateData: any = {};
    for (const key of Object.keys(data) as (keyof UpdateSettingsDto)[]) {
      if (data[key] === undefined || SECRET_FIELDS.has(key)) continue;
      updateData[key] = data[key];
    }

    const dto = data as any;
    if (dto.clearSmtpCredentials === true) {
      updateData.smtpPass = null;
    } else if (typeof dto.smtpPass === "string" && dto.smtpPass.trim() !== "") {
      updateData.smtpPass = encryptSecret(dto.smtpPass);
    }

    if (dto.clearMailgunCredentials === true) {
      updateData.mailgunApiKey = null;
    } else if (typeof dto.mailgunApiKey === "string" && dto.mailgunApiKey.trim() !== "") {
      updateData.mailgunApiKey = encryptSecret(dto.mailgunApiKey);
    }

    this.syncTaxRate(updateData);
    const updated = await this.prisma.tenantSettings.update({
      where: { tenantId },
      data: updateData,
    });
    return this.sanitizeMailSettings(this.normalizeTaxRate(updated));
  }

  async exportData(tenantId: string) {
    const [
      products, categories, brands, units, taxGroups,
      customers, customerGroups,
      suppliers,
      sales, saleItems,
      expenses,
      invoices, invoiceItems,
      quotes,
      purchaseOrders, purchaseOrderItems, goodsReceipts,
      stockBatches, stockMovements,
      registerSessions, cashEvents,
      accounts, journalEntries,
      users,
      notifications, settings,
    ] = await Promise.all([
      this.prisma.product.findMany({ where: { tenantId } }),
      this.prisma.category.findMany({ where: { tenantId } }),
      this.prisma.brand.findMany({ where: { tenantId } }),
      this.prisma.unit.findMany({ where: { tenantId } }),
      this.prisma.taxGroup.findMany({ where: { tenantId } }),
      this.prisma.customer.findMany({ where: { tenantId } }),
      this.prisma.customerGroup.findMany({ where: { tenantId } }),
      this.prisma.supplier.findMany({ where: { tenantId } }),
      this.prisma.sale.findMany({ where: { tenantId } }),
      this.prisma.saleItem.findMany({ where: { sale: { tenantId } } }),
      this.prisma.expense.findMany({ where: { tenantId } }),
      this.prisma.invoice.findMany({ where: { tenantId } }),
      this.prisma.invoiceItem.findMany({ where: { invoice: { tenantId } } }),
      this.prisma.quote.findMany({ where: { tenantId } }),
      this.prisma.purchaseOrder.findMany({ where: { tenantId } }),
      this.prisma.purchaseOrderItem.findMany({ where: { purchaseOrder: { tenantId } } }),
      this.prisma.goodsReceipt.findMany({ where: { tenantId } }),
      this.prisma.stockBatch.findMany({ where: { tenantId } }),
      this.prisma.stockMovement.findMany({ where: { tenantId } }),
      this.prisma.registerSession.findMany({ where: { tenantId } }),
      this.prisma.cashEvent.findMany({ where: { tenantId } }),
      this.prisma.account.findMany({ where: { tenantId } }),
      this.prisma.journalEntry.findMany({ where: { tenantId }, include: { lines: true } }),
      this.prisma.user.findMany({ where: { tenantId }, select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true } }),
      this.prisma.notification.findMany({ where: { tenantId } }),
      this.findOne(tenantId),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      tenantId,
      products, categories, brands, units, taxGroups,
      customers, customerGroups,
      suppliers,
      sales, saleItems,
      expenses,
      invoices, invoiceItems,
      quotes,
      purchaseOrders, purchaseOrderItems, goodsReceipts,
      stockBatches, stockMovements,
      registerSessions, cashEvents,
      accounts, journalEntries,
      users,
      notifications, settings,
      summary: {
        products: products.length, categories: categories.length, customers: customers.length,
        suppliers: suppliers.length, sales: sales.length, expenses: expenses.length,
        invoices: invoices.length, quotes: quotes.length, purchaseOrders: purchaseOrders.length,
        accounts: accounts.length, users: users.length,
        registerSessions: registerSessions.length,
      },
    };
  }
}
