import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { adjustOutletStock, getOutletStock, getSettingsForContext } from "../../common/outlet.util";
import {
  calculateLandedCosts,
  calculateWeightedAverageCost,
  pricingMetrics,
  round2,
  round4,
  roundQty,
  type ExpenseAllocationMethod,
} from "../../common/purchasing-costing.util";
import { nextDocumentNumber } from "../../common/document-sequence.util";
import { barcodesEquivalent, canonicalBarcode } from "../../common/barcode.util";
import { CreatePurchaseOrderDto, CreatePoItemDto } from "./dto/create-po.dto";
import { CreateGoodsReceiptDto, ReceiptLineDto } from "./dto/create-receipt.dto";
import { CreateReturnDto } from "./dto/create-return.dto";
import { CreateDirectReceiptDto } from "./dto/create-direct-receipt.dto";
import { CreateCreditNoteDto, ApplyCreditNoteDto } from "./dto/create-credit-note.dto";
import { RecordPaymentDto } from "./dto/payment.dto";
import { CreateShipmentDto, UpdateShipmentDto } from "./dto/shipment.dto";

const PO_RECEIVABLE_STATUSES = ["approved", "sent", "acknowledged", "accepted", "partially_confirmed", "partial"];
const SHIPMENT_STATUSES = ["draft", "loading_arranged", "confirmed", "shipped", "arrived_harbour", "collected", "inspection_pending", "partially_received", "completed", "cancelled", "delivered"];

function paymentStatusFor(paid: number, total: number): "unpaid" | "partial" | "paid" | "overpaid" {
  const p = round2(paid);
  const t = round2(total);
  if (p <= 0.0001) return "unpaid";
  if (p > t + 0.005) return "overpaid";
  if (p >= t - 0.005) return "paid";
  return "partial";
}

@Injectable()
export class PurchasingService {
  constructor(private prisma: PrismaService) {}

  private async audit(
    tx: any,
    tenantId: string,
    data: {
      purchaseOrderId?: string | null;
      entityType: string;
      entityId?: string | null;
      action: string;
      before?: any;
      after?: any;
      reason?: string | null;
      userId?: string | null;
    },
  ) {
    await tx.purchaseAuditLog
      .create({
        data: {
          tenantId,
          purchaseOrderId: data.purchaseOrderId || null,
          entityType: data.entityType,
          entityId: data.entityId || null,
          action: data.action,
          before: data.before === undefined ? null : JSON.stringify(data.before),
          after: data.after === undefined ? null : JSON.stringify(data.after),
          reason: data.reason || null,
          userId: data.userId || null,
        },
      })
      .catch(() => {});
  }

  private async nextNumber(tx: any, tenantId: string, outletId: string | null | undefined, key: string, prefix: string) {
    return nextDocumentNumber(tx, tenantId, outletId, key, prefix, 5);
  }

