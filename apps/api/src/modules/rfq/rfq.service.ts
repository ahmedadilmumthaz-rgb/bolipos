import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { PurchasingService } from "../purchasing/purchasing.service";
import { nextDocumentNumber } from "../../common/document-sequence.util";

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

@Injectable()
export class RfqService {
  constructor(
    private prisma: PrismaService,
    private purchasingService: PurchasingService,
  ) {}

  private async nextNumber(tenantId: string, outletId?: string | null): Promise<string> {
    return nextDocumentNumber(this.prisma, tenantId, outletId, "rfq", "RFQ");
  }

  private async assertRfq(tenantId: string, id: string) {
    const rfq = await this.prisma.requestForQuote.findFirst({
      where: { id, tenantId },
      include: {
        items: { include: { product: { select: { id: true, name: true, sku: true, unit: { select: { name: true } }, units: true } } } },
        suppliers: { include: { supplier: true, quote: { include: { items: true } } } },
        parent: { select: { rfqNumber: true, round: true } },
        purchaseRequest: { select: { id: true, prNumber: true } },
        purchaseOrders: { select: { id: true, poNumber: true, status: true, total: true } },
      },
    });
    if (!rfq) throw new NotFoundException("RFQ not found");
    return rfq;
  }

  private async validateSuppliers(tenantId: string, supplierIds: string[]) {
    if (!Array.isArray(supplierIds) || supplierIds.length === 0) throw new BadRequestException("Select at least one supplier");
    const unique = [...new Set(supplierIds)];
    const suppliers = await this.prisma.supplier.findMany({ where: { id: { in: unique }, tenantId }, select: { id: true } });
    const found = new Set(suppliers.map((s) => s.id));
    const missing = unique.filter((id) => !found.has(id));
    if (missing.length) throw new BadRequestException("One or more suppliers do not belong to this business");
    return unique;
  }

  private async normalizeItems(tenantId: string, items: any[]) {
    if (!Array.isArray(items) || items.length === 0) throw new BadRequestException("At least one item is required");
    const normalized: any[] = [];
    for (const item of items) {
      let product: any = null;
      if (item.productId) {
        product = await this.prisma.product.findFirst({
          where: { id: item.productId, tenantId },
          select: { id: true, name: true, unit: { select: { name: true } }, units: true },
        });
        if (!product) throw new NotFoundException("Product not found");
      }
      const productName = String(item.productName || product?.name || "").trim();
      if (!item.productId && !productName) throw new BadRequestException("Each RFQ item needs a product or free-text item name");
      const purchaseUnit = item.purchaseUnit || item.unitName || product?.unit?.name || null;
      let conversionFactor = Number(item.conversionFactor);
      if (!conversionFactor || conversionFactor <= 0) {
        conversionFactor = 1;
        if (product && purchaseUnit) {
          const unit = (product.units || []).find((u: any) => u.name.toLowerCase() === String(purchaseUnit).toLowerCase());
          if (unit?.scale > 0) conversionFactor = unit.scale;
        }
      }
      const quantity = Number(item.quantity);
      if (!quantity || quantity <= 0) throw new BadRequestException("Item quantity must be greater than zero");
      normalized.push({
        productId: item.productId || null,
        productName: productName || product?.name || "Item",
        quantity,
        unitName: item.unitName || purchaseUnit,
        purchaseUnit,
        conversionFactor,
        budgetCost: item.budgetCost ?? null,
        notes: item.notes || null,
      });
    }
    return normalized;
  }

  // ─── CRUD ────────────────────────────────────────────────────────────────

