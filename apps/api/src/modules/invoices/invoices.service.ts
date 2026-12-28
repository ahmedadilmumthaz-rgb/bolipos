import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { nextCounter } from "../../common/outlet.util";
import { computeDocumentTaxes, getTaxConfig, loadProductTaxRates, roundMoney } from "../../common/tax.util";
import { CreateInvoiceDto, CreateInvoiceFromSalesDto } from "./dto/invoice.dto";

@Injectable()
export class InvoicesService {
  constructor(private prisma: PrismaService) {}

  private async nextNumber(tenantId: string, outletId?: string | null): Promise<string> {
    return nextCounter(this.prisma, tenantId, outletId, "invoicePrefix", "invoiceNextNumber", "INV-");
  }

  async findAll(tenantId: string, status?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;
    return this.prisma.invoice.findMany({
      where,
      include: { customer: { select: { id: true, name: true } }, items: true, sales: { include: { sale: { select: { id: true, total: true, createdAt: true } } } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOne(id: string, tenantId: string) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id, tenantId },
      include: { customer: true, items: true, sales: { include: { sale: { include: { items: true } } } } },
    });
    if (!invoice) throw new NotFoundException("Invoice not found");
    return invoice;
  }

  async create(tenantId: string, userId: string, data: CreateInvoiceDto, outletId?: string | null) {
    const invoiceNumber = await this.nextNumber(tenantId, outletId);
    // Tax is computed server-side from the store's tax configuration (exclusive
    // adds tax on top; inclusive extracts the tax already contained in prices).
    const cfg = await getTaxConfig(this.prisma, tenantId, outletId);
    const rates = await loadProductTaxRates(this.prisma, tenantId, data.items.map((i) => i.productId), cfg);
    const { subtotal, tax, total } = computeDocumentTaxes(data.items, rates, cfg);

    return this.prisma.invoice.create({
      data: {
        tenantId,
        customerId: data.customerId,
        invoiceNumber,
        invoiceDate: data.invoiceDate ? new Date(data.invoiceDate) : new Date(),
        dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
        subtotal,
        tax,
        total,
        notes: data.notes,
        items: {
          create: data.items.map((i) => ({
            productId: i.productId,
            productName: i.productName,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            totalPrice: i.quantity * i.unitPrice,
          })),
        },
      },
      include: { customer: true, items: true, sales: true },
    });
  }

  async createFromSales(tenantId: string, userId: string, data: CreateInvoiceFromSalesDto, outletId?: string | null) {
    const sales = await this.prisma.sale.findMany({
      where: { id: { in: data.saleIds }, tenantId, customerId: data.customerId },
      include: { items: true },
    });
    if (sales.length === 0) throw new BadRequestException("No valid sales found");

    const invoiceNumber = await this.nextNumber(tenantId, outletId ?? sales[0].outletId);

    // Build items from sale items
    const itemMap = new Map<string, { productId?: string; productName: string; quantity: number; unitPrice: number }>();
    for (const sale of sales) {
      for (const item of sale.items) {
        const key = item.productId || item.productName;
        if (itemMap.has(key)) {
          itemMap.get(key)!.quantity += item.quantity;
        } else {
          itemMap.set(key, { productId: item.productId || undefined, productName: item.productName, quantity: item.quantity, unitPrice: item.unitPrice });
        }
      }
    }

    const items = Array.from(itemMap.values());
    const cfg = await getTaxConfig(this.prisma, tenantId, outletId ?? sales[0].outletId);
    const rates = await loadProductTaxRates(this.prisma, tenantId, items.map((i) => i.productId), cfg);
    const computed = computeDocumentTaxes(items, rates, cfg);
    const { subtotal, tax } = computed;

    // Get customer payments
    const payments = await this.prisma.customerPayment.findMany({
      where: { tenantId, customerId: data.customerId },
    });
    const totalPayments = payments.reduce((s, p) => s + p.amount, 0);
    const total = Math.max(0, roundMoney(computed.total - totalPayments));

    return this.prisma.invoice.create({
      data: {
        tenantId,
        customerId: data.customerId,
        invoiceNumber,
        invoiceDate: new Date(),
        dueDate: data.dueDate ? new Date(data.dueDate) : undefined,
        subtotal,
        tax,
        total,
        notes: data.notes ? `${data.notes}\nPayments applied: MVR ${totalPayments.toFixed(2)}` : `Payments applied: MVR ${totalPayments.toFixed(2)}`,
        items: { create: items.map((i) => ({ ...i, totalPrice: i.quantity * i.unitPrice })) },
        sales: { create: data.saleIds.map((saleId) => ({ saleId })) },
      },
      include: { customer: true, items: true, sales: { include: { sale: { select: { id: true, total: true, createdAt: true } } } } },
    });
  }

  async createFromQuote(tenantId: string, quoteId: string, outletId?: string | null) {
    const quote = await this.prisma.quote.findFirst({
      where: { id: quoteId, tenantId },
      include: { items: true, customer: true },
    });
    if (!quote) throw new NotFoundException("Quote not found");

    const invoiceNumber = await this.nextNumber(tenantId, outletId);

    return this.prisma.invoice.create({
      data: {
        tenantId,
        customerId: quote.customerId,
        invoiceNumber,
        invoiceDate: new Date(),
        subtotal: quote.subtotal,
        tax: quote.tax,
        total: quote.total,
        notes: quote.notes ? `From Quote ${quote.quoteNumber}\n${quote.notes}` : `From Quote ${quote.quoteNumber}`,
        terms: quote.terms,
        items: {
          create: quote.items.map((i) => ({
            productId: i.productId,
            productName: i.productName,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            totalPrice: i.totalPrice,
          })),
        },
      },
      include: { customer: true, items: true, sales: true },
    });
  }

  async updateStatus(id: string, tenantId: string, status: string) {
    const invoice = await this.prisma.invoice.findFirst({ where: { id, tenantId } });
    if (!invoice) throw new NotFoundException("Invoice not found");
    return this.prisma.invoice.update({ where: { id }, data: { status } });
  }

  async remove(id: string, tenantId: string) {
    const invoice = await this.prisma.invoice.findFirst({ where: { id, tenantId } });
    if (!invoice) throw new NotFoundException("Invoice not found");
    if (invoice.status !== "draft") throw new BadRequestException("Only draft invoices can be deleted");
    return this.prisma.invoice.delete({ where: { id } });
  }
}