  private async assertSupplier(tenantId: string, supplierId: string) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id: supplierId, tenantId } });
    if (!supplier) throw new NotFoundException("Supplier not found");
    return supplier;
  }

  private async assertProduct(tenantId: string, productId: string) {
    const product = await this.prisma.product.findFirst({ where: { id: productId, tenantId } });
    if (!product) throw new NotFoundException("Product not found");
    return product;
  }

  private async resolvePurchaseUnit(productId: string | null | undefined, purchaseUnit?: string | null, conversionFactor?: number | null) {
    let factor = Number(conversionFactor);
    if (!factor || factor <= 0) {
      factor = 1;
      if (productId && purchaseUnit) {
        const unit = await this.prisma.productUnit.findFirst({
          where: { productId, name: { equals: purchaseUnit, mode: "insensitive" } },
          select: { scale: true },
        });
        if (unit && unit.scale > 0) factor = unit.scale;
      }
    }
    return factor;
  }

  // ─── Purchase Orders ─────────────────────────────────────────────────────

  async findAllPO(tenantId: string, status?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;

    const orders = await this.prisma.purchaseOrder.findMany({
      where,
      include: {
        supplier: { select: { id: true, name: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true } } } },
        invoices: { select: { id: true, invoiceNumber: true, amount: true, status: true } },
        payments: { select: { id: true, amount: true, method: true, paymentDate: true, slipUrl: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return orders.map((po) => ({
      ...po,
      receivingStatus: this.deriveReceivingStatus(po),
    }));
  }

  private deriveReceivingStatus(po: { items: { quantity: number; receivedQuantity: number }[]; receivingClosed?: boolean; status?: string }) {
    if ((po as any).receivingClosed) return "closed";
    const items = po.items || [];
    if (items.length === 0) return po.status === "received" ? "received" : "not_received";
    const any = items.some((i) => (i.receivedQuantity || 0) > 0.0001);
    const all = items.every((i) => (i.receivedQuantity || 0) >= i.quantity - 0.0001);
    if (all) return "received";
    return any ? "partial" : "not_received";
  }

  async findOnePO(id: string, tenantId: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId },
      include: {
        supplier: true,
        items: {
          include: { product: { select: { id: true, name: true, sku: true, unit: { select: { name: true } } } } },
        },
        receipts: {
          include: {
            items: { include: { product: { select: { id: true, name: true } } } },
            expenses: true,
            supplierInvoice: { select: { id: true, invoiceNumber: true, status: true, amount: true } },
          },
          orderBy: { createdAt: "desc" },
        },
        deliveries: { include: { items: true }, orderBy: { createdAt: "desc" } },
        invoices: { include: { payments: true }, orderBy: { createdAt: "desc" } },
        payments: { include: { supplierInvoice: { select: { id: true, invoiceNumber: true } } }, orderBy: { paymentDate: "desc" } },
        discrepancies: { orderBy: { createdAt: "desc" } },
        auditLogs: { orderBy: { createdAt: "desc" }, take: 100 },
        rfq: { select: { id: true, rfqNumber: true, title: true } },
      },
    });
    if (!po) throw new NotFoundException("Purchase order not found");
    const receiptsAccepted = po.receipts.flatMap((r) => r.items);
    return {
      ...po,
      receivingStatus: this.deriveReceivingStatus(po),
      hasMaterialDiscrepancy: po.discrepancies.some((d) => d.status === "open"),
      acceptedValue: round2(receiptsAccepted.reduce((s, i) => s + (i.landedUnitCost || i.unitCost) * (i.baseUnitQuantity || i.acceptedQuantity || i.quantityReceived), 0)),
    };
  }

  async createPO(tenantId: string, data: CreatePurchaseOrderDto, outletId?: string | null, userId?: string) {
    const supplier = await this.assertSupplier(tenantId, data.supplierId);
    if (!data.items?.length) throw new BadRequestException("At least one item is required");

    const normalizedItems: any[] = [];
    let subtotal = 0;
    for (const item of data.items as CreatePoItemDto[]) {
      const product = item.productId ? await this.assertProduct(tenantId, item.productId) : null;
      if (!item.productId && !item.productName?.trim()) {
        throw new BadRequestException("Each PO item needs a product or product name");
      }
      const purchaseUnit = item.purchaseUnit || item.unitName || null;
      const conversionFactor = await this.resolvePurchaseUnit(item.productId, purchaseUnit, item.conversionFactor);
      const totalCost = round2(item.quantity * item.unitCost);
      subtotal = round2(subtotal + totalCost);
      normalizedItems.push({
        productId: item.productId || null,
        productName: item.productName?.trim() || product?.name || "Item",
        quantity: item.quantity,
        unitCost: item.unitCost,
        totalCost,
        unitName: item.unitName || purchaseUnit,
        purchaseUnit,
        conversionFactor,
        notes: item.notes,
      });
    }
    const tax = round2(data.tax ?? 0);
    const total = round2(subtotal + tax);

    return this.prisma.$transaction(async (tx) => {
      const poNumber = await this.nextNumber(tx, tenantId, outletId, "purchase_order", "PO");
      const po = await tx.purchaseOrder.create({
        data: {
          tenantId,
          outletId: outletId || null,
          poNumber,
          supplierId: supplier.id,
          subtotal,
          tax,
          total,
          notes: data.notes,
          deliveryAddress: data.deliveryAddress,
          boatName: data.boatName,
          island: data.island,
          islandCode: data.islandCode,
          contactNumber: data.contactNumber,
          packageLabel: data.packageLabel,
          packageInstructions: data.packageInstructions,
          items: { create: normalizedItems },
        },
        include: {
          supplier: { select: { id: true, name: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });
      await this.audit(tx, tenantId, {
        purchaseOrderId: po.id,
        entityType: "purchase_order",
        entityId: po.id,
        action: "created",
        after: { poNumber, supplierId: supplier.id, total, items: normalizedItems.length },
        userId,
      });
      return po;
    });
  }

  async updatePO(id: string, tenantId: string, data: any, userId?: string) {
    const po = await this.findOnePO(id, tenantId);
    if (["cancelled", "received"].includes(po.status)) {
      throw new BadRequestException("Cannot edit a cancelled or fully received purchase order");
    }
    const hasReceipts = po.receipts.length > 0;
    const updateData: any = {};
    for (const key of [
      "notes", "tax", "deliveryAddress", "boatName", "island", "islandCode",
      "contactNumber", "packageLabel", "packageInstructions",
    ] as const) {
      if ((data as any)[key] !== undefined) updateData[key] = (data as any)[key];
    }
    if (data.supplierId && data.supplierId !== po.supplierId) {
      if (hasReceipts) throw new BadRequestException("Cannot change supplier after goods have been received");
      await this.assertSupplier(tenantId, data.supplierId);
      updateData.supplierId = data.supplierId;
    }

    return this.prisma.$transaction(async (tx) => {
      let itemsChanged = false;
      if (Array.isArray(data.items)) {
        if (hasReceipts) throw new BadRequestException("Cannot change PO items after goods have been received");
        if (data.items.length === 0) throw new BadRequestException("At least one item is required");
        let subtotal = 0;
        const newItems: any[] = [];
        for (const item of data.items) {
          const product = item.productId ? await this.assertProduct(tenantId, item.productId) : null;
          if (!item.productId && !item.productName?.trim()) throw new BadRequestException("Each PO item needs a product or product name");
          const purchaseUnit = item.purchaseUnit || item.unitName || null;
          const conversionFactor = await this.resolvePurchaseUnit(item.productId, purchaseUnit, item.conversionFactor);
          const totalCost = round2((Number(item.quantity) || 0) * (Number(item.unitCost) || 0));
          subtotal = round2(subtotal + totalCost);
          newItems.push({
            productId: item.productId || null,
            productName: item.productName?.trim() || product?.name || "Item",
            quantity: Number(item.quantity) || 0,
            unitCost: Number(item.unitCost) || 0,
            totalCost,
            unitName: item.unitName || purchaseUnit,
            purchaseUnit,
            conversionFactor,
            notes: item.notes,
          });
        }
        await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
        await tx.purchaseOrderItem.createMany({ data: newItems.map((i) => ({ ...i, purchaseOrderId: id })) });
        const tax = round2(data.tax !== undefined ? Number(data.tax) || 0 : po.tax);
        updateData.subtotal = subtotal;
        updateData.tax = tax;
        updateData.total = round2(subtotal + tax);
        itemsChanged = true;
      } else if (data.tax !== undefined) {
        const tax = round2(Number(data.tax) || 0);
        updateData.tax = tax;
        updateData.total = round2(po.subtotal + tax);
      }

      const updated = await tx.purchaseOrder.update({
        where: { id },
        data: updateData,
        include: {
          supplier: { select: { id: true, name: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });
      await this.audit(tx, tenantId, {
        purchaseOrderId: id,
        entityType: "purchase_order",
        entityId: id,
        action: itemsChanged ? "items_adjusted" : "updated",
        before: { subtotal: po.subtotal, tax: po.tax, total: po.total, items: po.items.map((i) => ({ id: i.id, qty: i.quantity, cost: i.unitCost })) },
        after: { subtotal: updated.subtotal, tax: updated.tax, total: updated.total, items: updated.items.map((i) => ({ id: i.id, qty: i.quantity, cost: i.unitCost })) },
        reason: data.reason || null,
        userId,
      });
      return updated;
    });
  }

  async updatePOStatus(id: string, tenantId: string, status: string, userId?: string) {
    const po = await this.findOnePO(id, tenantId);
    const validTransitions: Record<string, string[]> = {
      draft: ["pending_approval", "cancelled"],
      pending_approval: ["approved", "cancelled"],
      approved: ["sent", "cancelled"],
      sent: ["acknowledged", "accepted", "rejected", "partially_confirmed", "partial", "received", "cancelled"],
      acknowledged: ["accepted", "rejected", "partially_confirmed", "partial", "received", "cancelled"],
      accepted: ["partial", "received", "cancelled"],
      partially_confirmed: ["partial", "received", "cancelled"],
      rejected: ["cancelled", "sent"],
      partial: ["received", "cancelled"],
    };
    if (!["pending_approval", "approved", "sent", "cancelled", "acknowledged", "accepted", "rejected", "partially_confirmed", "partial", "received"].includes(status)) {
      throw new BadRequestException("Invalid purchase order status");
    }
    const allowed = validTransitions[po.status] || [];
    if (!allowed.includes(status)) throw new BadRequestException(`Cannot transition from ${po.status} to ${status}`);

    const updateData: any = { status };
    if (status === "approved") updateData.approvedAt = new Date();
    if (status === "sent") updateData.sentAt = new Date();
    if (status === "acknowledged") updateData.acknowledgedAt = new Date();
    if (status === "accepted") updateData.acceptedAt = new Date();
    if (status === "rejected") updateData.rejectedAt = new Date();
    if (["accepted", "acknowledged", "sent"].includes(status)) updateData.rejectionReason = null;

    const updated = await this.prisma.purchaseOrder.update({
      where: { id },
      data: updateData,
      include: {
        supplier: { select: { id: true, name: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true } } } },
      },
    });
    await this.prisma.purchaseAuditLog.create({
      data: { tenantId, purchaseOrderId: id, entityType: "purchase_order", entityId: id, action: `status:${status}`, before: JSON.stringify({ status: po.status }), after: JSON.stringify({ status }), userId: userId || null },
    }).catch(() => {});
    return updated;
  }

  async submitPO(id: string, tenantId: string, outletId?: string | null, submittedBy?: string) {
    const po = await this.findOnePO(id, tenantId);
    if (po.status !== "draft") throw new BadRequestException("Only draft POs can be submitted for approval");

    const settings = await getSettingsForContext(this.prisma, tenantId, outletId);
    const requireApproval = (settings as any)?.poRequireApproval ?? false;
    const threshold = (settings as any)?.poApprovalThreshold ?? 0;

    if (!requireApproval || po.total < threshold) {
      const updated = await this.prisma.purchaseOrder.update({
        where: { id },
        data: { status: "approved", approvedBy: submittedBy, approvedAt: new Date() },
        include: {
          supplier: { select: { id: true, name: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
        },
      });
      await this.prisma.purchaseAuditLog.create({ data: { tenantId, purchaseOrderId: id, entityType: "purchase_order", entityId: id, action: "auto_approved", userId: submittedBy || null } }).catch(() => {});
      return updated;
    }
    return this.updatePOStatus(id, tenantId, "pending_approval", submittedBy);
  }

  async approvePO(id: string, tenantId: string, approvedBy?: string) {
    const po = await this.findOnePO(id, tenantId);
    if (po.status !== "pending_approval") throw new BadRequestException("Only POs pending approval can be approved");
    const updated = await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: "approved", approvedBy, approvedAt: new Date(), rejectionReason: null },
      include: {
        supplier: { select: { id: true, name: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true } } } },
      },
    });
    await this.prisma.purchaseAuditLog.create({ data: { tenantId, purchaseOrderId: id, entityType: "purchase_order", entityId: id, action: "approved", userId: approvedBy || null } }).catch(() => {});
    return updated;
  }

  async rejectPO(id: string, tenantId: string, reason?: string, userId?: string) {
    const po = await this.findOnePO(id, tenantId);
    if (po.status !== "pending_approval") throw new BadRequestException("Only POs pending approval can be rejected");
    const updated = await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: "draft", rejectionReason: reason || "Rejected" },
      include: {
        supplier: { select: { id: true, name: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true } } } },
      },
    });
    await this.prisma.purchaseAuditLog.create({ data: { tenantId, purchaseOrderId: id, entityType: "purchase_order", entityId: id, action: "rejected", reason: reason || "Rejected", userId: userId || null } }).catch(() => {});
    return updated;
  }

  async closePOWithOutstanding(id: string, tenantId: string, reason?: string, userId?: string) {
    const po = await this.findOnePO(id, tenantId);
    if (["cancelled", "received"].includes(po.status)) throw new BadRequestException("Purchase order cannot be closed");
    if (!reason?.trim()) throw new BadRequestException("A reason is required to close a PO with outstanding quantities");
    const updated = await this.prisma.purchaseOrder.update({
      where: { id },
      data: { receivingClosed: true, status: "received" },
      include: { supplier: { select: { id: true, name: true } }, items: { include: { product: { select: { id: true, name: true, sku: true } } } } },
    });
    await this.prisma.purchaseAuditLog.create({ data: { tenantId, purchaseOrderId: id, entityType: "purchase_order", entityId: id, action: "closed_with_outstanding", reason: reason.trim(), userId: userId || null } }).catch(() => {});
    return { ...updated, receivingStatus: "closed" };
  }

  // ─── Goods Receiving & Costing ───────────────────────────────────────────

  async findAllReceipts(tenantId: string) {
    return this.prisma.goodsReceipt.findMany({
      where: { tenantId },
      include: {
        purchaseOrder: { select: { poNumber: true, supplier: { select: { name: true } } } },
        supplier: { select: { id: true, name: true } },
        shipment: { select: { id: true, shipmentRef: true, vesselName: true } },
        items: { include: { product: { select: { id: true, name: true } } } },
        expenses: true,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOneReceipt(id: string, tenantId: string) {
    const receipt = await this.prisma.goodsReceipt.findFirst({
      where: { id, tenantId },
      include: {
        purchaseOrder: { select: { poNumber: true, supplier: { select: { name: true } } } },
        supplier: { select: { id: true, name: true } },
        supplierInvoice: true,
        shipment: { select: { id: true, shipmentRef: true, vesselName: true, status: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true, unit: { select: { name: true } } } } } },
        expenses: true,
      },
    });
    if (!receipt) throw new NotFoundException("Goods receipt not found");
    return receipt;
  }

  private normalizeReceiptExpenses(data: CreateGoodsReceiptDto, taxRecoverableDefault: boolean) {
    const expenses: { name: string; type: string; amount: number; notes?: string }[] = [];
    if (Array.isArray(data.expenses) && data.expenses.length > 0) {
      for (const e of data.expenses) {
        if (!e.name?.trim() || !(Number(e.amount) > 0)) continue;
        expenses.push({ name: e.name.trim(), type: e.type || "other", amount: round2(Number(e.amount)), notes: e.notes });
      }
    } else {
      const freight = round2(Number(data.freightCost) || 0);
      const other = round2(Number(data.otherCosts) || 0);
      if (freight > 0) expenses.push({ name: "Freight / transport", type: "freight", amount: freight });
      if (other > 0) expenses.push({ name: "Other charges", type: "other", amount: other });
    }
    const totalAdditional = round2(expenses.reduce((s, e) => s + e.amount, 0));
    const method: ExpenseAllocationMethod = (data.allocationMethod as ExpenseAllocationMethod)
      || (data.allocateCosts ? "value" : "value");
    return {
      expenses,
      totalAdditional,
      allocationMethod: method,
      taxRecoverable: data.taxRecoverable !== undefined ? !!data.taxRecoverable : taxRecoverableDefault,
    };
  }

  private normalizeReceiptLine(line: ReceiptLineDto) {
    const damaged = Math.max(0, Number(line.damagedQuantity) || 0);
    const missing = Math.max(0, Number(line.missingQuantity) || 0);
    const rejected = Math.max(0, Number(line.rejectedQuantity) || 0);
    let quantityReceived = line.quantityReceived !== undefined && line.quantityReceived !== null
      ? Number(line.quantityReceived)
      : undefined;
    if (quantityReceived === undefined || Number.isNaN(quantityReceived)) {
      quantityReceived = Math.max(0, (Number(line.acceptedQuantity) || 0) + damaged + rejected);
    }
    let acceptedQuantity = line.acceptedQuantity !== undefined && line.acceptedQuantity !== null
      ? Number(line.acceptedQuantity)
      : Math.max(0, quantityReceived - damaged - rejected);
    if (Number.isNaN(acceptedQuantity) || acceptedQuantity < 0) acceptedQuantity = 0;
    if (quantityReceived < 0) quantityReceived = 0;
    if (acceptedQuantity + damaged + rejected > quantityReceived + 0.0001) {
      throw new BadRequestException("Accepted, damaged and rejected quantities cannot exceed quantity received");
    }
    return {
      ...line,
      quantityReceived: roundQty(quantityReceived),
      acceptedQuantity: roundQty(acceptedQuantity),
      damagedQuantity: roundQty(damaged),
      missingQuantity: roundQty(missing),
      rejectedQuantity: roundQty(rejected),
      unitCost: Number(line.unitCost) || 0,
    };
  }

  private async receiptContext(tenantId: string, data: CreateGoodsReceiptDto, outletId?: string | null) {
    let po: any = null;
    if (data.purchaseOrderId) {
      po = await this.prisma.purchaseOrder.findFirst({
        where: { id: data.purchaseOrderId, tenantId },
        include: { items: true, supplier: true },
      });
      if (!po) throw new NotFoundException("Purchase order not found");
    }
    const targetOutletId = data.outletId || po?.outletId || outletId || null;
    if (targetOutletId) {
      const outlet = await this.prisma.outlet.findFirst({ where: { id: targetOutletId, tenantId } });
      if (!outlet) throw new NotFoundException("Outlet not found");
    }
    const settings = await getSettingsForContext(this.prisma, tenantId, targetOutletId);
    const normalized = this.normalizeReceiptExpenses(data, !!(settings as any)?.gstRecoverable);
    return { po, targetOutletId, settings, ...normalized };
  }

  async previewReceipt(tenantId: string, data: CreateGoodsReceiptDto, outletId?: string | null) {
    if (!data.items?.length) throw new BadRequestException("At least one receipt line is required");
    const ctx = await this.receiptContext(tenantId, data, outletId);
    const lines = data.items.map((l) => this.normalizeReceiptLine(l));

    const productIds = [...new Set(lines.map((l) => l.productId).filter(Boolean) as string[])];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, tenantId },
      include: { unit: true, units: true },
    });
    const productById = new Map(products.map((p) => [p.id, p]));
    const overrides = ctx.targetOutletId
      ? Object.fromEntries(
          (await this.prisma.productOutlet.findMany({
            where: { tenantId, outletId: ctx.targetOutletId, productId: { in: productIds } },
          })).map((o) => [o.productId, o]),
        )
      : {};

    const costInputs: any[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const poItem = line.purchaseOrderItemId ? ctx.po?.items.find((p: any) => p.id === line.purchaseOrderItemId) : null;
      if (line.purchaseOrderItemId && !poItem) throw new BadRequestException("Receipt line does not belong to the purchase order");
      const product = line.productId ? productById.get(line.productId) : null;
      if (line.productId && !product) throw new NotFoundException("Product not found");
      if (!line.productId && !line.newProduct) throw new BadRequestException("Each receipt line needs an existing product or new product details");
      if (line.productId && poItem?.productId && line.productId !== poItem.productId) {
        throw new BadRequestException("Receipt product does not match the purchase order line");
      }
      const purchaseUnit = line.purchaseUnit || poItem?.purchaseUnit || poItem?.unitName || product?.unit?.name || null;
      let conversionFactor = Number(line.conversionFactor) || Number(poItem?.conversionFactor) || 1;
      if ((!line.conversionFactor && !poItem?.conversionFactor) && product && purchaseUnit) {
        const unit = product.units.find((u) => u.name.toLowerCase() === purchaseUnit.toLowerCase());
        if (unit?.scale && unit.scale > 0) conversionFactor = unit.scale;
      }
      const key = `line-${i}`;
      costInputs.push({
        key,
        index: i,
        productId: line.productId || null,
        productName: line.productName || product?.name || line.newProduct?.name || "Item",
        quantityReceived: line.quantityReceived,
        acceptedQuantity: line.acceptedQuantity,
        damagedQuantity: line.damagedQuantity,
        missingQuantity: line.missingQuantity,
        rejectedQuantity: line.rejectedQuantity,
        unitCost: line.unitCost,
        conversionFactor,
        purchaseUnit,
        manualExpenseAllocation: line.manualExpenseAllocation,
        poItem,
        line,
        product,
      });
    }

    const costing = calculateLandedCosts(
      costInputs.map((c) => ({
        key: c.key,
        quantityReceived: c.quantityReceived,
        acceptedQuantity: c.acceptedQuantity,
        damagedQuantity: c.damagedQuantity,
        missingQuantity: c.missingQuantity,
        rejectedQuantity: c.rejectedQuantity,
        unitCost: c.unitCost,
        conversionFactor: c.conversionFactor,
        manualExpenseAllocation: c.manualExpenseAllocation,
      })),
      {
        unitPriceIncludesTax: !!data.unitPriceIncludesTax,
        gstAmount: Number(data.gstAmount) || 0,
        freightCost: ctx.totalAdditional,
        otherCosts: 0,
        taxRecoverable: ctx.taxRecoverable,
        allocationMethod: ctx.allocationMethod,
      },
    );

    const previewLines = costInputs.map((c, idx) => {
      const cost = costing.lines[idx];
      const product = c.product;
      const override = c.productId ? (overrides as any)[c.productId] : null;
      const existingQty = product ? (override?.stock ?? product.stock ?? 0) : 0;
      const existingCost = product ? (override?.costPrice ?? product.costPrice ?? 0) : 0;
      const sellingPrice = product ? (override?.sellingPrice ?? product.sellingPrice ?? 0) : (c.line.newProduct?.sellingPrice ?? 0);
      const avg = calculateWeightedAverageCost(existingQty, existingCost, cost.baseUnitQuantity, cost.landedUnitCost);
      const proposedSellingPrice = c.line.newSellingPrice !== undefined ? Number(c.line.newSellingPrice) : sellingPrice;
      const metrics = pricingMetrics(proposedSellingPrice, avg.newAvgCost);
      const warnings: string[] = [];
      if (proposedSellingPrice <= 0) warnings.push("Selling price is not set");
      else if (proposedSellingPrice < avg.newAvgCost) warnings.push("Selling price is below cost");
      else if (metrics.grossMarginPct < 10) warnings.push("Gross margin is below 10%");
      if (existingCost > 0 && avg.newAvgCost > existingCost * 1.05) warnings.push("Cost increased versus previous average");
      if (cost.damagedQuantity > 0) warnings.push("Damaged quantity excluded from sellable stock");
      if (cost.missingQuantity > 0) warnings.push("Missing quantity recorded as shortage");
      if (cost.rejectedQuantity > 0) warnings.push("Rejected quantity excluded from sellable stock");

      const remaining = c.poItem ? roundQty(c.poItem.quantity - c.poItem.receivedQuantity) : 0;
      const overReceiveQty = c.poItem ? Math.max(0, roundQty((c.quantityReceived || 0) - remaining)) : 0;
      return {
        ...c.line,
        key: c.key,
        index: c.index,
        productId: c.productId,
        productName: c.productName,
        purchaseUnit: c.purchaseUnit,
        conversionFactor: c.conversionFactor,
        quantityReceived: cost.quantityReceived,
        acceptedQuantity: cost.acceptedQuantity,
        damagedQuantity: cost.damagedQuantity,
        missingQuantity: cost.missingQuantity,
        rejectedQuantity: cost.rejectedQuantity,
        baseUnitQuantity: cost.baseUnitQuantity,
        unitCost: cost.unitCost,
        goodsCostExTax: cost.goodsCostExTax,
        allocatedTax: cost.allocatedTax,
        allocatedExpenses: cost.allocatedExpenses,
        landedLineCost: cost.landedLineCost,
        landedUnitCost: cost.landedUnitCost,
        previousQty: roundQty(existingQty),
        previousAvgCost: round4(existingCost),
        newQty: avg.newQty,
        newAvgCost: avg.newAvgCost,
        existingSellingPrice: sellingPrice,
        proposedSellingPrice,
        suggestedSellingPrice: sellingPrice > 0 ? sellingPrice : round2(avg.newAvgCost * 1.5),
        grossProfit: metrics.grossProfit,
        grossMarginPct: metrics.grossMarginPct,
        markupPct: metrics.markupPct,
        warnings,
        remainingQty: remaining,
        overReceiveQty: c.poItem ? overReceiveQty : 0,
      };
    });

    const warnings: string[] = [];
    if (lines.some((l) => l.purchaseOrderItemId && previewLines.find((p) => p.purchaseOrderItemId === l.purchaseOrderItemId)?.overReceiveQty)) {
      warnings.push("One or more lines exceed the remaining PO quantity — an override reason is required");
    }
    if (data.allocationMethod === "manual") {
      const manualSum = round2(lines.reduce((s, l) => s + (Number(l.manualExpenseAllocation) || 0), 0));
      if (Math.abs(manualSum - ctx.totalAdditional) >= 0.01) warnings.push("Manual expense allocation does not match the total expenses; the difference is reconciled into the largest line");
    }

    return {
      purchaseOrderId: ctx.po?.id || null,
      poNumber: ctx.po?.poNumber || null,
      targetOutletId: ctx.targetOutletId,
      currency: data.currency || (ctx.settings as any)?.currency || "MVR",
      invoiceNumber: data.invoiceNumber,
      invoiceDate: data.invoiceDate,
      subtotalExclGst: data.subtotalExclGst,
      gstAmount: Number(data.gstAmount) || 0,
      taxRecoverable: ctx.taxRecoverable,
      unitPriceIncludesTax: !!data.unitPriceIncludesTax,
      allocationMethod: ctx.allocationMethod,
      expenses: ctx.expenses,
      totalAdditionalCosts: ctx.totalAdditional,
      allocationMethodRequested: data.allocationMethod || "value",
      lines: previewLines,
      totals: costing.totals,
      warnings,
    };
  }

  private async createProductInReceiving(
    tx: any,
    tenantId: string,
    input: any,
    defaults: { sellingPrice: number; costPrice: number },
  ) {
    const name = String(input?.name || "").trim();
    if (!name) throw new BadRequestException("New product name is required");
    const barcode = input?.barcode ? String(input.barcode).trim() : null;
    if (barcode) {
      const canonical = canonicalBarcode(barcode);
      const suffix = canonical === "0" ? "" : canonical;
      const barcodeFilter = suffix ? { not: null, endsWith: suffix, mode: "insensitive" as const } : { not: null };
      const [ps, vs, us] = await Promise.all([
        tx.product.findMany({ where: { tenantId, barcode: barcodeFilter }, select: { name: true, barcode: true } }),
        tx.productVariant.findMany({ where: { tenantId, barcode: barcodeFilter }, select: { name: true, barcode: true } }),
        tx.productUnit.findMany({ where: { tenantId, barcode: barcodeFilter }, select: { name: true, barcode: true } }),
      ]);
      const owner = [...ps, ...vs, ...us].find((x: any) => barcodesEquivalent(x.barcode, barcode));
      if (owner) throw new BadRequestException(`Barcode "${barcode}" is already used by "${owner.name}"`);
    }
    let categoryId = input?.categoryId || null;
    if (!categoryId && input?.categoryName?.trim()) {
      let cat = await tx.category.findFirst({ where: { tenantId, name: input.categoryName.trim() } });
      if (!cat) cat = await tx.category.create({ data: { tenantId, name: input.categoryName.trim() } });
      categoryId = cat.id;
    }
    if (categoryId) {
      const cat = await tx.category.findFirst({ where: { id: categoryId, tenantId } });
      if (!cat) throw new BadRequestException("Category not found");
    }
    let brandId = input?.brandId || null;
    if (!brandId && input?.brandName?.trim()) {
      let brand = await tx.brand.findFirst({ where: { tenantId, name: input.brandName.trim() } });
      if (!brand) brand = await tx.brand.create({ data: { tenantId, name: input.brandName.trim() } });
      brandId = brand.id;
    }
    if (brandId) {
      const brand = await tx.brand.findFirst({ where: { id: brandId, tenantId } });
      if (!brand) throw new BadRequestException("Brand not found");
    }
    let unitId = input?.unitId || null;
    if (!unitId && input?.unitName?.trim()) {
      let unit = await tx.unit.findFirst({ where: { tenantId, name: input.unitName.trim() } });
      if (!unit) unit = await tx.unit.create({ data: { tenantId, name: input.unitName.trim() } });
      unitId = unit.id;
    }
    if (unitId) {
      const unit = await tx.unit.findFirst({ where: { id: unitId, tenantId } });
      if (!unit) throw new BadRequestException("Unit not found");
    }
    if (input?.taxGroupId) {
      const tg = await tx.taxGroup.findFirst({ where: { id: input.taxGroupId, tenantId } });
      if (!tg) throw new BadRequestException("Tax group not found");
    }
    return tx.product.create({
      data: {
        tenantId,
        name,
        sku: input?.sku?.trim() || null,
        barcode,
        categoryId,
        brandId,
        unitId,
        taxGroupId: input?.taxGroupId || null,
        type: input?.type || "standard",
        description: input?.description || null,
        tags: input?.tags || null,
        image: input?.image || null,
        isWeighted: !!input?.isWeighted,
        isTaxable: input?.isTaxable !== undefined ? !!input.isTaxable : true,
        tax: Number(input?.tax) || 0,
        trackStock: input?.trackStock !== undefined ? !!input.trackStock : true,
        sellingPrice: Number(input?.sellingPrice ?? defaults.sellingPrice) || 0,
        costPrice: defaults.costPrice,
        stock: 0,
        isActive: true,
      },
      include: { unit: true, units: true },
    });
  }

  async createReceipt(tenantId: string, data: CreateGoodsReceiptDto, outletId?: string | null, userId?: string) {
    if (!data.purchaseOrderId) throw new BadRequestException("Purchase order is required");
    return this.confirmReceipt(tenantId, data, outletId, userId);
  }

  async createDirectReceipt(tenantId: string, data: CreateDirectReceiptDto, outletId?: string | null, userId?: string) {
    if (!data.invoiceNumber?.trim()) throw new BadRequestException("Invoice number is required for a direct receipt");
    return this.confirmReceipt(tenantId, { ...data, purchaseOrderId: undefined }, outletId, userId);
  }

  async confirmReceipt(tenantId: string, data: CreateGoodsReceiptDto, outletId?: string | null, userId?: string) {
    if (!data.items?.length) throw new BadRequestException("At least one receipt line is required");
    const isDirect = !data.purchaseOrderId;
    if (isDirect && !data.invoiceNumber?.trim()) throw new BadRequestException("Invoice number is required");

    if (data.idempotencyKey) {
      const existing = await this.prisma.goodsReceipt.findFirst({ where: { tenantId, idempotencyKey: data.idempotencyKey } });
      if (existing) return this.findOneReceipt(existing.id, tenantId);
    }

    const ctx = await this.receiptContext(tenantId, data, outletId);
    const po = ctx.po;
    if (po) {
      if (po.status === "cancelled") throw new BadRequestException("Cannot receive goods against a cancelled purchase order");
      if ((po as any).receivingClosed) throw new BadRequestException("This purchase order is closed for receiving");
      if (!PO_RECEIVABLE_STATUSES.includes(po.status) && po.status !== "received") {
        throw new BadRequestException(`Purchase order status "${po.status}" is not ready for receiving`);
      }
    }
    if (data.shipmentId) {
      const shipment = await this.prisma.supplierDelivery.findFirst({ where: { id: data.shipmentId, tenantId } });
      if (!shipment) throw new NotFoundException("Shipment not found");
      if (po && shipment.purchaseOrderId !== po.id) throw new BadRequestException("Shipment does not belong to this purchase order");
    }
    if (data.supplierInvoiceId) {
      const invoice = await this.prisma.supplierInvoice.findFirst({ where: { id: data.supplierInvoiceId, tenantId } });
      if (!invoice) throw new NotFoundException("Supplier invoice not found");
      if (po && invoice.purchaseOrderId !== po.id) throw new BadRequestException("Supplier invoice does not belong to this purchase order");
    }
    if (data.supplierId) await this.assertSupplier(tenantId, data.supplierId);

    const lines = data.items.map((l) => this.normalizeReceiptLine(l));
    const targetOutletId = ctx.targetOutletId;

    const receiptId = await this.prisma.$transaction(async (tx) => {
      if (data.idempotencyKey) {
        const existing = await tx.goodsReceipt.findFirst({ where: { tenantId, idempotencyKey: data.idempotencyKey }, select: { id: true } });
        if (existing) return existing.id;
      }

      const resolved: any[] = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const poItem = line.purchaseOrderItemId ? po.items.find((p: any) => p.id === line.purchaseOrderItemId) : null;
        if (line.purchaseOrderItemId && !poItem) throw new BadRequestException("Receipt line does not belong to the purchase order");

        let product: any = null;
        let isNewProduct = false;
        if (line.newProduct) {
          if (!line.newProduct.name?.trim()) throw new BadRequestException("New product name is required");
          product = await this.createProductInReceiving(tx, tenantId, line.newProduct, {
            sellingPrice: Number(line.newProduct.sellingPrice) || 0,
            costPrice: 0,
          });
          isNewProduct = true;
        } else if (line.productId) {
          product = await tx.product.findFirst({ where: { id: line.productId, tenantId }, include: { unit: true, units: true } });
          if (!product) throw new NotFoundException("Product not found");
          if (poItem?.productId && poItem.productId !== product.id) {
            throw new BadRequestException("Receipt product does not match the purchase order line");
          }
        } else {
          throw new BadRequestException("Each receipt line needs an existing product or new product details");
        }

        const purchaseUnit = line.purchaseUnit || poItem?.purchaseUnit || poItem?.unitName || product.unit?.name || null;
        let conversionFactor = Number(line.conversionFactor) || Number(poItem?.conversionFactor) || 1;
        if (!line.conversionFactor && !poItem?.conversionFactor && purchaseUnit) {
          const unit = (product.units || []).find((u: any) => u.name.toLowerCase() === purchaseUnit.toLowerCase());
          if (unit?.scale && unit.scale > 0) conversionFactor = unit.scale;
        }
        if (!line.purchaseUnit && product.unit?.name && !poItem) {
          // base unit => factor 1 unless explicit conversion or unit list match
        }

        if (poItem) {
          const remaining = roundQty(poItem.quantity - poItem.receivedQuantity);
          const over = roundQty(line.quantityReceived - Math.max(0, remaining));
          if (over > 0.0001 && !data.overrideReason?.trim()) {
            throw new BadRequestException(`Over-receiving on "${product.name}" (${line.quantityReceived} received, ${Math.max(0, remaining)} remaining) requires an override reason`);
          }
        }

        resolved.push({
          ...line,
          product,
          isNewProduct,
          poItem,
          purchaseUnit,
          conversionFactor,
          productName: product.name,
        });
      }

      // Lock affected product rows in deterministic order and load current stock/cost.
      const productIds = [...new Set(resolved.map((r) => r.product.id))].sort();
      for (const pid of productIds) {
        await tx.$queryRaw`SELECT id FROM "Product" WHERE id = ${pid} FOR UPDATE`;
      }
      const freshProducts = await tx.product.findMany({ where: { id: { in: productIds } }, select: { id: true, stock: true, costPrice: true, sellingPrice: true, trackStock: true } });
      const freshById = new Map(freshProducts.map((p) => [p.id, p]));
      const outletRows = targetOutletId
        ? await tx.productOutlet.findMany({ where: { tenantId, outletId: targetOutletId, productId: { in: productIds } } })
        : [];
      const outletById = new Map(outletRows.map((o) => [o.productId, o]));

      const costing = calculateLandedCosts(
        resolved.map((r, i) => ({
          key: `line-${i}`,
          quantityReceived: r.quantityReceived,
          acceptedQuantity: r.acceptedQuantity,
          damagedQuantity: r.damagedQuantity,
          missingQuantity: r.missingQuantity,
          rejectedQuantity: r.rejectedQuantity,
          unitCost: r.unitCost,
          conversionFactor: r.conversionFactor,
          manualExpenseAllocation: r.manualExpenseAllocation,
        })),
        {
          unitPriceIncludesTax: !!data.unitPriceIncludesTax,
          gstAmount: Number(data.gstAmount) || 0,
          freightCost: ctx.totalAdditional,
          otherCosts: 0,
          taxRecoverable: ctx.taxRecoverable,
          allocationMethod: ctx.allocationMethod,
        },
      );

      const previousByProduct = new Map<string, { qty: number; cost: number; selling: number; trackStock: boolean }>();
      for (const pid of productIds) {
        const p = freshById.get(pid) as any;
        const o = outletById.get(pid) as any;
        previousByProduct.set(pid, {
          qty: Number(o?.stock ?? p?.stock ?? 0) || 0,
          cost: Number(o?.costPrice ?? p?.costPrice ?? 0) || 0,
          selling: Number(o?.sellingPrice ?? p?.sellingPrice ?? 0) || 0,
          trackStock: !!p?.trackStock,
        });
      }

      // Aggregate accepted base qty and landed value per product for one weighted average calculation.
      const productAgg = new Map<string, { baseQty: number; landedValue: number; priceChange?: { before: number; after: number } }>();
      for (let i = 0; i < resolved.length; i++) {
        const r = resolved[i];
        const c = costing.lines[i];
        const pid = r.product.id;
        const agg = productAgg.get(pid) || { baseQty: 0, landedValue: 0 };
        agg.baseQty = roundQty(agg.baseQty + c.baseUnitQuantity);
        agg.landedValue = round2(agg.landedValue + c.landedLineCost);
        const prev = previousByProduct.get(pid)!;
        if (r.newSellingPrice !== undefined && Number.isFinite(Number(r.newSellingPrice))) {
          const after = round2(Number(r.newSellingPrice));
          if (Math.abs(after - prev.selling) > 0.0001) {
            agg.priceChange = { before: prev.selling, after };
            prev.selling = after;
          }
        }
        productAgg.set(pid, agg);
      }

      const productAvg = new Map<string, { newQty: number; newAvgCost: number; landedUnitCost: number }>();
      for (const [pid, agg] of productAgg) {
        const prev = previousByProduct.get(pid)!;
        const landedAggUnit = agg.baseQty > 0 ? round4(agg.landedValue / agg.baseQty) : 0;
        const avg = calculateWeightedAverageCost(prev.qty, prev.cost, agg.baseQty, landedAggUnit);
        productAvg.set(pid, { newQty: avg.newQty, newAvgCost: avg.newAvgCost, landedUnitCost: landedAggUnit });
      }

      const receiptNumber = await this.nextNumber(tx, tenantId, targetOutletId, "goods_receipt", "GR");
      const relevantExpenses = ctx.expenses;
      const receipt = await tx.goodsReceipt.create({
        data: {
          tenantId,
          outletId: targetOutletId,
          receiptNumber,
          purchaseOrderId: po?.id || null,
          supplierId: data.supplierId || po?.supplierId || null,
          supplierInvoiceId: data.supplierInvoiceId || null,
          shipmentId: data.shipmentId || null,
          status: "confirmed",
          currency: data.currency || (ctx.settings as any)?.currency || "MVR",
          notes: data.notes,
          invoiceNumber: data.invoiceNumber,
          invoiceDate: data.invoiceDate ? new Date(data.invoiceDate) : undefined,
          subtotalExclGst: round2(Number(data.subtotalExclGst) || 0),
          gstAmount: round2(Number(data.gstAmount) || 0),
          freightCost: round2(relevantExpenses.filter((e) => e.type === "freight").reduce((s, e) => s + e.amount, 0)),
          otherCosts: round2(relevantExpenses.filter((e) => e.type !== "freight").reduce((s, e) => s + e.amount, 0)),
          taxRecoverable: ctx.taxRecoverable,
          allocationMethod: ctx.allocationMethod,
          unitPriceIncludesTax: !!data.unitPriceIncludesTax,
          allocateCosts: true,
          idempotencyKey: data.idempotencyKey || null,
          createdBy: userId || null,
          confirmedAt: new Date(),
        },
      });

      if (relevantExpenses.length > 0) {
        await tx.goodsReceiptExpense.createMany({
          data: relevantExpenses.map((e) => ({
            goodsReceiptId: receipt.id,
            tenantId,
            name: e.name,
            type: e.type,
            amount: e.amount,
            notes: e.notes,
          })),
        });
      }

      // Create receipt lines (with landed costs and weighted average snapshots).
      for (let i = 0; i < resolved.length; i++) {
        const r = resolved[i];
        const c = costing.lines[i];
        const pid = r.product.id;
        const avg = productAvg.get(pid)!;
        const prev = previousByProduct.get(pid)!;
        const agg = productAgg.get(pid)!;
        const priceAfter = r.newSellingPrice !== undefined && Number.isFinite(Number(r.newSellingPrice))
          ? round2(Number(r.newSellingPrice))
          : prev.selling;
        const createdItem = await tx.goodsReceiptItem.create({
          data: {
            goodsReceiptId: receipt.id,
            purchaseOrderItemId: r.poItem?.id || null,
            productId: pid,
            productName: r.productName,
            purchaseUnit: r.purchaseUnit,
            conversionFactor: r.conversionFactor,
            quantityReceived: c.quantityReceived ?? 0,
            acceptedQuantity: c.acceptedQuantity,
            damagedQuantity: c.damagedQuantity,
            missingQuantity: c.missingQuantity,
            rejectedQuantity: c.rejectedQuantity,
            inspectionNotes: r.inspectionNotes || null,
            photoUrl: r.photoUrl || null,
            unitCost: r.unitCost,
            baseUnitQuantity: c.baseUnitQuantity,
            landedUnitCost: c.landedUnitCost,
            allocatedExpenses: c.allocatedExpenses,
            allocatedTax: c.allocatedTax,
            previousAvgCost: avg && agg.priceChange ? prev.cost : prev.cost,
            newAvgCost: avg.newAvgCost,
            sellingPriceBefore: prev.selling,
            sellingPriceAfter: agg.priceChange && agg.priceChange.after !== prev.selling ? agg.priceChange.after : (r.newSellingPrice !== undefined ? priceAfter : null),
            isNewProduct: r.isNewProduct,
            notes: r.notes || null,
          },
        });

        // PO line received quantity (physical goods received; missing quantity is not received)
        if (r.poItem) {
          await tx.purchaseOrderItem.update({
            where: { id: r.poItem.id },
            data: {
              receivedQuantity: { increment: c.quantityReceived },
              ...(r.poItem.productId ? {} : { productId: pid }),
            },
          });
        }

        // Inventory updates only for accepted base units.
        if (c.baseUnitQuantity > 0.0001) {
          if (r.photoUrl) {
            // photo reference is stored on receipt line for inspection evidence.
          }
          await tx.stockMovement.create({
            data: {
              tenantId,
              outletId: targetOutletId || null,
              productId: pid,
              type: "purchase_receipt",
              quantity: c.baseUnitQuantity,
              beforeQty: prev.qty,
              afterQty: avg.newQty,
              referenceType: po ? "purchase_order" : "direct_receipt",
              referenceId: receiptNumber,
              performedBy: userId || null,
              notes: `${po ? `Received via PO ${po.poNumber}` : `Direct receipt — Invoice ${data.invoiceNumber || ""}`}${r.isNewProduct ? " (new product)" : ""}`,
            },
          });
          await tx.stockBatch.create({
            data: {
              tenantId,
              outletId: targetOutletId || null,
              productId: pid,
              batchNumber: r.batchNumber?.trim() || `${receiptNumber}-${i + 1}`,
              quantity: c.baseUnitQuantity,
              costPrice: c.landedUnitCost,
              expiryDate: r.expiryDate ? new Date(r.expiryDate) : null,
              notes: `GR ${receiptNumber}`,
            },
          });
        }
      }

      // Update product/outlet weighted average cost and stock once per product.
      for (const pid of productIds) {
        const agg = productAgg.get(pid)!;
        const avg = productAvg.get(pid)!;
        const prev = previousByProduct.get(pid)!;
        const newSelling = agg.priceChange?.after;
        if (targetOutletId) {
          await tx.productOutlet.upsert({
            where: { productId_outletId: { productId: pid, outletId: targetOutletId } },
            create: {
              productId: pid,
              outletId: targetOutletId,
              tenantId,
              stock: avg.newQty,
              costPrice: avg.newAvgCost,
              ...(newSelling !== undefined ? { sellingPrice: newSelling } : {}),
            },
            update: {
              stock: avg.newQty,
              costPrice: avg.newAvgCost,
              ...(newSelling !== undefined ? { sellingPrice: newSelling } : {}),
            },
          });
          // Keep product.costPrice as a useful global fallback for new outlets.
          await tx.product.update({
            where: { id: pid },
            data: {
              costPrice: avg.newAvgCost,
              ...(newSelling !== undefined ? { sellingPrice: newSelling } : {}),
              ...(prev.trackStock ? {} : {}),
            },
          });
        } else {
          await tx.product.update({
            where: { id: pid },
            data: {
              stock: avg.newQty,
              costPrice: avg.newAvgCost,
              ...(newSelling !== undefined ? { sellingPrice: newSelling } : {}),
            },
          });
        }
      }

      // PO receiving status from quantities (independent from payment/shipment states).
      if (po) {
        const poItems = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: po.id } });
        const anyReceived = poItems.some((i: any) => i.receivedQuantity > 0.0001);
        const allReceived = poItems.every((i: any) => i.receivedQuantity >= i.quantity - 0.0001);
        if (allReceived) {
          await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: "received" } });
        } else if (anyReceived) {
          await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: "partial" } });
        }
        if (data.shipmentId) {
          await tx.supplierDelivery.update({
            where: { id: data.shipmentId },
            data: {
              status: allReceived ? "completed" : "partially_received",
              ...(allReceived ? { deliveredAt: new Date() } : {}),
            },
          });
        }
      } else if (data.shipmentId) {
        await tx.supplierDelivery.update({ where: { id: data.shipmentId }, data: { status: "completed", deliveredAt: new Date() } });
      }

      // Discrepancies: price variance, damaged, short delivery, rejected, extra quantity.
      const discrepancyRows: any[] = [];
      for (let i = 0; i < resolved.length; i++) {
        const r = resolved[i];
        const c = costing.lines[i];
        if (r.poItem && Math.abs(Number(r.unitCost) - Number(r.poItem.unitCost)) > 0.005) {
          discrepancyRows.push({
            tenantId, purchaseOrderId: po?.id || null, supplierInvoiceId: data.supplierInvoiceId || null,
            goodsReceiptId: receipt.id, type: "po_invoice_price",
            description: `Invoice price ${r.unitCost} differs from PO price ${r.poItem.unitCost} for ${r.productName}`,
            expectedValue: r.poItem.unitCost, actualValue: r.unitCost, quantity: c.quantityReceived, status: "open", createdBy: userId || null,
          });
        }
        if (c.damagedQuantity > 0) {
          discrepancyRows.push({ tenantId, purchaseOrderId: po?.id || null, goodsReceiptId: receipt.id, type: "damaged", description: `Damaged quantity on ${r.productName}`, quantity: c.damagedQuantity, status: "open", createdBy: userId || null });
        }
        if (c.missingQuantity > 0) {
          discrepancyRows.push({ tenantId, purchaseOrderId: po?.id || null, goodsReceiptId: receipt.id, type: "short_delivery", description: `Missing quantity on ${r.productName}`, quantity: c.missingQuantity, status: "open", createdBy: userId || null });
        }
        if (c.rejectedQuantity > 0) {
          discrepancyRows.push({ tenantId, purchaseOrderId: po?.id || null, goodsReceiptId: receipt.id, type: "incorrect_product", description: `Rejected quantity on ${r.productName}`, quantity: c.rejectedQuantity, status: "open", createdBy: userId || null });
        }
        if (r.poItem) {
          const over = roundQty((c.quantityReceived || 0) - Math.max(0, roundQty(r.poItem.quantity - r.poItem.receivedQuantity)));
          if (over > 0.0001) {
            discrepancyRows.push({ tenantId, purchaseOrderId: po?.id || null, goodsReceiptId: receipt.id, type: "extra_quantity", description: `Extra quantity received on ${r.productName}: ${over}`, quantity: over, status: "accepted", resolutionNotes: data.overrideReason || null, createdBy: userId || null });
          }
        }
      }
      if (discrepancyRows.length > 0) {
        await tx.purchaseDiscrepancy.createMany({ data: discrepancyRows });
      }

      await this.audit(tx, tenantId, {
        purchaseOrderId: po?.id || null,
        entityType: "goods_receipt",
        entityId: receipt.id,
        action: "receipt_confirmed",
        after: {
          receiptNumber,
          invoiceNumber: data.invoiceNumber,
          poNumber: po?.poNumber,
          lines: resolved.length,
          acceptedBaseQuantity: costing.totals.acceptedBaseQuantity,
          totalInventoryValue: costing.totals.totalInventoryValue,
        },
        userId,
      });

      return receipt.id;
    }, { timeout: 60000 });

    return this.findOneReceipt(receiptId, tenantId);
  }

  // Backward compatible return list/get + enhanced return processing
  async findAllReturns(tenantId: string) {
    return this.prisma.supplierReturn.findMany({
      where: { tenantId },
      include: {
        purchaseOrder: { select: { poNumber: true } },
        supplier: { select: { id: true, name: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOneReturn(id: string, tenantId: string) {
    const supplierReturn = await this.prisma.supplierReturn.findFirst({
      where: { id, tenantId },
      include: {
        purchaseOrder: { select: { poNumber: true, supplier: { select: { name: true } } } },
        supplier: { select: { id: true, name: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true } } } },
      },
    });
    if (!supplierReturn) throw new NotFoundException("Supplier return not found");
    return supplierReturn;
  }

  async returnPO(tenantId: string, id: string, data: CreateReturnDto, userId?: string, outletId?: string | null) {
    if (data.goodsReceiptId) {
      return this.returnFromReceipt(tenantId, data, userId, outletId);
    }
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId },
      include: { items: true },
    });
    if (!po) throw new NotFoundException("Purchase order not found");
    const targetOutletId = po.outletId || outletId || null;

    return this.prisma.$transaction(async (tx) => {
      let subtotal = 0;
      const returnItems: any[] = [];
      for (const item of data.items) {
        if (!item.purchaseOrderItemId) throw new BadRequestException("purchaseOrderItemId is required");
        const poItem = po.items.find((pi) => pi.id === item.purchaseOrderItemId);
        if (!poItem) throw new NotFoundException(`PO item ${item.purchaseOrderItemId} not found`);
        if (item.quantity > poItem.receivedQuantity - poItem.returnedQuantity + 0.0001) {
          throw new BadRequestException(`Cannot return more than remaining received quantity for item ${poItem.id}`);
        }
        await tx.purchaseOrderItem.update({
          where: { id: poItem.id },
          data: { returnedQuantity: { increment: item.quantity } },
        });
        if (!poItem.productId) throw new BadRequestException("PO item has no matched product");
        if (targetOutletId) {
          await adjustOutletStock(tx, tenantId, targetOutletId, poItem.productId, -item.quantity);
        } else {
          await tx.product.update({ where: { id: poItem.productId }, data: { stock: { decrement: item.quantity } } });
        }
        await tx.stockMovement.create({
          data: {
            tenantId, outletId: targetOutletId, productId: poItem.productId,
            type: "purchase_return", quantity: -item.quantity,
            referenceId: po.id, referenceType: "purchase_order",
            performedBy: userId || null, notes: `Returned: ${data.reason}`,
          },
        });
        const totalCost = round2(poItem.unitCost * item.quantity);
        subtotal = round2(subtotal + totalCost);
        returnItems.push({
          purchaseOrderItemId: poItem.id, productId: poItem.productId,
          quantity: item.quantity, unitCost: poItem.unitCost, totalCost,
        });
      }
      const returnNumber = await this.nextNumber(tx, tenantId, targetOutletId, "supplier_return", "SR");
      const supplierReturn = await tx.supplierReturn.create({
        data: {
          tenantId, outletId: targetOutletId, purchaseOrderId: po.id, supplierId: po.supplierId,
          returnNumber, reason: data.reason, subtotal, status: "pending",
          authorizationRef: data.authorizationRef,
          items: { create: returnItems },
        },
        include: { items: { include: { product: { select: { id: true, name: true, sku: true } } } } },
      });
      await this.audit(tx, tenantId, { purchaseOrderId: po.id, entityType: "supplier_return", entityId: supplierReturn.id, action: "created", after: { returnNumber, subtotal, reason: data.reason }, userId });
      return supplierReturn;
    });
  }

  private async returnFromReceipt(tenantId: string, data: CreateReturnDto, userId?: string, outletId?: string | null) {
    const receipt = await this.prisma.goodsReceipt.findFirst({
      where: { id: data.goodsReceiptId, tenantId },
      include: { items: true, purchaseOrder: true },
    });
    if (!receipt) throw new NotFoundException("Goods receipt not found");
    if (!receipt.purchaseOrderId) throw new BadRequestException("Goods receipt is not linked to a purchase order");
    const receiptPoId = receipt.purchaseOrderId;
    const targetOutletId = receipt.outletId || outletId || null;
    return this.prisma.$transaction(async (tx) => {
      let subtotal = 0;
      const returnItems: any[] = [];
      for (const item of data.items) {
        if (!item.goodsReceiptItemId) throw new BadRequestException("goodsReceiptItemId is required for GRN returns");
        const grItem = receipt.items.find((i) => i.id === item.goodsReceiptItemId);
        if (!grItem) throw new NotFoundException("Receipt line not found");
        const accepted = grItem.acceptedQuantity || grItem.quantityReceived || 0;
        const alreadyReturned = await tx.supplierReturnItem.aggregate({
          where: { goodsReceiptItemId: grItem.id },
          _sum: { quantity: true },
        });
        const returnable = roundQty(accepted - (alreadyReturned._sum.quantity || 0));
        if (item.quantity > returnable + 0.0001) {
          throw new BadRequestException(`Cannot return more than remaining accepted quantity (${returnable})`);
        }
        const baseQty = roundQty(item.quantity * (grItem.conversionFactor || 1));
        if (targetOutletId) {
          await adjustOutletStock(tx, tenantId, targetOutletId, grItem.productId, -baseQty);
        } else {
          await tx.product.update({ where: { id: grItem.productId }, data: { stock: { decrement: baseQty } } });
        }
        await tx.stockMovement.create({
          data: {
            tenantId, outletId: targetOutletId, productId: grItem.productId,
            type: "purchase_return", quantity: -baseQty,
            referenceId: receipt.receiptNumber, referenceType: "goods_receipt",
            performedBy: userId || null, notes: `Returned from GR ${receipt.receiptNumber}: ${data.reason}`,
          },
        });
        const unitCost = Number(grItem.landedUnitCost || grItem.unitCost) || 0;
        const totalCost = round2(unitCost * baseQty);
        subtotal = round2(subtotal + totalCost);
        returnItems.push({
          purchaseOrderItemId: grItem.purchaseOrderItemId || undefined,
          goodsReceiptItemId: grItem.id,
          productId: grItem.productId,
          quantity: item.quantity,
          unitCost,
          totalCost,
        } as any);
      }
      // purchaseOrderItemId is required in schema; resolve from receipt item or PO line
      for (const ri of returnItems) {
        if (!ri.purchaseOrderItemId) {
          if (!ri.productId) throw new BadRequestException("Return line has no product");
          const poItem = await tx.purchaseOrderItem.findFirst({ where: { purchaseOrderId: receiptPoId, productId: ri.productId }, select: { id: true } });
          if (!poItem) throw new BadRequestException("Could not match return line to a purchase order line");
          ri.purchaseOrderItemId = poItem.id;
        }
      }
      const returnNumber = await this.nextNumber(tx, tenantId, targetOutletId, "supplier_return", "SR");
      const supplierReturn = await tx.supplierReturn.create({
        data: {
          tenantId, outletId: targetOutletId, purchaseOrderId: receiptPoId, supplierId: receipt.supplierId || receipt.purchaseOrder?.supplierId,
          goodsReceiptId: receipt.id, returnNumber, reason: data.reason, subtotal, status: "pending",
          authorizationRef: data.authorizationRef,
          items: { create: returnItems },
        },
        include: { items: { include: { product: { select: { id: true, name: true, sku: true } } } } },
      });
      await this.audit(tx, tenantId, { purchaseOrderId: receiptPoId, entityType: "supplier_return", entityId: supplierReturn.id, action: "created_from_grn", after: { returnNumber, subtotal, reason: data.reason }, userId });
      return supplierReturn;
    });
  }

  // ─── Payments ────────────────────────────────────────────────────────────

  async recordPayment(id: string, tenantId: string, data: RecordPaymentDto, userId?: string, outletId?: string | null) {
    const po = await this.prisma.purchaseOrder.findFirst({ where: { id, tenantId } });
    if (!po) throw new NotFoundException("Purchase order not found");
    if (!data.amount || data.amount <= 0) throw new BadRequestException("Payment amount must be greater than zero");
    let invoice: any = null;
    if (data.supplierInvoiceId) {
      invoice = await this.prisma.supplierInvoice.findFirst({ where: { id: data.supplierInvoiceId, tenantId } });
      if (!invoice) throw new NotFoundException("Supplier invoice not found");
      if (invoice.purchaseOrderId !== po.id) throw new BadRequestException("Supplier invoice does not belong to this purchase order");
    }
    const settings = await getSettingsForContext(this.prisma, tenantId, po.outletId || outletId);
    return this.prisma.$transaction(async (tx) => {
      const paymentNumber = await this.nextNumber(tx, tenantId, po.outletId || outletId, "purchase_payment", "PAY");
      const payment = await tx.purchaseOrderPayment.create({
        data: {
          tenantId,
          outletId: po.outletId || outletId || null,
          purchaseOrderId: po.id,
          supplierInvoiceId: invoice?.id || null,
          paymentNumber,
          amount: round2(data.amount),
          currency: data.currency || (settings as any)?.currency || "MVR",
          method: data.method || "bank_transfer",
          reference: data.reference,
          paymentDate: data.paymentDate ? new Date(data.paymentDate) : new Date(),
          slipUrl: data.slipUrl || null,
          slipOriginalName: data.slipOriginalName || null,
          notes: data.notes,
          recordedBy: userId || null,
        },
      });
      const agg = await tx.purchaseOrderPayment.aggregate({ where: { purchaseOrderId: po.id }, _sum: { amount: true } });
      const paid = round2(agg._sum.amount || 0);
      const paymentStatus = paymentStatusFor(paid, po.total);
      const updatedPo = await tx.purchaseOrder.update({
        where: { id: po.id },
        data: {
          paidAmount: paid,
          paymentStatus,
          paymentMethod: payment.method,
          paymentReference: payment.reference,
          paidAt: payment.paymentDate,
        },
      });
      await this.audit(tx, tenantId, {
        purchaseOrderId: po.id, entityType: "purchase_payment", entityId: payment.id, action: "recorded",
        after: { paymentNumber, amount: payment.amount, method: payment.method, paid, paymentStatus },
        userId,
      });
      return { payment, purchaseOrder: updatedPo, overpaidAmount: paid > po.total + 0.005 ? round2(paid - po.total) : 0 };
    });
  }

  async findPayments(tenantId: string, purchaseOrderId?: string) {
    return this.prisma.purchaseOrderPayment.findMany({
      where: { tenantId, ...(purchaseOrderId ? { purchaseOrderId } : {}) },
      include: {
        purchaseOrder: { select: { id: true, poNumber: true, supplier: { select: { id: true, name: true } }, total: true, paymentStatus: true } },
        supplierInvoice: { select: { id: true, invoiceNumber: true, amount: true, status: true } },
      },
      orderBy: { paymentDate: "desc" },
    });
  }

  // ─── Supplier invoices ───────────────────────────────────────────────────

  private invoiceWithPayment(inv: any) {
    const paid = round2((inv.payments || []).reduce((s: number, p: any) => s + (Number(p.amount) || 0), 0));
    const paymentStatus = paymentStatusFor(paid, inv.amount || 0);
    return { ...inv, paidAmount: paid, outstandingAmount: Math.max(0, round2((inv.amount || 0) - paid)), paymentStatus };
  }

  async findAllSupplierInvoices(tenantId: string, status?: string) {
    const where: any = { tenantId };
    if (status && status !== "all") where.status = status;
    const invoices = await this.prisma.supplierInvoice.findMany({
      where,
      include: {
        supplier: { select: { id: true, name: true } },
        purchaseOrder: { select: { id: true, poNumber: true, total: true, paidAmount: true, paymentStatus: true } },
        payments: { select: { id: true, amount: true, paymentDate: true, method: true, slipUrl: true } },
        goodsReceipts: { select: { id: true, receiptNumber: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return invoices.map((i) => this.invoiceWithPayment(i));
  }

  async approveSupplierInvoice(id: string, tenantId: string, userId?: string) {
    const inv = await this.prisma.supplierInvoice.findFirst({ where: { id, tenantId } });
    if (!inv) throw new NotFoundException("Supplier invoice not found");
    if (inv.status === "rejected") throw new BadRequestException("Rejected invoices cannot be approved");
    const updated = await this.prisma.supplierInvoice.update({
      where: { id },
      data: { status: "approved", approvedBy: userId || null, approvedAt: new Date(), reviewedBy: userId || null, reviewedAt: new Date(), rejectionReason: null },
      include: { supplier: { select: { id: true, name: true } }, purchaseOrder: { select: { id: true, poNumber: true } }, payments: true },
    });
    await this.prisma.purchaseAuditLog.create({ data: { tenantId, purchaseOrderId: inv.purchaseOrderId, entityType: "supplier_invoice", entityId: id, action: "approved", userId: userId || null } }).catch(() => {});
    return this.invoiceWithPayment(updated);
  }

  async rejectSupplierInvoice(id: string, tenantId: string, reason?: string, userId?: string) {
    const inv = await this.prisma.supplierInvoice.findFirst({ where: { id, tenantId } });
    if (!inv) throw new NotFoundException("Supplier invoice not found");
    if (!reason?.trim()) throw new BadRequestException("A reason is required to reject an invoice");
    const updated = await this.prisma.supplierInvoice.update({
      where: { id },
      data: { status: "rejected", rejectionReason: reason.trim(), reviewedBy: userId || null, reviewedAt: new Date() },
      include: { supplier: { select: { id: true, name: true } }, purchaseOrder: { select: { id: true, poNumber: true } }, payments: true },
    });
    await this.prisma.purchaseAuditLog.create({ data: { tenantId, purchaseOrderId: inv.purchaseOrderId, entityType: "supplier_invoice", entityId: id, action: "rejected", reason: reason.trim(), userId: userId || null } }).catch(() => {});
    return this.invoiceWithPayment(updated);
  }

  // ─── Shipments (SupplierDelivery adapted as shipment) ────────────────────

  async findShipments(tenantId: string, purchaseOrderId?: string) {
    return this.prisma.supplierDelivery.findMany({
      where: { tenantId, ...(purchaseOrderId ? { purchaseOrderId } : {}) },
      include: {
        supplier: { select: { id: true, name: true } },
        purchaseOrder: { select: { id: true, poNumber: true, status: true, outlet: { select: { name: true } } } },
        items: { include: { product: { select: { id: true, name: true } } } },
        goodsReceipts: { select: { id: true, receiptNumber: true, createdAt: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  private shipmentData(data: any) {
    const out: any = {};
    if (data.shipmentRef !== undefined) out.shipmentRef = data.shipmentRef || null;
    if (data.vesselName !== undefined) out.vesselName = data.vesselName || null;
    if (data.loadingDate !== undefined) out.loadingDate = data.loadingDate ? new Date(data.loadingDate) : null;
    if (data.expectedArrivalDate !== undefined) out.deliveryDate = data.expectedArrivalDate ? new Date(data.expectedArrivalDate) : null;
    if (data.deliveryDate !== undefined) out.deliveryDate = data.deliveryDate ? new Date(data.deliveryDate) : null;
    if (data.actualArrivalDate !== undefined) out.actualArrivalDate = data.actualArrivalDate ? new Date(data.actualArrivalDate) : null;
    if (data.arrivedAt !== undefined) out.arrivedAt = data.arrivedAt ? new Date(data.arrivedAt) : null;
    if (data.originPort !== undefined) out.originPort = data.originPort || null;
    if (data.destinationHarbour !== undefined) out.destinationHarbour = data.destinationHarbour || null;
    if (data.contactPerson !== undefined) out.contactPerson = data.contactPerson || null;
    if (data.contactNumber !== undefined) out.contactNumber = data.contactNumber || null;
    if (data.packageCount !== undefined) out.packageCount = data.packageCount === null ? null : Number(data.packageCount) || 0;
    if (data.packageLabel !== undefined) out.packageLabel = data.packageLabel || null;
    if (data.loadingInstructions !== undefined) out.loadingInstructions = data.loadingInstructions || null;
    if (data.note !== undefined) out.note = data.note || null;
    if (data.deliveryNotes !== undefined) out.deliveryNotes = data.deliveryNotes || null;
    if (data.attachmentUrl !== undefined) out.attachmentUrl = data.attachmentUrl || null;
    if (data.inspectionNotes !== undefined) out.inspectionNotes = data.inspectionNotes || null;
    if (data.status !== undefined) {
      if (!SHIPMENT_STATUSES.includes(data.status)) throw new BadRequestException("Invalid shipment status");
      out.status = data.status;
      if (data.status === "shipped") out.shippedAt = new Date();
      if (data.status === "arrived_harbour" && !out.arrivedAt) out.arrivedAt = new Date();
      if (data.status === "collected" && !out.collectedAt) out.collectedAt = new Date();
      if (["completed", "delivered"].includes(data.status)) out.deliveredAt = new Date();
    }
    return out;
  }

  async createShipment(tenantId: string, data: CreateShipmentDto, outletId?: string | null, userId?: string) {
    const po = await this.prisma.purchaseOrder.findFirst({ where: { id: data.purchaseOrderId, tenantId }, include: { items: true } });
    if (!po) throw new NotFoundException("Purchase order not found");
    return this.prisma.$transaction(async (tx) => {
      const shipmentRef = data.shipmentRef?.trim() || await this.nextNumber(tx, tenantId, po.outletId || outletId, "shipment", "SHP");
      const items = (data.items || []).map((i) => {
        if (i.purchaseOrderItemId && !po.items.some((p) => p.id === i.purchaseOrderItemId)) {
          throw new BadRequestException("Shipment item does not belong to this purchase order");
        }
        return {
          purchaseOrderItemId: i.purchaseOrderItemId || null,
          productId: i.productId || po.items.find((p) => p.id === i.purchaseOrderItemId)?.productId || null,
          productName: i.productName || po.items.find((p) => p.id === i.purchaseOrderItemId)?.productName || null,
          quantity: Number(i.quantity) || 0,
        };
      });
      const shipment = await tx.supplierDelivery.create({
        data: {
          tenantId,
          supplierId: po.supplierId,
          purchaseOrderId: po.id,
          shipmentRef,
          status: data.status && SHIPMENT_STATUSES.includes(data.status) ? data.status : "loading_arranged",
          ...this.shipmentData(data),
          items: items.length ? { create: items } : undefined,
        },
        include: { supplier: { select: { id: true, name: true } }, purchaseOrder: { select: { id: true, poNumber: true } }, items: true },
      });
      await this.audit(tx, tenantId, { purchaseOrderId: po.id, entityType: "shipment", entityId: shipment.id, action: "created", after: { shipmentRef, vesselName: shipment.vesselName, items: items.length }, userId });
      return shipment;
    });
  }

  async updateShipment(id: string, tenantId: string, data: UpdateShipmentDto, userId?: string) {
    const shipment = await this.prisma.supplierDelivery.findFirst({ where: { id, tenantId }, include: { purchaseOrder: { include: { items: true } } } });
    if (!shipment) throw new NotFoundException("Shipment not found");
    const update = this.shipmentData(data);
    return this.prisma.$transaction(async (tx) => {
      if (Array.isArray(data.items)) {
        await tx.supplierDeliveryItem.deleteMany({ where: { deliveryId: id } });
        if (data.items.length > 0) {
          await tx.supplierDeliveryItem.createMany({
            data: data.items.map((i) => {
              if (i.purchaseOrderItemId && !shipment.purchaseOrder.items.some((p) => p.id === i.purchaseOrderItemId)) {
                throw new BadRequestException("Shipment item does not belong to this purchase order");
              }
              return {
                deliveryId: id,
                purchaseOrderItemId: i.purchaseOrderItemId || null,
                productId: i.productId || shipment.purchaseOrder.items.find((p) => p.id === i.purchaseOrderItemId)?.productId || null,
                productName: i.productName || shipment.purchaseOrder.items.find((p) => p.id === i.purchaseOrderItemId)?.productName || null,
                quantity: Number(i.quantity) || 0,
              };
            }),
          });
        }
      }
      if (data.status === "collected" && !update.collectedBy) update.collectedBy = userId || null;
      const updated = await tx.supplierDelivery.update({
        where: { id },
        data: update,
        include: { supplier: { select: { id: true, name: true } }, purchaseOrder: { select: { id: true, poNumber: true } }, items: true },
      });
      await this.audit(tx, tenantId, { purchaseOrderId: shipment.purchaseOrderId, entityType: "shipment", entityId: id, action: "updated", before: { status: shipment.status, vesselName: shipment.vesselName }, after: update, userId });
      return updated;
    });
  }

  async markShipmentArrivedHarbour(id: string, tenantId: string, userId?: string) {
    const shipment = await this.prisma.supplierDelivery.findFirst({ where: { id, tenantId } });
    if (!shipment) throw new NotFoundException("Shipment not found");
    return this.prisma.supplierDelivery.update({
      where: { id },
      data: { status: "arrived_harbour", arrivedAt: new Date(), actualArrivalDate: shipment.actualArrivalDate || new Date() },
      include: { supplier: { select: { id: true, name: true } }, purchaseOrder: { select: { id: true, poNumber: true } }, items: true },
    });
  }

  async confirmShipmentCollection(id: string, tenantId: string, userId?: string, notes?: string) {
    const shipment = await this.prisma.supplierDelivery.findFirst({ where: { id, tenantId } });
    if (!shipment) throw new NotFoundException("Shipment not found");
    if (!["arrived_harbour", "collected"].includes(shipment.status)) {
      throw new BadRequestException("Shipment must be marked as arrived at harbour before collection can be confirmed");
    }
    const updated = await this.prisma.supplierDelivery.update({
      where: { id },
      data: {
        status: "collected",
        collectedAt: shipment.collectedAt || new Date(),
        collectedBy: userId || null,
        ...(notes !== undefined ? { inspectionNotes: notes } : {}),
      },
      include: { supplier: { select: { id: true, name: true } }, purchaseOrder: { select: { id: true, poNumber: true } }, items: true },
    });
    await this.prisma.purchaseAuditLog.create({ data: { tenantId, purchaseOrderId: shipment.purchaseOrderId, entityType: "shipment", entityId: id, action: "collected", after: JSON.stringify({ collectedAt: updated.collectedAt }), userId: userId || null } }).catch(() => {});
    return updated;
  }

  // ─── Discrepancies / Reconciliation / Dashboard ──────────────────────────

  async findDiscrepancies(tenantId: string, status?: string) {
    return this.prisma.purchaseDiscrepancy.findMany({
      where: { tenantId, ...(status ? { status } : {}) },
      orderBy: { createdAt: "desc" },
    });
  }

  async updateDiscrepancy(id: string, tenantId: string, data: { status?: string; resolutionNotes?: string }) {
    const disc = await this.prisma.purchaseDiscrepancy.findFirst({ where: { id, tenantId } });
    if (!disc) throw new NotFoundException("Discrepancy not found");
    const allowed = ["open", "accepted", "rejected", "replacement_requested", "claim_recorded", "resolved"];
    if (data.status && !allowed.includes(data.status)) throw new BadRequestException("Invalid discrepancy status");
    const updated = await this.prisma.purchaseDiscrepancy.update({
      where: { id },
      data: { ...(data.status ? { status: data.status } : {}), ...(data.resolutionNotes !== undefined ? { resolutionNotes: data.resolutionNotes } : {}) },
    });
    if (disc.purchaseOrderId) {
      await this.prisma.purchaseAuditLog.create({ data: { tenantId, purchaseOrderId: disc.purchaseOrderId, entityType: "discrepancy", entityId: id, action: "updated", before: JSON.stringify({ status: disc.status }), after: JSON.stringify({ status: updated.status }) } }).catch(() => {});
    }
    return updated;
  }

  async reconcilePO(id: string, tenantId: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId },
      include: {
        items: true,
        receipts: { include: { items: true } },
        invoices: { include: { payments: true } },
        payments: true,
        discrepancies: true,
      },
    });
    if (!po) throw new NotFoundException("Purchase order not found");
    const orderedBase = roundQty(po.items.reduce((s, i) => s + i.quantity * (i.conversionFactor || 1), 0));
    const receivedBase = roundQty(po.items.reduce((s, i) => s + i.receivedQuantity * (i.conversionFactor || 1), 0));
    const acceptedBase = roundQty(po.receipts.reduce((s, r) => s + r.items.reduce((a, i) => a + (i.baseUnitQuantity || i.acceptedQuantity || 0), 0), 0));
    const damagedQty = roundQty(po.receipts.reduce((s, r) => s + r.items.reduce((a, i) => a + (i.damagedQuantity || 0), 0), 0));
    const invoicedTotal = round2(po.invoices.reduce((s, i) => s + (i.status !== "rejected" ? i.amount : 0), 0));
    const invoiceVariance = round2(invoicedTotal - po.total);
    const openDiscrepancies = po.discrepancies.filter((d) => d.status === "open");
    const material = Math.abs(invoiceVariance) > 0.5 || openDiscrepancies.length > 0 || Math.abs(receivedBase - orderedBase) > 0.0001;
    return {
      purchaseOrder: { id: po.id, poNumber: po.poNumber, status: po.status, total: po.total, subtotal: po.subtotal, tax: po.tax },
      orderedBase,
      receivedBase,
      acceptedBase,
      damagedQty,
      invoicedTotal,
      invoiceVariance,
      hasMaterialDiscrepancy: material,
      openDiscrepancies,
      discrepancies: po.discrepancies,
      payments: po.payments,
      invoices: po.invoices.map((i) => this.invoiceWithPayment(i)),
      lines: po.items.map((i) => {
        const invoiceLines = po.receipts.flatMap((r) => r.items).filter((ri) => ri.purchaseOrderItemId === i.id);
        const accepted = roundQty(invoiceLines.reduce((s, ri) => s + (ri.acceptedQuantity || 0), 0));
        const received = roundQty(invoiceLines.reduce((s, ri) => s + (ri.quantityReceived || 0), 0));
        return {
          id: i.id,
          productId: i.productId,
          productName: i.productName,
          orderedQuantity: i.quantity,
          receivedQuantity: i.receivedQuantity,
          acceptedQuantity: accepted,
          returnedQuantity: i.returnedQuantity,
          poUnitCost: i.unitCost,
          lastInvoiceUnitCost: invoiceLines.length ? invoiceLines[invoiceLines.length - 1].unitCost : null,
          priceVariance: invoiceLines.length ? round2(invoiceLines[invoiceLines.length - 1].unitCost - i.unitCost) : null,
          receivingStatus: i.receivedQuantity <= 0 ? "not_received" : i.receivedQuantity >= i.quantity - 0.0001 ? "received" : "partial",
          shortQuantity: roundQty(Math.max(0, i.quantity - i.receivedQuantity)),
          lineTotal: i.totalCost,
        };
      }),
    };
  }

  async dashboard(tenantId: string) {
    const [rfqs, orders, invoices, shipments, receipts, discrepancies] = await Promise.all([
      this.prisma.requestForQuote.findMany({ where: { tenantId, status: { in: ["sent", "responded", "closed"] } }, select: { id: true, status: true, title: true, rfqNumber: true, updatedAt: true } }),
      this.prisma.purchaseOrder.findMany({ where: { tenantId }, include: { items: true, supplier: { select: { name: true } } } }),
      this.prisma.supplierInvoice.findMany({ where: { tenantId, status: { in: ["submitted", "approved"] } }, include: { payments: true, supplier: { select: { name: true } } } }),
      this.prisma.supplierDelivery.findMany({ where: { tenantId }, include: { purchaseOrder: { select: { poNumber: true } } } }),
      this.prisma.goodsReceipt.count({ where: { tenantId } }),
      this.prisma.purchaseDiscrepancy.count({ where: { tenantId, status: "open" } }),
    ]);
    const pendingQuotations = rfqs.filter((r) => r.status === "sent" || r.status === "responded").length;
    const awaitingAck = orders.filter((o) => o.status === "sent" || o.status === "acknowledged").length;
    const unpaidInvoices = invoices.map((i) => this.invoiceWithPayment(i)).filter((i) => i.paymentStatus !== "paid" && i.status !== "rejected");
    const pendingPayments = orders.filter((o) => ["partial", "unpaid", "overpaid"].includes(o.paymentStatus || "unpaid") && !["cancelled"].includes(o.status) && o.total - (o.paidAmount || 0) > 0.005).length;
    const shipmentsInTransit = shipments.filter((s) => ["loading_arranged", "confirmed", "shipped"].includes(s.status)).length;
    const awaitingCollection = shipments.filter((s) => s.status === "arrived_harbour").length;
    const awaitingInspection = shipments.filter((s) => s.status === "collected").length;
    const partialOrders = orders.filter((o) => o.status === "partial" || (o.items.some((i) => i.receivedQuantity > 0) && this.deriveReceivingStatus(o as any) === "partial")).length;
    return {
      counts: {
        pendingQuotations,
        awaitingAcknowledgement: awaitingAck,
        unpaidInvoices: unpaidInvoices.length,
        unpaidInvoicesValue: round2(unpaidInvoices.reduce((s, i) => s + i.outstandingAmount, 0)),
        pendingPayments,
        shipmentsInTransit,
        awaitingHarbourCollection: awaitingCollection,
        awaitingInspection,
        partiallyReceivedOrders: partialOrders,
        openDiscrepancies: discrepancies,
        receipts: receipts,
      },
      orders: orders.slice(0, 50).map((o) => ({ id: o.id, poNumber: o.poNumber, supplier: o.supplier?.name, status: o.status, receivingStatus: this.deriveReceivingStatus(o as any), paymentStatus: o.paymentStatus, total: o.total })),
      shipments: shipments.slice(0, 50),
      invoices: unpaidInvoices.slice(0, 50),
    };
  }

  // ─── Credit Notes (existing) ─────────────────────────────────────────────

  async createCreditNote(tenantId: string, data: CreateCreditNoteDto, outletId?: string, userId?: string) {
    const supplierReturn = await this.prisma.supplierReturn.findFirst({ where: { id: data.supplierReturnId, tenantId } });
    if (!supplierReturn) throw new NotFoundException("Supplier return not found");
    const existing = await this.prisma.supplierCreditNote.findFirst({ where: { tenantId, supplierReturnId: data.supplierReturnId } });
    if (existing) throw new BadRequestException("A credit note already exists for this return");
    const amount = data.amount ?? supplierReturn.subtotal;
    if (amount > supplierReturn.subtotal) throw new BadRequestException("Credit note amount cannot exceed return value");
    if (!supplierReturn.supplierId) throw new BadRequestException("Return has no supplier");
    return this.prisma.$transaction(async (tx) => {
      const creditNoteNumber = await this.nextNumber(tx, tenantId, supplierReturn.outletId || outletId, "supplier_credit_note", "CN");
      return tx.supplierCreditNote.create({
        data: {
          tenantId,
          outletId: supplierReturn.outletId || outletId || null,
          supplierId: supplierReturn.supplierId!,
          supplierReturnId: supplierReturn.id,
          creditNoteNumber,
          amount,
          issuedDate: data.issuedDate ? new Date(data.issuedDate) : new Date(),
          status: "pending",
          notes: data.notes,
        },
        include: { supplier: { select: { id: true, name: true } }, supplierReturn: { select: { returnNumber: true, reason: true } } },
      });
    });
  }

  async findAllCreditNotes(tenantId: string) {
    const notes = await this.prisma.supplierCreditNote.findMany({
      where: { tenantId },
      include: {
        supplier: { select: { id: true, name: true } },
        supplierReturn: { select: { returnNumber: true, reason: true } },
        applications: { select: { amountApplied: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return notes.map((n) => {
      const applied = n.applications.reduce((s, a) => s + a.amountApplied, 0);
      return { ...n, appliedAmount: round2(applied), remainingAmount: round2(n.amount - applied) };
    });
  }

  async findOneCreditNote(id: string, tenantId: string) {
    const note = await this.prisma.supplierCreditNote.findFirst({
      where: { id, tenantId },
      include: {
        supplier: { select: { id: true, name: true } },
        supplierReturn: { select: { returnNumber: true, reason: true, items: { include: { product: { select: { name: true } } } } } },
        applications: { include: { purchaseOrder: { select: { poNumber: true } } }, orderBy: { createdAt: "desc" } },
      },
    });
    if (!note) throw new NotFoundException("Credit note not found");
    const applied = note.applications.reduce((s, a) => s + a.amountApplied, 0);
    return { ...note, appliedAmount: round2(applied), remainingAmount: round2(note.amount - applied) };
  }

  async applyCreditNote(id: string, tenantId: string, data: ApplyCreditNoteDto) {
    const note = await this.findOneCreditNote(id, tenantId);
    if (note.status === "expired") throw new BadRequestException("Expired credit notes cannot be applied");
    if (note.status === "applied") throw new BadRequestException("Credit note is fully applied");
    if (data.amount > note.amount - note.appliedAmount) throw new BadRequestException("Cannot apply more than remaining credit");
    const po = await this.prisma.purchaseOrder.findFirst({ where: { id: data.purchaseOrderId, tenantId } });
    if (!po) throw new NotFoundException("Purchase order not found");
    if (po.status === "cancelled") throw new BadRequestException("Cannot apply credit to a cancelled PO");
    await this.prisma.supplierCreditApplication.create({ data: { tenantId, creditNoteId: id, purchaseOrderId: data.purchaseOrderId, amountApplied: data.amount } });
    const newApplied = round2(note.appliedAmount + data.amount);
    if (newApplied >= note.amount - 0.001) await this.prisma.supplierCreditNote.update({ where: { id }, data: { status: "applied" } });
    return this.findOneCreditNote(id, tenantId);
  }

  async expireCreditNote(id: string, tenantId: string) {
    const note = await this.findOneCreditNote(id, tenantId);
    if (note.status === "applied") throw new BadRequestException("Applied credit notes cannot be expired");
    return this.prisma.supplierCreditNote.update({ where: { id }, data: { status: "expired" } });
  }

  // ─── Analytics (existing) ────────────────────────────────────────────────

  async supplierAnalytics(tenantId: string) {
    const [suppliers, orders, returns] = await Promise.all([
      this.prisma.supplier.findMany({ where: { tenantId }, select: { id: true, name: true, rating: true, isActive: true }, orderBy: { name: "asc" } }),
      this.prisma.purchaseOrder.findMany({
        where: { tenantId, status: { not: "cancelled" } },
        include: { items: true, receipts: { select: { createdAt: true }, orderBy: { createdAt: "asc" } } },
      }),
      this.prisma.supplierReturn.findMany({ where: { tenantId }, include: { items: true } }),
    ]);
    const returnQtyByPO: Record<string, number> = {};
    for (const r of returns) {
      const qty = r.items.reduce((s, i) => s + i.quantity, 0);
      returnQtyByPO[r.purchaseOrderId] = (returnQtyByPO[r.purchaseOrderId] || 0) + qty;
    }
    const monthly = new Map<string, number>();
    for (const po of orders) {
      const key = `${po.createdAt.getFullYear()}-${String(po.createdAt.getMonth() + 1).padStart(2, "0")}`;
      monthly.set(key, (monthly.get(key) || 0) + po.total);
    }
    const monthlySpend = Array.from(monthly.entries()).map(([month, spend]) => ({ month, spend: round2(spend) })).sort((a, b) => a.month.localeCompare(b.month));
    const bySupplier = suppliers.map((s) => {
      const supplierOrders = orders.filter((po) => po.supplierId === s.id);
      const receivedOrders = supplierOrders.filter((po) => po.receipts.length > 0);
      const spend = supplierOrders.reduce((sum, po) => sum + po.total, 0);
      let leadDays = 0;
      for (const po of receivedOrders) {
        const from = po.sentAt || po.createdAt;
        const to = po.receipts[0].createdAt;
        if (to > from) leadDays += (to.getTime() - from.getTime()) / 86400000;
      }
      const avgLeadDays = receivedOrders.length ? Math.round((leadDays / receivedOrders.length) * 10) / 10 : null;
      const orderedQty = supplierOrders.reduce((s, po) => s + po.items.reduce((a, i) => a + i.quantity, 0), 0);
      const receivedQty = supplierOrders.reduce((s, po) => s + po.items.reduce((a, i) => a + i.receivedQuantity, 0), 0);
      const fillRate = orderedQty > 0 ? (receivedQty / orderedQty) * 100 : null;
      const returnedQty = supplierOrders.reduce((s, po) => s + (returnQtyByPO[po.id] || 0), 0);
      const returnRate = receivedQty > 0 ? (returnedQty / receivedQty) * 100 : null;
      const leadScore = avgLeadDays === null ? 0 : Math.max(0, 100 - avgLeadDays * 10);
      const fillScore = fillRate === null ? 0 : Math.min(100, fillRate);
      const returnScore = returnRate === null ? 100 : Math.max(0, 100 - returnRate * 2);
      const score = avgLeadDays === null && fillRate === null ? null : Math.round(leadScore * 0.4 + fillScore * 0.4 + returnScore * 0.2);
      return {
        supplierId: s.id, supplierName: s.name, rating: s.rating ?? null, isActive: s.isActive,
        spend: round2(spend), orderCount: supplierOrders.length,
        leadTimeDays: avgLeadDays, fillRate: fillRate === null ? null : Math.round(fillRate * 10) / 10,
        returnRate: returnRate === null ? null : Math.round(returnRate * 10) / 10, score,
      };
    });
    const scored = bySupplier.filter((s) => s.score !== null);
    const summary = {
      totalSpend: round2(bySupplier.reduce((s, x) => s + x.spend, 0)),
      avgLeadTimeDays: scored.length ? Math.round((scored.reduce((s, x) => s + (x.leadTimeDays || 0), 0) / scored.length) * 10) / 10 : null,
      avgFillRate: scored.length ? Math.round((scored.reduce((s, x) => s + (x.fillRate || 0), 0) / scored.length) * 10) / 10 : null,
      avgReturnRate: scored.length ? Math.round((scored.reduce((s, x) => s + (x.returnRate || 0), 0) / scored.length) * 10) / 10 : null,
    };
    return { summary, bySupplier, monthlySpend };
  }
}
