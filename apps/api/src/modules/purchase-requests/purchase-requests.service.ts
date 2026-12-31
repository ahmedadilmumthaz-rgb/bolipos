import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { nextCounter, getSettingsForContext } from "../../common/outlet.util";
import { nextDocumentNumber } from "../../common/document-sequence.util";
import { PurchasingService } from "../purchasing/purchasing.service";

@Injectable()
export class PurchaseRequestsService {
  constructor(
    private prisma: PrismaService,
    private purchasingService: PurchasingService,
  ) {}

  async findAll(tenantId: string, status?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;
    return this.prisma.purchaseRequest.findMany({
      where,
      include: { supplier: { select: { id: true, name: true } }, items: true, rfqs: { select: { id: true, rfqNumber: true, status: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOne(id: string, tenantId: string) {
    const pr = await this.prisma.purchaseRequest.findFirst({
      where: { id, tenantId },
      include: {
        supplier: true,
        items: { include: { product: { select: { name: true, sku: true, unit: { select: { name: true } }, units: true } } } },
        rfqs: { select: { id: true, rfqNumber: true, status: true } },
      },
    });
    if (!pr) throw new NotFoundException("Purchase request not found");
    return pr;
  }

  async generatePrNumber(tenantId: string, outletId?: string | null): Promise<string> {
    const num = await nextCounter(this.prisma, tenantId, outletId, "prPrefix", "prNextNumber", "PR");
    return `${num}`;
  }

  private normalizeItem(item: any, product?: any) {
    const productId = item.productId || null;
    const productName = String(item.productName || product?.name || "").trim();
    if (!productId && !productName) throw new BadRequestException("Each item needs a product or a free-text item name");
    const qty = item.orderedQty ?? item.suggestedQty ?? item.quantity ?? 1;
    return {
      productId,
      productName: productName || product?.name || "Item",
      unitName: item.unitName || product?.unit?.name || null,
      purchaseUnit: item.purchaseUnit || item.unitName || product?.unit?.name || null,
      conversionFactor: Number(item.conversionFactor) > 0 ? Number(item.conversionFactor) : 1,
      currentStock: Number(item.currentStock) || 0,
      reorderLevel: item.reorderLevel ?? null,
      targetStock: item.targetStock ?? null,
      suggestedQty: Number(item.suggestedQty ?? qty) || 1,
      orderedQty: item.orderedQty !== undefined && item.orderedQty !== null ? Number(item.orderedQty) : Number(qty) || 1,
      lastSupplierId: item.lastSupplierId || null,
      notes: item.notes || null,
    };
  }

  async create(tenantId: string, outletId: string | null | undefined, data: any) {
    const itemsInput = Array.isArray(data.items) ? data.items : [];
    if (itemsInput.length === 0) throw new BadRequestException("At least one item is required");
    const prepared: any[] = [];
    for (const item of itemsInput) {
      let product: any = null;
      if (item.productId) {
        product = await this.prisma.product.findFirst({ where: { id: item.productId, tenantId }, include: { unit: true } });
        if (!product) throw new NotFoundException("Product not found");
      }
      prepared.push(this.normalizeItem(item, product));
    }
    if (data.supplierId) {
      const sup = await this.prisma.supplier.findFirst({ where: { id: data.supplierId, tenantId }, select: { id: true } });
      if (!sup) throw new NotFoundException("Supplier not found");
    }
    const attachments = data.attachments
      ? (typeof data.attachments === "string" ? data.attachments : JSON.stringify(data.attachments))
      : null;
    const supplierIds = data.supplierIds
      ? (typeof data.supplierIds === "string" ? data.supplierIds : JSON.stringify(data.supplierIds))
      : null;
    return this.prisma.$transaction(async (tx) => {
      const prNumber = await nextDocumentNumber(tx, tenantId, outletId, "purchase_request", "PR");
      return tx.purchaseRequest.create({
        data: {
          tenantId,
          prNumber,
          status: "draft",
          supplierId: data.supplierId || null,
          supplierIds,
          deliveryAddress: data.deliveryAddress || null,
          boatName: data.boatName || null,
          island: data.island || null,
          islandCode: data.islandCode || null,
          contactNumber: data.contactNumber || null,
          packageLabel: data.packageLabel || null,
          packageInstructions: typeof data.packageInstructions === "string" ? data.packageInstructions : (data.packageInstructions ? JSON.stringify(data.packageInstructions) : null),
          attachments,
          notes: data.notes || null,
          items: { create: prepared },
        },
        include: { supplier: { select: { id: true, name: true } }, items: true },
      });
    });
  }

  async autoGenerate(tenantId: string, outletId?: string | null) {
    const settings = await getSettingsForContext(this.prisma, tenantId, outletId);
    const products = await this.prisma.product.findMany({
      where: { tenantId, trackStock: true },
      select: { id: true, name: true, stock: true, reorderLevel: true, targetStock: true, minimumOrderQty: true, orderMultiple: true, preferredSupplierId: true, unit: { select: { name: true } } },
    });
    const existingPRItems = await this.prisma.purchaseRequestItem.findMany({
      where: { purchaseRequest: { tenantId, status: { in: ["draft", "sent_to_supplier"] } } },
      select: { productId: true },
    });
    const existingProductIds = new Set(existingPRItems.map((i) => i.productId).filter(Boolean));
    const toGenerate = products.filter((p) => {
      if (existingProductIds.has(p.id)) return false;
      if (p.stock <= 0) return true;
      if (p.reorderLevel != null && p.stock <= p.reorderLevel) return true;
      return false;
    });
    const bySupplier: Record<string, typeof toGenerate> = {};
    for (const p of toGenerate) {
      const sid = p.preferredSupplierId || "unassigned";
      if (!bySupplier[sid]) bySupplier[sid] = [];
      bySupplier[sid].push(p);
    }
    const created: string[] = [];
    for (const [supplierId, items] of Object.entries(bySupplier)) {
      const prNumber = await nextDocumentNumber(this.prisma, tenantId, outletId, "purchase_request", "PR");
      const pr = await this.prisma.purchaseRequest.create({
        data: {
          tenantId, prNumber, status: "draft",
          supplierId: supplierId !== "unassigned" ? supplierId : null,
          packageLabel: settings?.defaultPackageLabel || undefined,
          packageInstructions: settings?.defaultPackageInstructions || undefined,
          items: {
            create: items.map((p) => {
              const target = p.targetStock ?? p.reorderLevel ?? 10;
              const currentStock = p.stock;
              let suggestedQty = Math.max(0, target - currentStock);
              if (p.minimumOrderQty && suggestedQty < p.minimumOrderQty) suggestedQty = p.minimumOrderQty;
              if (p.orderMultiple && p.orderMultiple > 1) suggestedQty = Math.ceil(suggestedQty / p.orderMultiple) * p.orderMultiple;
              return {
                productId: p.id, productName: p.name, currentStock,
                unitName: p.unit?.name || null, purchaseUnit: p.unit?.name || null, conversionFactor: 1,
                reorderLevel: p.reorderLevel ?? 0, targetStock: p.targetStock,
                suggestedQty: suggestedQty || 1, orderedQty: suggestedQty || 1,
              };
            }),
          },
        },
        include: { supplier: { select: { id: true, name: true } }, items: true },
      });
      created.push(pr.id);
    }
    return { created: created.length, prIds: created };
  }

  async update(id: string, tenantId: string, data: any) {
    const pr = await this.findOne(id, tenantId);
    if (pr.status !== "draft") throw new BadRequestException("Only draft PRs can be edited");

    if (data.packageInstructions !== undefined && data.packageInstructions !== null) {
      const val = data.packageInstructions;
      if (typeof val === "string") {
        try { JSON.parse(val); } catch {
          data.packageInstructions = JSON.stringify(val.split(",").map((s: string) => s.trim()).filter(Boolean));
        }
      } else if (Array.isArray(val)) {
        data.packageInstructions = JSON.stringify(val);
      }
    }
    if (data.attachments !== undefined && !(typeof data.attachments === "string")) {
      data.attachments = JSON.stringify(data.attachments || []);
    }
    if (data.supplierIds !== undefined && !(typeof data.supplierIds === "string")) {
      data.supplierIds = JSON.stringify(Array.isArray(data.supplierIds) ? data.supplierIds : []);
    }

    const updateData: any = {};
    for (const key of ["supplierId", "supplierIds", "deliveryAddress", "boatName", "island", "islandCode", "contactNumber", "packageLabel", "packageInstructions", "attachments", "notes"]) {
      if (data[key] !== undefined) updateData[key] = data[key];
    }

    return this.prisma.$transaction(async (tx) => {
      if (data.items) {
        const prepared: any[] = [];
        for (const item of data.items) {
          let product: any = null;
          if (item.productId) {
            product = await tx.product.findFirst({ where: { id: item.productId, tenantId }, include: { unit: true } });
            if (!product) throw new NotFoundException("Product not found");
          }
          prepared.push(this.normalizeItem(item, product));
        }
        await tx.purchaseRequestItem.deleteMany({ where: { purchaseRequestId: id } });
        if (prepared.length > 0) {
          await tx.purchaseRequestItem.createMany({ data: prepared.map((item) => ({ ...item, purchaseRequestId: id })) });
        }
      }
      if (Object.keys(updateData).length > 0) {
        // Validate supplier ownership when changed
        if (updateData.supplierId) {
          const sup = await tx.supplier.findFirst({ where: { id: updateData.supplierId, tenantId }, select: { id: true } });
          if (!sup) throw new NotFoundException("Supplier not found");
        }
        await tx.purchaseRequest.update({ where: { id }, data: updateData });
      }
      return this.findOne(id, tenantId);
    });
  }

  async createFromSuggestions(
    tenantId: string,
    outletId: string | null | undefined,
    items: { productId: string; quantity: number; unitCost?: number; currentStock?: number }[],
  ) {
    if (!items?.length) throw new BadRequestException("At least one item is required");
    const settings = await getSettingsForContext(this.prisma, tenantId, outletId);
    const ids = items.map((i) => i.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids }, tenantId },
      select: { id: true, name: true, preferredSupplierId: true, unit: { select: { name: true } } },
    });
    const productById = new Map(products.map((p) => [p.id, p]));
    const bySupplier: Record<string, typeof items> = {};
    for (const it of items) {
      const sid = productById.get(it.productId)?.preferredSupplierId || "unassigned";
      if (!bySupplier[sid]) bySupplier[sid] = [];
      bySupplier[sid].push(it);
    }
    const created: string[] = [];
    for (const [supplierId, group] of Object.entries(bySupplier)) {
      const prNumber = await nextDocumentNumber(this.prisma, tenantId, outletId, "purchase_request", "PR");
      const pr = await this.prisma.purchaseRequest.create({
        data: {
          tenantId, prNumber, status: "draft",
          supplierId: supplierId !== "unassigned" ? supplierId : null,
          packageLabel: settings?.defaultPackageLabel || undefined,
          packageInstructions: settings?.defaultPackageInstructions || undefined,
          items: {
            create: group.map((it) => ({
              productId: it.productId,
              productName: productById.get(it.productId)?.name || "",
              unitName: productById.get(it.productId)?.unit?.name || null,
              purchaseUnit: productById.get(it.productId)?.unit?.name || null,
              conversionFactor: 1,
              currentStock: it.currentStock ?? 0,
              suggestedQty: it.quantity,
              orderedQty: it.quantity,
            })),
          },
        },
        include: { supplier: { select: { id: true, name: true } }, items: true },
      });
      created.push(pr.id);
    }
    return { created: created.length, prIds: created };
  }

  async markSent(id: string, tenantId: string) {
    const pr = await this.findOne(id, tenantId);
    if (pr.status !== "draft") throw new BadRequestException("Only draft PRs can be marked as sent");
    return this.prisma.purchaseRequest.update({ where: { id }, data: { status: "sent_to_supplier" } });
  }

  async revertToDraft(id: string, tenantId: string) {
    const pr = await this.findOne(id, tenantId);
    if (pr.status !== "sent_to_supplier") throw new BadRequestException("Only sent PRs can be reverted");
    return this.prisma.purchaseRequest.update({ where: { id }, data: { status: "draft" } });
  }

  async convertToPO(
    id: string,
    tenantId: string,
    data: {
      items: { productId?: string; productName?: string; quantity: number; unitCost: number; unitName?: string; purchaseUnit?: string; conversionFactor?: number }[];
      notes?: string;
      supplierId?: string;
      deliveryAddress?: string; boatName?: string; island?: string; islandCode?: string; contactNumber?: string;
      packageLabel?: string; packageInstructions?: string;
    },
    outletId?: string | null,
    userId?: string,
  ) {
    const pr = await this.findOne(id, tenantId);
    if (!["draft", "sent_to_supplier"].includes(pr.status)) throw new BadRequestException("PR must be draft or sent");
    const supplierId = data.supplierId || pr.supplierId;
    if (!supplierId) throw new BadRequestException("PR must have a supplier");
    if (!data.items?.length) throw new BadRequestException("At least one item with cost is required");

    const po = await this.purchasingService.createPO(
      tenantId,
      {
        supplierId,
        notes: data.notes || pr.notes || undefined,
        items: data.items.map((i) => ({
          productId: i.productId || undefined,
          productName: i.productName || undefined,
          quantity: i.quantity,
          unitCost: i.unitCost,
          unitName: i.unitName,
          purchaseUnit: i.purchaseUnit || i.unitName,
          conversionFactor: i.conversionFactor,
        })),
        deliveryAddress: data.deliveryAddress ?? pr.deliveryAddress ?? undefined,
        boatName: data.boatName ?? pr.boatName ?? undefined,
        island: data.island ?? pr.island ?? undefined,
        islandCode: data.islandCode ?? pr.islandCode ?? undefined,
        contactNumber: data.contactNumber ?? pr.contactNumber ?? undefined,
        packageLabel: data.packageLabel ?? pr.packageLabel ?? undefined,
        packageInstructions: data.packageInstructions ?? pr.packageInstructions ?? undefined,
      },
      outletId,
      userId,
    );
    await this.prisma.purchaseRequest.update({ where: { id }, data: { status: "converted_to_po" } });
    await this.prisma.purchaseOrder.update({ where: { id: po.id }, data: { purchaseRequests: { connect: { id } } } });
    return po;
  }

  async remove(id: string, tenantId: string) {
    const pr = await this.findOne(id, tenantId);
    if (pr.status === "converted_to_po") throw new BadRequestException("Cannot delete converted PR");
    return this.prisma.purchaseRequest.delete({ where: { id } });
  }
}
