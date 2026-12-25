import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { nextCounter, getSettingsForContext } from "../../common/outlet.util";

@Injectable()
export class PurchaseRequestsService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string, status?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;
    return this.prisma.purchaseRequest.findMany({
      where,
      include: { supplier: { select: { id: true, name: true } }, items: true },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOne(id: string, tenantId: string) {
    const pr = await this.prisma.purchaseRequest.findFirst({
      where: { id, tenantId },
      include: { supplier: true, items: { include: { product: { select: { name: true, sku: true } } } } },
    });
    if (!pr) throw new NotFoundException("Purchase request not found");
    return pr;
  }

  async generatePrNumber(tenantId: string, outletId?: string | null): Promise<string> {
    const num = await nextCounter(this.prisma, tenantId, outletId, "prPrefix", "prNextNumber", "PR");
    return `${num}`;
  }

  async autoGenerate(tenantId: string, outletId?: string | null) {
    const settings = await getSettingsForContext(this.prisma, tenantId, outletId);

    // Get all tracked products — we'll filter below
    const products = await this.prisma.product.findMany({
      where: { tenantId, trackStock: true },
      select: { id: true, name: true, stock: true, reorderLevel: true, targetStock: true, minimumOrderQty: true, orderMultiple: true, preferredSupplierId: true },
    });

    // Find which products already have a non-final PR
    const existingPRItems = await this.prisma.purchaseRequestItem.findMany({
      where: { purchaseRequest: { tenantId, status: { in: ["draft", "sent_to_supplier"] } } },
      select: { productId: true },
    });
    const existingProductIds = new Set(existingPRItems.map((i) => i.productId));

    // Filter: out of stock OR stock <= reorderLevel, and not already in a PR
    const toGenerate = products.filter((p) => {
      if (existingProductIds.has(p.id)) return false;
      // Out of stock — always generate
      if (p.stock <= 0) return true;
      // Has reorderLevel and stock at/below it — generate
      if (p.reorderLevel != null && p.stock <= p.reorderLevel) return true;
      return false;
    });

    // Group by preferred supplier
    const bySupplier: Record<string, typeof toGenerate> = {};
    for (const p of toGenerate) {
      const sid = p.preferredSupplierId || "unassigned";
      if (!bySupplier[sid]) bySupplier[sid] = [];
      bySupplier[sid].push(p);
    }

    const created: string[] = [];
    for (const [supplierId, items] of Object.entries(bySupplier)) {
      const prNumber = await this.generatePrNumber(tenantId, outletId);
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
                reorderLevel: p.reorderLevel ?? 0, targetStock: p.targetStock,
                suggestedQty, orderedQty: suggestedQty,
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

    // Normalize packageInstructions to always store as JSON array string
    if (data.packageInstructions !== undefined) {
      try { JSON.parse(data.packageInstructions); } catch {
        data.packageInstructions = JSON.stringify(data.packageInstructions.split(",").map((s: string) => s.trim()).filter(Boolean));
      }
    }

    const updateData: any = {};
    for (const key of ["supplierId", "deliveryAddress", "boatName", "island", "islandCode", "contactNumber", "packageLabel", "packageInstructions", "notes", "status"]) {
      if (data[key] !== undefined) updateData[key] = data[key];
    }

    // Handle items update
    if (data.items) {
      await this.prisma.purchaseRequestItem.deleteMany({ where: { purchaseRequestId: id } });
      await this.prisma.purchaseRequestItem.createMany({
        data: data.items.map((item: any) => ({
          purchaseRequestId: id, productId: item.productId, productName: item.productName || "",
          currentStock: item.currentStock ?? 0, reorderLevel: item.reorderLevel, targetStock: item.targetStock,
          suggestedQty: item.suggestedQty ?? 1, orderedQty: item.orderedQty, lastSupplierId: item.lastSupplierId,
        })),
      });
    }

    if (Object.keys(updateData).length > 0) {
      await this.prisma.purchaseRequest.update({ where: { id }, data: updateData });
    }

    return this.findOne(id, tenantId);
  }

  /**
   * Create one or more draft PRs from explicit suggestions, grouped by the
   * product's preferred supplier. Used by the replenishment engine's one-click
   * "Generate PR" action.
   */
  async createFromSuggestions(
    tenantId: string,
    outletId: string | null | undefined,
    items: { productId: string; quantity: number; unitCost?: number; currentStock?: number }[]
  ) {
    if (!items?.length) throw new BadRequestException("At least one item is required");
    const settings = await getSettingsForContext(this.prisma, tenantId, outletId);

    const ids = items.map((i) => i.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids }, tenantId },
      select: { id: true, name: true, preferredSupplierId: true },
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
      const prNumber = await this.generatePrNumber(tenantId, outletId);
      const pr = await this.prisma.purchaseRequest.create({
        data: {
          tenantId,
          prNumber,
          status: "draft",
          supplierId: supplierId !== "unassigned" ? supplierId : null,
          packageLabel: settings?.defaultPackageLabel || undefined,
          packageInstructions: settings?.defaultPackageInstructions || undefined,
          items: {
            create: group.map((it) => ({
              productId: it.productId,
              productName: productById.get(it.productId)?.name || "",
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

  async convertToPO(id: string, tenantId: string, data: { items: { productId: string; quantity: number; unitCost: number }[]; notes?: string }, outletId?: string) {
    const pr = await this.findOne(id, tenantId);
    if (!["draft", "sent_to_supplier"].includes(pr.status)) throw new BadRequestException("PR must be draft or sent");
    if (!pr.supplierId) throw new BadRequestException("PR must have a supplier");
    if (!data.items?.length) throw new BadRequestException("At least one item with cost is required");

    // Create PurchaseOrder
    const poCount = await this.prisma.purchaseOrder.count({ where: { tenantId } });
    const poNumber = `PO-${String(poCount + 1).padStart(5, "0")}`;

    let subtotal = 0;
    const poItems = data.items.map((item) => {
      const totalCost = item.quantity * item.unitCost;
      subtotal += totalCost;
      return { productId: item.productId, quantity: item.quantity, unitCost: item.unitCost, totalCost };
    });

    const po = await this.prisma.purchaseOrder.create({
      data: {
        tenantId, outletId: outletId || null, poNumber, supplierId: pr.supplierId, subtotal, tax: 0, total: subtotal,
        notes: data.notes || pr.notes || undefined,
        items: { create: poItems },
        purchaseRequests: { connect: { id } },
      },
      include: { supplier: { select: { id: true, name: true } }, items: { include: { product: { select: { id: true, name: true, sku: true } } } } },
    });

    await this.prisma.purchaseRequest.update({ where: { id }, data: { status: "converted_to_po" } });

    return po;
  }

  async remove(id: string, tenantId: string) {
    const pr = await this.findOne(id, tenantId);
    if (pr.status === "converted_to_po") throw new BadRequestException("Cannot delete converted PR");
    return this.prisma.purchaseRequest.delete({ where: { id } });
  }
}
