import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { PurchasingService } from "../purchasing/purchasing.service";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

@Injectable()
export class RfqService {
  constructor(
    private prisma: PrismaService,
    private purchasingService: PurchasingService,
  ) {}

  // ─── helpers ─────────────────────────────────────────────
  private async nextNumber(tenantId: string): Promise<string> {
    // rfqNumber is globally unique, so derive from the global max and retry on races.
    const last = await this.prisma.requestForQuote.findFirst({
      orderBy: { createdAt: "desc" },
      select: { rfqNumber: true },
    });
    const lastNum = last?.rfqNumber ? parseInt(last.rfqNumber.replace("RFQ-", ""), 10) || 0 : 0;
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = `RFQ-${String(lastNum + attempt + 1).padStart(5, "0")}`;
      const exists = await this.prisma.requestForQuote.findFirst({ where: { rfqNumber: candidate }, select: { id: true } });
      if (!exists) return candidate;
    }
    // Extremely unlikely fallback: timestamp-based.
    return `RFQ-${Date.now().toString().slice(-8)}`;
  }

  private async assertRfq(tenantId: string, id: string) {
    const rfq = await this.prisma.requestForQuote.findFirst({
      where: { id, tenantId },
      include: {
        items: { include: { product: { select: { id: true, name: true, sku: true, unit: { select: { name: true } } } } } },
        suppliers: { include: { supplier: true, quote: { include: { items: true } } } },
        parent: { select: { rfqNumber: true, round: true } },
        purchaseOrders: { select: { id: true, poNumber: true, status: true, total: true } },
      },
    });
    if (!rfq) throw new NotFoundException("RFQ not found");
    return rfq;
  }

  // ─── CRUD ────────────────────────────────────────────────
  async findAll(tenantId: string, status?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;
    const list = await this.prisma.requestForQuote.findMany({
      where,
      include: {
        items: { select: { id: true, quantity: true } },
        suppliers: { include: { supplier: { select: { id: true, name: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });
    return list.map((r) => ({
      id: r.id,
      rfqNumber: r.rfqNumber,
      title: r.title,
      status: r.status,
      round: r.round,
      dueDate: r.dueDate,
      sentAt: r.sentAt,
      awardedAt: r.awardedAt,
      createdAt: r.createdAt,
      itemCount: r.items.reduce((s, i) => s + i.quantity, 0),
      suppliers: r.suppliers.map((s) => ({ id: s.supplier.id, name: s.supplier.name, status: s.status })),
    }));
  }

  async findOne(tenantId: string, id: string) {
    const rfq = await this.assertRfq(tenantId, id);
    const comparison = this.buildComparison(rfq as any);
    return { ...rfq, comparison };
  }

  async create(
    tenantId: string,
    outletId: string | undefined,
    data: {
      title: string;
      description?: string;
      dueDate?: string;
      notes?: string;
      items: { productId: string; quantity: number; budgetCost?: number }[];
      supplierIds: string[];
    },
  ) {
    if (!data.title?.trim()) throw new BadRequestException("Title is required");
    if (!data.items?.length) throw new BadRequestException("At least one item is required");
    if (!data.supplierIds?.length) throw new BadRequestException("Select at least one supplier");

    const rfqNumber = await this.nextNumber(tenantId);
    return this.prisma.requestForQuote.create({
      data: {
        tenantId,
        outletId: outletId || null,
        rfqNumber,
        title: data.title.trim(),
        description: data.description,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        notes: data.notes,
        items: {
          create: data.items.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            budgetCost: i.budgetCost ?? null,
          })),
        },
        suppliers: {
          create: data.supplierIds.map((sid) => ({ supplierId: sid })),
        },
      },
      include: { items: true, suppliers: true },
    });
  }

  async update(
    tenantId: string,
    id: string,
    data: {
      title?: string;
      description?: string;
      dueDate?: string;
      notes?: string;
      items?: { productId: string; quantity: number; budgetCost?: number }[];
      supplierIds?: string[];
    },
  ) {
    const rfq = await this.assertRfq(tenantId, id);
    if (rfq.status !== "draft") {
      throw new BadRequestException("Only draft RFQs can be edited");
    }

    const updateData: any = {};
    if (data.title) updateData.title = data.title.trim();
    if (data.description !== undefined) updateData.description = data.description;
    if (data.dueDate !== undefined) updateData.dueDate = data.dueDate ? new Date(data.dueDate) : null;
    if (data.notes !== undefined) updateData.notes = data.notes;

    if (data.items) {
      if (!data.items.length) throw new BadRequestException("At least one item is required");
      await this.prisma.rfqItem.deleteMany({ where: { rfqId: id } });
      await this.prisma.rfqItem.createMany({
        data: data.items.map((i) => ({
          rfqId: id,
          productId: i.productId,
          quantity: i.quantity,
          budgetCost: i.budgetCost ?? null,
        })),
      });
    }

    if (data.supplierIds) {
      if (!data.supplierIds.length) throw new BadRequestException("Select at least one supplier");
      const existing = rfq.suppliers.map((s) => s.supplierId);
      const toAdd = data.supplierIds.filter((s) => !existing.includes(s));
      await this.prisma.rFQSupplier.deleteMany({ where: { rfqId: id, status: "invited" } });
      if (toAdd.length) {
        await this.prisma.rFQSupplier.createMany({
          data: toAdd.map((sid) => ({ rfqId: id, supplierId: sid })),
        });
      }
    }

    return this.prisma.requestForQuote.update({
      where: { id },
      data: updateData,
      include: { items: true, suppliers: true },
    });
  }

  // ─── Workflow ────────────────────────────────────────────
  async send(tenantId: string, id: string) {
    const rfq = await this.assertRfq(tenantId, id);
    if (rfq.status !== "draft") throw new BadRequestException("Only draft RFQs can be sent");
    return this.prisma.requestForQuote.update({
      where: { id },
      data: { status: "sent", sentAt: new Date() },
      include: { items: true, suppliers: true },
    });
  }

  async close(tenantId: string, id: string) {
    const rfq = await this.assertRfq(tenantId, id);
    if (!["sent", "responded"].includes(rfq.status)) {
      throw new BadRequestException("Only sent or responded RFQs can be closed");
    }
    return this.prisma.requestForQuote.update({
      where: { id },
      data: { status: "closed" },
      include: { items: true, suppliers: true },
    });
  }

  async cancel(tenantId: string, id: string) {
    const rfq = await this.assertRfq(tenantId, id);
    if (["awarded", "cancelled"].includes(rfq.status)) {
      throw new BadRequestException(`Cannot cancel a ${rfq.status} RFQ`);
    }
    return this.prisma.requestForQuote.update({
      where: { id },
      data: { status: "cancelled" },
      include: { items: true, suppliers: true },
    });
  }

  // ─── Comparison matrix ───────────────────────────────────
  buildComparison(rfq: any) {
    const items = rfq.items || [];
    const suppliers = rfq.suppliers || [];
    const quotes = suppliers.filter((s: any) => s.quote).map((s: any) => s.quote);

    if (!quotes.length || !items.length) {
      return { rows: [], columns: [], highlighted: null };
    }

    // Supplier performance scores (deterministic from portal performance)
    const scores = new Map<string, number>();
    for (const s of suppliers) {
      // score from supplier.rating + heuristic; refined below from portal data if available
      scores.set(s.supplierId, s.supplier.rating ? s.supplier.rating * 20 : 50);
    }

    const rows = items.map((item: any) => {
      const cells = suppliers.map((s: any) => {
        const quote = s.quote;
        if (!quote) return { supplierId: s.supplierId, unitCost: null, leadTimeDays: null, hasQuote: false };
        const qi = quote.items?.find((x: any) => x.productId === item.productId);
        return {
          supplierId: s.supplierId,
          unitCost: qi ? qi.unitCost : null,
          leadTimeDays: qi ? qi.leadTimeDays ?? quote.leadTimeDays : quote.leadTimeDays,
          hasQuote: !!qi,
        };
      });

      const quoted = cells.filter((c: any) => c.unitCost != null);
      const minCost = quoted.length ? Math.min(...quoted.map((c: any) => c.unitCost)) : null;

      return {
        productId: item.productId,
        productName: item.product?.name || "Item",
        quantity: item.quantity,
        budgetCost: item.budgetCost ?? null,
        cells: cells.map((c: any) => ({
          ...c,
          isLowest: minCost != null && c.unitCost != null && Math.abs(c.unitCost - minCost) < 0.005,
        })),
      };
    });

    const columns = suppliers.map((s: any) => {
      const quote = s.quote;
      let avgLead = null;
      const leadDays = quote?.items?.map((i: any) => i.leadTimeDays ?? quote.leadTimeDays).filter((x: number | null) => x != null) || [];
      if (leadDays.length) avgLead = Math.round(leadDays.reduce((a: number, b: number) => a + b, 0) / leadDays.length);
      return {
        supplierId: s.supplierId,
        supplierName: s.supplier.name,
        rfqSupplierStatus: s.status,
        hasQuote: !!quote,
        totalAmount: quote?.totalAmount ?? null,
        leadTimeDays: avgLead,
        score: scores.get(s.supplierId) ?? null,
      };
    });

    const quotedColumns = columns.filter((c: any) => c.hasQuote);
    const bestTotal = quotedColumns.length ? Math.min(...quotedColumns.map((c: any) => c.totalAmount)) : null;
    const bestLead = quotedColumns.length
      ? Math.min(...quotedColumns.filter((c: any) => c.leadTimeDays != null).map((c: any) => c.leadTimeDays))
      : null;
    const bestScore = quotedColumns.length ? Math.max(...quotedColumns.map((c: any) => c.score ?? 0)) : null;

    const highlighted = {
      columns: quotedColumns.map((c: any) => ({
        supplierId: c.supplierId,
        lowestTotal: bestTotal != null && c.totalAmount != null && Math.abs(c.totalAmount - bestTotal) < 0.005,
        bestLeadTime: bestLead != null && c.leadTimeDays === bestLead,
        highestScore: bestScore != null && c.score === bestScore,
      })),
    };

    return { rows, columns, highlighted };
  }

  // ─── Award & convert to PO ───────────────────────────────
  async award(tenantId: string, id: string, rfqSupplierId: string, outletId?: string) {
    const rfq = await this.assertRfq(tenantId, id);
    if (rfq.status !== "sent" && rfq.status !== "responded" && rfq.status !== "closed") {
      throw new BadRequestException(`Cannot award a ${rfq.status} RFQ`);
    }

    const supplierLink = rfq.suppliers.find((s: any) => s.id === rfqSupplierId);
    if (!supplierLink) throw new BadRequestException("RFQ supplier not found");
    const quote = supplierLink.quote;
    if (!quote) throw new BadRequestException("That supplier has not submitted a quote");

    // Build PO from the winning quote
    const poItems = quote.items.map((i: any) => ({
      productId: i.productId,
      quantity: i.quantity,
      unitCost: i.unitCost,
    }));

    const po = await this.purchasingService.createPO(tenantId, { supplierId: supplierLink.supplierId, items: poItems }, outletId);

    const awarded = await this.prisma.requestForQuote.update({
      where: { id },
      data: {
        status: "awarded",
        awardedSupplierId: supplierLink.supplierId,
        awardedAt: new Date(),
      },
    });

    await this.prisma.purchaseOrder.update({
      where: { id: po.id },
      data: { rfqId: id, notes: `${rfq.rfqNumber} — awarded to ${supplierLink.supplier.name}` },
    });

    return { rfq: awarded, purchaseOrder: po };
  }

  // ─── Multi-round ─────────────────────────────────────────
  async startNextRound(tenantId: string, id: string) {
    const rfq = await this.assertRfq(tenantId, id);
    if (rfq.status !== "sent" && rfq.status !== "responded" && rfq.status !== "closed") {
      throw new BadRequestException("Only sent/responded/closed RFQs can start a new round");
    }

    const next = await this.prisma.requestForQuote.create({
      data: {
        tenantId,
        outletId: rfq.outletId,
        rfqNumber: await this.nextNumber(tenantId),
        title: `${rfq.title} (Round ${rfq.round + 1})`,
        description: rfq.description,
        status: "draft",
        round: rfq.round + 1,
        parentId: rfq.id,
        items: { create: rfq.items.map((i: any) => ({ productId: i.productId, quantity: i.quantity, budgetCost: i.budgetCost })) },
        suppliers: { create: rfq.suppliers.map((s: any) => ({ supplierId: s.supplierId })) },
      },
      include: { items: true, suppliers: true },
    });

    if (rfq.status === "responded") {
      await this.prisma.requestForQuote.update({ where: { id }, data: { status: "closed" } });
    }

    return next;
  }

  // ─── Supplier Portal (Phase 2) ───────────────────────────
  private async assertSupplierLink(tenantId: string, supplierId: string, rfqId: string) {
    const link = await this.prisma.rFQSupplier.findFirst({
      where: { rfqId, supplierId },
      include: {
        rfq: { include: { items: { include: { product: { select: { id: true, name: true, sku: true, unit: { select: { name: true } } } } } } } },
        quote: { include: { items: true } },
      },
    });
    if (!link) throw new NotFoundException("RFQ not found for this supplier");
    return link;
  }

  async portalList(tenantId: string, supplierId: string) {
    const links = await this.prisma.rFQSupplier.findMany({
      where: { supplierId },
      include: {
        rfq: {
          include: {
            items: { select: { id: true, quantity: true } },
            suppliers: { include: { supplier: { select: { id: true, name: true } } } },
          },
        },
        quote: { select: { id: true, status: true, totalAmount: true, submittedAt: true } },
      },
      orderBy: { rfq: { createdAt: "desc" } },
    });
    return links.map((l) => ({
      id: l.rfq.id,
      rfqNumber: l.rfq.rfqNumber,
      title: l.rfq.title,
      status: l.rfq.status,
      round: l.rfq.round,
      dueDate: l.rfq.dueDate,
      sentAt: l.rfq.sentAt,
      createdAt: l.rfq.createdAt,
      itemCount: l.rfq.items.reduce((s, i) => s + i.quantity, 0),
      myStatus: l.status,
      quote: l.quote,
    }));
  }

  async portalDetail(tenantId: string, supplierId: string, rfqId: string) {
    const link = await this.assertSupplierLink(tenantId, supplierId, rfqId);
    const rfq = await this.assertRfq(tenantId, rfqId);
    const comparison = this.buildComparison(rfq as any);
    return {
      ...rfq,
      myStatus: link.status,
      myQuote: link.quote,
      comparison,
    };
  }

  async portalAccept(tenantId: string, supplierId: string, rfqId: string) {
    const link = await this.assertSupplierLink(tenantId, supplierId, rfqId);
    if (link.status === "quoted") throw new BadRequestException("Already quoted for this RFQ");
    if (link.rfq.status !== "sent" && link.rfq.status !== "responded") throw new BadRequestException("This RFQ is no longer open");
    return this.prisma.rFQSupplier.update({
      where: { id: link.id },
      data: { status: "accepted", acceptedAt: new Date() },
    });
  }

  async portalDecline(tenantId: string, supplierId: string, rfqId: string) {
    const link = await this.assertSupplierLink(tenantId, supplierId, rfqId);
    if (link.status === "quoted") throw new BadRequestException("Cannot decline after quoting");
    return this.prisma.rFQSupplier.update({
      where: { id: link.id },
      data: { status: "declined", respondedAt: new Date() },
    });
  }

  async portalSubmitQuote(
    tenantId: string,
    supplierId: string,
    rfqId: string,
    data: {
      items: { productId: string; quantity: number; unitCost: number; leadTimeDays?: number }[];
      notes?: string;
      alternatives?: string;
      leadTimeDays?: number;
    },
  ) {
    const link = await this.assertSupplierLink(tenantId, supplierId, rfqId);
    if (link.rfq.status !== "sent" && link.rfq.status !== "responded") throw new BadRequestException("This RFQ is no longer open");
    if (!data.items?.length) throw new BadRequestException("Quote must include at least one item");

    const rfq = await this.assertRfq(tenantId, rfqId);
    const rfqItemMap = new Map(rfq.items.map((i: any) => [i.productId, i.quantity]));
    let totalAmount = 0;
    const quoteItems = data.items.map((i) => {
      if (!rfqItemMap.has(i.productId)) {
        throw new BadRequestException(`Product ${i.productId} is not part of this RFQ`);
      }
      const totalCost = round2(i.quantity * i.unitCost);
      totalAmount += totalCost;
      return {
        productId: i.productId,
        quantity: i.quantity,
        unitCost: i.unitCost,
        totalCost,
        leadTimeDays: i.leadTimeDays ?? data.leadTimeDays ?? null,
      };
    });

    const existingQuote = link.quote;
    const quoteData = {
      rfqSupplierId: link.id,
      rfqId,
      round: rfq.round,
      status: existingQuote ? "revised" : "submitted",
      notes: data.notes,
      alternatives: data.alternatives,
      leadTimeDays: data.leadTimeDays ?? null,
      totalAmount: round2(totalAmount),
      submittedAt: existingQuote?.submittedAt ?? new Date(),
      revisedAt: existingQuote ? new Date() : null,
    };

    let quote;
    if (existingQuote) {
      quote = await this.prisma.$transaction(async (tx) => {
        await tx.supplierQuoteItem.deleteMany({ where: { quoteId: existingQuote.id } });
        await tx.supplierQuoteItem.createMany({
          data: quoteItems.map((i) => ({ ...i, quoteId: existingQuote.id })),
        });
        return tx.supplierQuote.update({
          where: { id: existingQuote.id },
          data: quoteData,
          include: { items: true },
        });
      });
    } else {
      quote = await this.prisma.supplierQuote.create({
        data: {
          ...quoteData,
          items: { create: quoteItems },
        },
        include: { items: true },
      });
    }

    await this.prisma.rFQSupplier.update({
      where: { id: link.id },
      data: { status: "quoted", respondedAt: new Date() },
    });

    // Mark the RFQ as responded once at least one quote is in
    if (rfq.status === "sent") {
      const anyQuoted = await this.prisma.rFQSupplier.count({
        where: { rfqId, status: "quoted" },
      });
      if (anyQuoted > 0) {
        await this.prisma.requestForQuote.update({ where: { id: rfqId }, data: { status: "responded" } });
      }
    }

    return quote;
  }
}