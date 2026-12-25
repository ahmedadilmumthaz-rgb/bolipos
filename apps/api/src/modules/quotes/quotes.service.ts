import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { nextCounter } from "../../common/outlet.util";
import { CreateQuoteDto, UpdateQuoteDto } from "./dto/quote.dto";

@Injectable()
export class QuotesService {
  constructor(private prisma: PrismaService) {}

  private async nextNumber(tenantId: string, outletId?: string | null): Promise<string> {
    return nextCounter(this.prisma, tenantId, outletId, "quotePrefix", "quoteNextNumber", "QTE-");
  }

  async findAll(tenantId: string, status?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;
    return this.prisma.quote.findMany({
      where,
      include: { customer: { select: { id: true, name: true } }, items: true },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOne(id: string, tenantId: string) {
    const quote = await this.prisma.quote.findFirst({
      where: { id, tenantId },
      include: { customer: true, items: true },
    });
    if (!quote) throw new NotFoundException("Quote not found");
    return quote;
  }

  async create(tenantId: string, data: CreateQuoteDto, outletId?: string | null) {
    const quoteNumber = await this.nextNumber(tenantId, outletId);
    const subtotal = data.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    const tax = data.tax ?? 0;
    const total = subtotal + tax;

    return this.prisma.quote.create({
      data: {
        tenantId,
        customerId: data.customerId,
        quoteNumber,
        quoteDate: data.quoteDate ? new Date(data.quoteDate) : new Date(),
        expiryDate: data.expiryDate ? new Date(data.expiryDate) : undefined,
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
      include: { customer: true, items: true },
    });
  }

  async update(id: string, tenantId: string, data: UpdateQuoteDto) {
    const existing = await this.prisma.quote.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException("Quote not found");
    if (existing.status !== "draft") throw new BadRequestException("Only draft quotes can be edited");

    // Delete old items and recreate
    await this.prisma.quoteItem.deleteMany({ where: { quoteId: id } });

    const subtotal = data.items ? data.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0) : existing.subtotal;
    const total = subtotal + existing.tax;

    return this.prisma.quote.update({
      where: { id },
      data: {
        expiryDate: data.expiryDate ? new Date(data.expiryDate) : undefined,
        notes: data.notes,
        subtotal,
        total,
        items: data.items ? {
          create: data.items.map((i) => ({
            productId: i.productId,
            productName: i.productName,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            totalPrice: i.quantity * i.unitPrice,
          })),
        } : undefined,
      },
      include: { customer: true, items: true },
    });
  }

  async updateStatus(id: string, tenantId: string, status: string) {
    const quote = await this.prisma.quote.findFirst({ where: { id, tenantId } });
    if (!quote) throw new NotFoundException("Quote not found");
    return this.prisma.quote.update({ where: { id }, data: { status } });
  }

  async remove(id: string, tenantId: string) {
    const quote = await this.prisma.quote.findFirst({ where: { id, tenantId } });
    if (!quote) throw new NotFoundException("Quote not found");
    if (quote.status !== "draft") throw new BadRequestException("Only draft quotes can be deleted");
    return this.prisma.quote.delete({ where: { id } });
  }
}