  async findAll(tenantId: string, status?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;
    const list = await this.prisma.requestForQuote.findMany({
      where,
      include: {
        items: { select: { id: true, quantity: true } },
        suppliers: { include: { supplier: { select: { id: true, name: true } } } },
        purchaseRequest: { select: { id: true, prNumber: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return list.map((r) => ({
      id: r.id, rfqNumber: r.rfqNumber, title: r.title, status: r.status, round: r.round,
      dueDate: r.dueDate, sentAt: r.sentAt, awardedAt: r.awardedAt, createdAt: r.createdAt,
      itemCount: r.items.length,
      quantityTotal: r.items.reduce((s, i) => s + i.quantity, 0),
      purchaseRequest: r.purchaseRequest,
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
    outletId: string | undefined | null,
    data: {
      title: string;
      description?: string;
      dueDate?: string;
      notes?: string;
      purchaseRequestId?: string;
      deliveryAddress?: string; boatName?: string; island?: string; islandCode?: string; contactNumber?: string;
      packageLabel?: string; packageInstructions?: string;
      items: any[];
      supplierIds: string[];
    },
  ) {
    if (!data.title?.trim()) throw new BadRequestException("Title is required");
    const items = await this.normalizeItems(tenantId, data.items);
    const supplierIds = await this.validateSuppliers(tenantId, data.supplierIds || []);
    if (data.purchaseRequestId) {
      const pr = await this.prisma.purchaseRequest.findFirst({ where: { id: data.purchaseRequestId, tenantId } });
      if (!pr) throw new NotFoundException("Purchase request not found");
    }
    const rfqNumber = await this.nextNumber(tenantId, outletId);
    return this.prisma.requestForQuote.create({
      data: {
        tenantId,
        outletId: outletId || null,
        purchaseRequestId: data.purchaseRequestId || null,
        rfqNumber,
        title: data.title.trim(),
        description: data.description,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        notes: data.notes,
        deliveryAddress: data.deliveryAddress,
        boatName: data.boatName,
        island: data.island,
        islandCode: data.islandCode,
        contactNumber: data.contactNumber,
        packageLabel: data.packageLabel,
        packageInstructions: data.packageInstructions,
        items: { create: items },
        suppliers: { create: supplierIds.map((sid) => ({ supplierId: sid })) },
      },
      include: { items: true, suppliers: true },
    });
  }

  async createFromPurchaseRequest(
    tenantId: string,
    outletId: string | undefined | null,
    prId: string,
    data: { title?: string; dueDate?: string; notes?: string; supplierIds?: string[] },
  ) {
    const pr = await this.prisma.purchaseRequest.findFirst({
      where: { id: prId, tenantId },
      include: { items: true, supplier: true },
    });
    if (!pr) throw new NotFoundException("Purchase request not found");
    let supplierIds: string[] = Array.isArray(data?.supplierIds) ? data.supplierIds : [];
    if (supplierIds.length === 0) {
      try {
        const parsed = JSON.parse(pr.supplierIds || "[]");
        if (Array.isArray(parsed)) supplierIds = parsed;
      } catch { /* ignore */ }
    }
    if (supplierIds.length === 0 && pr.supplierId) supplierIds = [pr.supplierId];
    if (supplierIds.length === 0) throw new BadRequestException("Select at least one supplier for the RFQ");

    const rfq = await this.create(tenantId, outletId || (pr as any).outletId, {
      title: data?.title?.trim() || `RFQ — ${pr.prNumber}`,
      dueDate: data?.dueDate,
      notes: data?.notes || pr.notes || undefined,
      purchaseRequestId: pr.id,
      deliveryAddress: pr.deliveryAddress || undefined,
      boatName: pr.boatName || undefined,
      island: pr.island || undefined,
      islandCode: pr.islandCode || undefined,
      contactNumber: pr.contactNumber || undefined,
      packageLabel: pr.packageLabel || undefined,
      packageInstructions: pr.packageInstructions || undefined,
      items: pr.items.map((i) => ({
        productId: i.productId || undefined,
        productName: i.productName,
        quantity: i.orderedQty ?? i.suggestedQty ?? 1,
        unitName: i.unitName || undefined,
        purchaseUnit: i.purchaseUnit || undefined,
        conversionFactor: i.conversionFactor || 1,
        budgetCost: undefined,
        notes: i.notes || undefined,
      })),
      supplierIds,
    });
    await this.prisma.purchaseRequest.update({ where: { id: pr.id }, data: { status: "sent_to_supplier" } });
    return rfq;
  }

  async update(
    tenantId: string,
    id: string,
    data: {
      title?: string;
      description?: string;
      dueDate?: string;
      notes?: string;
      items?: any[];
      supplierIds?: string[];
      deliveryAddress?: string; boatName?: string; island?: string; islandCode?: string; contactNumber?: string;
      packageLabel?: string; packageInstructions?: string;
    },
  ) {
    const rfq = await this.assertRfq(tenantId, id);
    if (rfq.status !== "draft") throw new BadRequestException("Only draft RFQs can be edited");

    const updateData: any = {};
    if (data.title) updateData.title = data.title.trim();
    if (data.description !== undefined) updateData.description = data.description;
    if (data.dueDate !== undefined) updateData.dueDate = data.dueDate ? new Date(data.dueDate) : null;
    if (data.notes !== undefined) updateData.notes = data.notes;
    for (const key of ["deliveryAddress", "boatName", "island", "islandCode", "contactNumber", "packageLabel", "packageInstructions"] as const) {
      if ((data as any)[key] !== undefined) updateData[key] = (data as any)[key];
    }

    if (data.items) {
      const items = await this.normalizeItems(tenantId, data.items);
      await this.prisma.rfqItem.deleteMany({ where: { rfqId: id } });
      await this.prisma.rfqItem.createMany({ data: items.map((i) => ({ ...i, rfqId: id })) });
    }
    if (data.supplierIds) {
      const supplierIds = await this.validateSuppliers(tenantId, data.supplierIds);
      const existing = rfq.suppliers.map((s: any) => s.supplierId);
      const quoted = rfq.suppliers.filter((s: any) => s.quote).map((s: any) => s.supplierId);
      const toAdd = supplierIds.filter((s) => !existing.includes(s));
      await this.prisma.rFQSupplier.deleteMany({ where: { rfqId: id, status: "invited", ...(quoted.length ? { supplierId: { notIn: quoted } } : {}) } });
      if (toAdd.length) {
        await this.prisma.rFQSupplier.createMany({ data: toAdd.map((sid) => ({ rfqId: id, supplierId: sid })) });
      }
    }
    return this.prisma.requestForQuote.update({
      where: { id },
      data: updateData,
      include: { items: true, suppliers: true },
    });
  }

  // ─── Workflow ────────────────────────────────────────────────────────────

  async send(tenantId: string, id: string) {
    const rfq = await this.assertRfq(tenantId, id);
    if (rfq.status !== "draft") throw new BadRequestException("Only draft RFQs can be sent");
    const updated = await this.prisma.requestForQuote.update({
      where: { id },
      data: { status: "sent", sentAt: new Date() },
      include: { items: true, suppliers: true },
    });
    // Notify invited suppliers? Supplier portal polls; in-app buyer notifications are used on quote submit.
    return updated;
  }

  async close(tenantId: string, id: string) {
    const rfq = await this.assertRfq(tenantId, id);
    if (!["sent", "responded"].includes(rfq.status)) throw new BadRequestException("Only sent or responded RFQs can be closed");
    return this.prisma.requestForQuote.update({ where: { id }, data: { status: "closed" }, include: { items: true, suppliers: true } });
  }

  async cancel(tenantId: string, id: string) {
    const rfq = await this.assertRfq(tenantId, id);
    if (["awarded", "cancelled"].includes(rfq.status)) throw new BadRequestException(`Cannot cancel a ${rfq.status} RFQ`);
    return this.prisma.requestForQuote.update({ where: { id }, data: { status: "cancelled" }, include: { items: true, suppliers: true } });
  }

  // ─── Comparison matrix ───────────────────────────────────────────────────

  buildComparison(rfq: any) {
    const items = rfq.items || [];
    const suppliers = rfq.suppliers || [];
    const quotes = suppliers.filter((s: any) => s.quote).map((s: any) => s.quote);
    if (!quotes.length || !items.length) return { rows: [], columns: [], highlighted: null };
    const scores = new Map<string, number>();
    for (const s of suppliers) scores.set(s.supplierId, s.supplier.rating ? s.supplier.rating * 20 : 50);

    const rows = items.map((item: any) => {
      const cells = suppliers.map((s: any) => {
        const quote = s.quote;
        if (!quote) return { supplierId: s.supplierId, unitCost: null, leadTimeDays: null, hasQuote: false };
        const qi = quote.items?.find((x: any) =>
          (item.productId && x.productId === item.productId) ||
          (!item.productId && (x.productName || "") === (item.productName || ""))
        ) || quote.items?.find((x: any) => x.productId === item.productId);
        return {
          supplierId: s.supplierId,
          unitCost: qi ? qi.unitCost : null,
          quantity: qi ? qi.quantity : null,
          availability: qi ? qi.availability : null,
          leadTimeDays: qi ? qi.leadTimeDays ?? quote.leadTimeDays : quote.leadTimeDays,
          hasQuote: !!qi,
        };
      });
      const quoted = cells.filter((c: any) => c.unitCost != null);
      const minCost = quoted.length ? Math.min(...quoted.map((c: any) => c.unitCost)) : null;
      return {
        productId: item.productId,
        productName: item.product?.name || item.productName || "Item",
        quantity: item.quantity,
        unitName: item.unitName || item.product?.unit?.name || null,
        budgetCost: item.budgetCost ?? null,
        cells: cells.map((c: any) => ({ ...c, isLowest: minCost != null && c.unitCost != null && Math.abs(c.unitCost - minCost) < 0.005 })),
      };
    });

    const columns = suppliers.map((s: any) => {
      const quote = s.quote;
      let avgLead: number | null = null;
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
        attachmentUrl: quote?.attachmentUrl ?? null,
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

  // ─── Award & convert to PO ───────────────────────────────────────────────

  async award(
    tenantId: string,
    id: string,
    rfqSupplierId: string,
    outletId?: string | null,
    options?: { items?: { productId?: string; productName?: string; quantity?: number; unitCost?: number }[]; notes?: string; sendNow?: boolean; userId?: string },
  ) {
    const rfq = await this.assertRfq(tenantId, id);
    if (!["sent", "responded", "closed"].includes(rfq.status)) throw new BadRequestException(`Cannot award a ${rfq.status} RFQ`);
    const supplierLink = rfq.suppliers.find((s: any) => s.id === rfqSupplierId);
    if (!supplierLink) throw new BadRequestException("RFQ supplier not found");
    const quote = supplierLink.quote;
    if (!quote) throw new BadRequestException("That supplier has not submitted a quote");

    const quoteItems = quote.items || [];
    let selected: any[] = [];
    if (options?.items?.length) {
      selected = options.items.map((input) => {
        const qi = quoteItems.find((x: any) =>
          (input.productId && x.productId === input.productId) ||
          (input.productName && (x.productName || "") === input.productName)
        );
        if (!qi) throw new BadRequestException("Selected award line is not part of the supplier quotation");
        const rfqItem = rfq.items.find((ri: any) =>
          (qi.productId && ri.productId === qi.productId) ||
          (!qi.productId && (ri.productName || "") === (qi.productName || ""))
        );
        return {
          productId: qi.productId || rfqItem?.productId || undefined,
          productName: qi.productName || rfqItem?.productName || rfqItem?.product?.name || undefined,
          quantity: input.quantity ?? qi.quantity,
          unitCost: input.unitCost ?? qi.unitCost,
          unitName: qi.unitName || rfqItem?.unitName || undefined,
          purchaseUnit: rfqItem?.purchaseUnit || rfqItem?.unitName || undefined,
          conversionFactor: rfqItem?.conversionFactor || 1,
        };
      });
    } else {
      selected = quoteItems.map((qi: any) => {
        const rfqItem = rfq.items.find((ri: any) =>
          (qi.productId && ri.productId === qi.productId) ||
          (!qi.productId && (ri.productName || "") === (qi.productName || ""))
        );
        return {
          productId: qi.productId || rfqItem?.productId || undefined,
          productName: qi.productName || rfqItem?.productName || rfqItem?.product?.name || undefined,
          quantity: qi.quantity,
          unitCost: qi.unitCost,
          unitName: qi.unitName || rfqItem?.unitName || undefined,
          purchaseUnit: rfqItem?.purchaseUnit || rfqItem?.unitName || undefined,
          conversionFactor: rfqItem?.conversionFactor || 1,
        };
      });
    }

    const po = await this.purchasingService.createPO(
      tenantId,
      {
        supplierId: supplierLink.supplierId,
        items: selected,
        notes: options?.notes || `${rfq.rfqNumber} — awarded to ${supplierLink.supplier.name}`,
        deliveryAddress: rfq.deliveryAddress || undefined,
        boatName: rfq.boatName || undefined,
        island: rfq.island || undefined,
        islandCode: rfq.islandCode || undefined,
        contactNumber: rfq.contactNumber || undefined,
        packageLabel: rfq.packageLabel || undefined,
        packageInstructions: rfq.packageInstructions || undefined,
      },
      outletId,
      options?.userId,
    );

    const awarded = await this.prisma.requestForQuote.update({
      where: { id },
      data: { status: "awarded", awardedSupplierId: supplierLink.supplierId, awardedAt: new Date() },
    });
    await this.prisma.purchaseOrder.update({ where: { id: po.id }, data: { rfqId: id } });

    let finalPo: any = po;
    if (options?.sendNow) {
      try {
        const submitted = await this.purchasingService.submitPO(po.id, tenantId, outletId, options?.userId);
        finalPo = submitted;
        if (submitted.status === "approved") {
          finalPo = await this.purchasingService.updatePOStatus(po.id, tenantId, "sent", options?.userId);
        }
      } catch {
        finalPo = await this.purchasingService.findOnePO(po.id, tenantId);
      }
    }
    return { rfq: awarded, purchaseOrder: finalPo };
  }

  async startNextRound(tenantId: string, id: string) {
    const rfq = await this.assertRfq(tenantId, id);
    if (!["sent", "responded", "closed"].includes(rfq.status)) throw new BadRequestException("Only sent/responded/closed RFQs can start a new round");
    const next = await this.prisma.requestForQuote.create({
      data: {
        tenantId,
        outletId: rfq.outletId,
        purchaseRequestId: rfq.purchaseRequestId,
        rfqNumber: await this.nextNumber(tenantId, rfq.outletId),
        title: `${rfq.title} (Round ${rfq.round + 1})`,
        description: rfq.description,
        status: "draft",
        round: rfq.round + 1,
        parentId: rfq.id,
        deliveryAddress: rfq.deliveryAddress,
        boatName: rfq.boatName,
        island: rfq.island,
        islandCode: rfq.islandCode,
        contactNumber: rfq.contactNumber,
        packageLabel: rfq.packageLabel,
        packageInstructions: rfq.packageInstructions,
        items: {
          create: rfq.items.map((i: any) => ({
            productId: i.productId, productName: i.productName, quantity: i.quantity,
            unitName: i.unitName, purchaseUnit: i.purchaseUnit, conversionFactor: i.conversionFactor,
            budgetCost: i.budgetCost, notes: i.notes,
          })),
        },
        suppliers: { create: rfq.suppliers.map((s: any) => ({ supplierId: s.supplierId })) },
      },
      include: { items: true, suppliers: true },
    });
    if (rfq.status === "responded") await this.prisma.requestForQuote.update({ where: { id }, data: { status: "closed" } });
    return next;
  }

  // ─── Supplier portal ──────────────────────────────────────────────────────

  private async assertSupplierLink(tenantId: string, supplierId: string, rfqId: string) {
    const link = await this.prisma.rFQSupplier.findFirst({
      where: { rfqId, supplierId, rfq: { tenantId } },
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
      where: { supplierId, rfq: { tenantId } },
      include: {
        rfq: { include: { items: { select: { id: true, quantity: true } } } },
        quote: { select: { id: true, status: true, totalAmount: true, submittedAt: true } },
      },
      orderBy: { rfq: { createdAt: "desc" } },
    });
    return links.map((l) => ({
      id: l.rfq.id, rfqNumber: l.rfq.rfqNumber, title: l.rfq.title, status: l.rfq.status,
      round: l.rfq.round, dueDate: l.rfq.dueDate, sentAt: l.rfq.sentAt, createdAt: l.rfq.createdAt,
      itemCount: l.rfq.items.length, myStatus: l.status, quote: l.quote,
    }));
  }

  async portalDetail(tenantId: string, supplierId: string, rfqId: string) {
    const link = await this.assertSupplierLink(tenantId, supplierId, rfqId);
    // Strict supplier isolation: never return competing quotes, comparison
    // matrices, other suppliers or internal notes to a supplier.
    return {
      id: link.rfq.id,
      rfqNumber: link.rfq.rfqNumber,
      title: link.rfq.title,
      description: link.rfq.description,
      status: link.rfq.status,
      round: link.rfq.round,
      dueDate: link.rfq.dueDate,
      notes: link.rfq.notes,
      deliveryAddress: link.rfq.deliveryAddress,
      boatName: link.rfq.boatName,
      island: link.rfq.island,
      islandCode: link.rfq.islandCode,
      contactNumber: link.rfq.contactNumber,
      packageLabel: link.rfq.packageLabel,
      packageInstructions: link.rfq.packageInstructions,
      createdAt: link.rfq.createdAt,
      items: link.rfq.items,
      myStatus: link.status,
      myQuote: link.quote,
    };
  }

  async portalAccept(tenantId: string, supplierId: string, rfqId: string) {
    const link = await this.assertSupplierLink(tenantId, supplierId, rfqId);
    if (link.status === "quoted") throw new BadRequestException("Already quoted for this RFQ");
    if (!["sent", "responded"].includes(link.rfq.status)) throw new BadRequestException("This RFQ is no longer open");
    return this.prisma.rFQSupplier.update({ where: { id: link.id }, data: { status: "accepted", acceptedAt: new Date() } });
  }

  async portalDecline(tenantId: string, supplierId: string, rfqId: string) {
    const link = await this.assertSupplierLink(tenantId, supplierId, rfqId);
    if (link.status === "quoted") throw new BadRequestException("Cannot decline after quoting");
    return this.prisma.rFQSupplier.update({ where: { id: link.id }, data: { status: "declined", respondedAt: new Date() } });
  }

  async portalSubmitQuote(
    tenantId: string,
    supplierId: string,
    rfqId: string,
    data: {
      items: { productId?: string; productName?: string; quantity?: number; unitCost: number; leadTimeDays?: number; availability?: string; notes?: string }[];
      notes?: string;
      alternatives?: string;
      attachmentUrl?: string;
      leadTimeDays?: number;
    },
  ) {
    const link = await this.assertSupplierLink(tenantId, supplierId, rfqId);
    if (!["sent", "responded"].includes(link.rfq.status)) throw new BadRequestException("This RFQ is no longer open");
    if (!data.items?.length) throw new BadRequestException("Quote must include at least one item");
    const rfqItems = link.rfq.items;
    const findRfqItem = (i: any) => rfqItems.find((ri: any) =>
      (i.productId && ri.productId === i.productId) ||
      (!i.productId && i.productName && (ri.productName || ri.product?.name || "") === i.productName)
    );
    let totalAmount = 0;
    const seen = new Set<string>();
    const quoteItems = data.items.map((i) => {
      const rfqItem = findRfqItem(i);
      if (!rfqItem) throw new BadRequestException("Quoted item is not part of this RFQ");
      const key = rfqItem.id;
      if (seen.has(key)) throw new BadRequestException("Duplicate item in quote");
      seen.add(key);
      const requestedQty = Number(rfqItem.quantity);
      const quotedQty = i.quantity !== undefined && i.quantity !== null ? Number(i.quantity) : requestedQty;
      if (Math.abs(quotedQty - requestedQty) > 0.0001) {
        throw new BadRequestException(`Quoted quantity (${quotedQty}) must match requested quantity (${requestedQty}); use availability/notes for partial supply`);
      }
      const unitCost = Number(i.unitCost);
      if (!unitCost || unitCost <= 0) throw new BadRequestException("Each quoted item needs a positive unit price");
      const totalCost = round2(requestedQty * unitCost);
      totalAmount += totalCost;
      return {
        productId: rfqItem.productId || null,
        productName: rfqItem.product?.name || rfqItem.productName || null,
        quantity: requestedQty,
        unitName: rfqItem.unitName || rfqItem.product?.unit?.name || null,
        availability: i.availability || null,
        unitCost,
        totalCost,
        leadTimeDays: i.leadTimeDays ?? data.leadTimeDays ?? null,
        notes: i.notes || null,
      };
    });

    const existingQuote = link.quote;
    const quoteData = {
      rfqSupplierId: link.id,
      rfqId,
      round: link.rfq.round,
      status: existingQuote ? "revised" : "submitted",
      notes: data.notes,
      alternatives: data.alternatives,
      attachmentUrl: data.attachmentUrl || null,
      leadTimeDays: data.leadTimeDays ?? null,
      totalAmount: round2(totalAmount),
      submittedAt: existingQuote?.submittedAt ?? new Date(),
      revisedAt: existingQuote ? new Date() : null,
    };

    let quote;
    if (existingQuote) {
      quote = await this.prisma.$transaction(async (tx) => {
        await tx.supplierQuoteItem.deleteMany({ where: { quoteId: existingQuote.id } });
        await tx.supplierQuoteItem.createMany({ data: quoteItems.map((i) => ({ ...i, quoteId: existingQuote.id })) });
        return tx.supplierQuote.update({ where: { id: existingQuote.id }, data: quoteData, include: { items: true } });
      });
    } else {
      quote = await this.prisma.supplierQuote.create({
        data: { ...quoteData, items: { create: quoteItems } },
        include: { items: true },
      });
    }

    await this.prisma.rFQSupplier.update({ where: { id: link.id }, data: { status: "quoted", respondedAt: new Date() } });
    if (link.rfq.status === "sent") {
      await this.prisma.requestForQuote.update({ where: { id: rfqId }, data: { status: "responded" } });
    }

    // Notify the buyer's tenant users (in-app notification).
    await this.prisma.notification.create({
      data: {
        tenantId,
        type: "quote_submitted",
        title: `Quotation received for ${link.rfq.rfqNumber}`,
        message: `${link.rfq.title} — ${quote.totalAmount.toLocaleString()}`,
        link: `/rfqs/${rfqId}`,
      },
    }).catch(() => {});
    return quote;
  }
}
