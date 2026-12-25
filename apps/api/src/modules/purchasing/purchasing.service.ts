import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { adjustOutletStock, getSettingsForContext } from "../../common/outlet.util";
import { CreatePurchaseOrderDto, CreatePoItemDto } from "./dto/create-po.dto";
import { CreateGoodsReceiptDto, CreateReceiptItemDto } from "./dto/create-receipt.dto";
import { CreateReturnDto } from "./dto/create-return.dto";
import { CreateDirectReceiptDto } from "./dto/create-direct-receipt.dto";
import { CreateCreditNoteDto, ApplyCreditNoteDto } from "./dto/create-credit-note.dto";

@Injectable()
export class PurchasingService {
  constructor(private prisma: PrismaService) {}

  // ─── Purchase Orders ──────────────────────────────────────

  async findAllPO(tenantId: string, status?: string) {
    const where: any = { tenantId };
    if (status) where.status = status;

    return this.prisma.purchaseOrder.findMany({
      where,
      include: {
        supplier: { select: { id: true, name: true } },
        items: {
          include: { product: { select: { id: true, name: true, sku: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOnePO(id: string, tenantId: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId },
      include: {
        supplier: true,
        items: {
          include: { product: { select: { id: true, name: true, sku: true } } },
        },
        receipts: {
          include: {
            items: {
              include: {
                product: { select: { id: true, name: true } },
              },
            },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!po) throw new NotFoundException("Purchase order not found");
    return po;
  }

  async createPO(tenantId: string, data: CreatePurchaseOrderDto, outletId?: string) {
    const { supplierId, items, notes } = data;
    if (!supplierId) throw new BadRequestException("Supplier is required");
    if (!items?.length) throw new BadRequestException("At least one item is required");

    // Auto-generate PO number
    const count = await this.prisma.purchaseOrder.count({
      where: { tenantId },
    });
    const poNumber = `PO-${String(count + 1).padStart(5, "0")}`;

    let subtotal = 0;
    const poItems = items.map((item: CreatePoItemDto) => {
      const totalCost = item.quantity * item.unitCost;
      subtotal += totalCost;
      return {
        productId: item.productId,
        quantity: item.quantity,
        unitCost: item.unitCost,
        totalCost,
      };
    });

    const tax = data.tax ?? 0;
    const total = subtotal + tax;

    return this.prisma.purchaseOrder.create({
      data: {
        tenantId,
        outletId: outletId || null,
        poNumber,
        supplierId,
        subtotal,
        tax,
        total,
        notes,
        items: { create: poItems },
      },
      include: {
        supplier: { select: { id: true, name: true } },
        items: {
          include: { product: { select: { id: true, name: true, sku: true } } },
        },
      },
    });
  }

  async updatePOStatus(id: string, tenantId: string, status: string) {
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

    const allowed = validTransitions[po.status] || [];
    if (!allowed.includes(status)) {
      throw new BadRequestException(
        `Cannot transition from ${po.status} to ${status}`
      );
    }

    const updateData: any = { status };
    if (status === "approved") {
      updateData.approvedAt = new Date();
    }
    if (status === "sent") {
      updateData.sentAt = new Date();
    }
    if (status === "acknowledged") {
      updateData.acknowledgedAt = new Date();
    }
    if (status === "accepted") {
      updateData.acceptedAt = new Date();
    }
    if (status === "rejected") {
      updateData.rejectedAt = new Date();
    }
    if (status === "accepted" || status === "acknowledged" || status === "sent") {
      updateData.rejectionReason = null;
    }

    return this.prisma.purchaseOrder.update({
      where: { id },
      data: updateData,
      include: {
        supplier: { select: { id: true, name: true } },
        items: {
          include: { product: { select: { id: true, name: true, sku: true } } },
        },
      },
    });
  }

  // ─── Approval Workflow ───────────────────────────────────

  async submitPO(id: string, tenantId: string, outletId?: string, submittedBy?: string) {
    const po = await this.findOnePO(id, tenantId);
    if (po.status !== "draft") throw new BadRequestException("Only draft POs can be submitted for approval");

    const settings = await getSettingsForContext(this.prisma, tenantId, outletId);
    const requireApproval = (settings as any)?.poRequireApproval ?? false;
    const threshold = (settings as any)?.poApprovalThreshold ?? 0;

    // Below threshold or approvals disabled → auto-approve
    if (!requireApproval || po.total < threshold) {
      return this.prisma.purchaseOrder.update({
        where: { id },
        data: { status: "approved", approvedBy: submittedBy, approvedAt: new Date() },
        include: {
          supplier: { select: { id: true, name: true } },
          items: {
            include: { product: { select: { id: true, name: true, sku: true } } },
          },
        },
      });
    }

    return this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: "pending_approval" },
      include: {
        supplier: { select: { id: true, name: true } },
        items: {
          include: { product: { select: { id: true, name: true, sku: true } } },
        },
      },
    });
  }

  async approvePO(id: string, tenantId: string, approvedBy?: string) {
    const po = await this.findOnePO(id, tenantId);
    if (po.status !== "pending_approval") throw new BadRequestException("Only POs pending approval can be approved");

    return this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: "approved", approvedBy, approvedAt: new Date(), rejectionReason: null },
      include: {
        supplier: { select: { id: true, name: true } },
        items: {
          include: { product: { select: { id: true, name: true, sku: true } } },
        },
      },
    });
  }

  async rejectPO(id: string, tenantId: string, reason?: string) {
    const po = await this.findOnePO(id, tenantId);
    if (po.status !== "pending_approval") throw new BadRequestException("Only POs pending approval can be rejected");

    return this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: "draft", rejectionReason: reason || "Rejected" },
      include: {
        supplier: { select: { id: true, name: true } },
        items: {
          include: { product: { select: { id: true, name: true, sku: true } } },
        },
      },
    });
  }

  // ─── Goods Receipts ───────────────────────────────────────

  async findAllReceipts(tenantId: string) {
    return this.prisma.goodsReceipt.findMany({
      where: { tenantId },
      include: {
        purchaseOrder: { select: { poNumber: true, supplier: { select: { name: true } } } },
        items: {
          include: { product: { select: { id: true, name: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOneReceipt(id: string, tenantId: string) {
    const receipt = await this.prisma.goodsReceipt.findFirst({
      where: { id, tenantId },
      include: {
        purchaseOrder: { select: { poNumber: true, supplier: { select: { name: true } } } },
        items: {
          include: { product: { select: { id: true, name: true, sku: true } } },
        },
      },
    });
    if (!receipt) throw new NotFoundException("Goods receipt not found");
    return receipt;
  }

  async returnPO(tenantId: string, id: string, data: CreateReturnDto) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId },
      include: { items: true },
    });
    if (!po) throw new NotFoundException("Purchase order not found");

    // Returned stock leaves the outlet the PO was received into
    const targetOutletId = po.outletId || null;

    const count = await this.prisma.supplierReturn.count({ where: { tenantId } });
    const returnNumber = `SR-${String(count + 1).padStart(5, "0")}`;

    return this.prisma.$transaction(async (tx) => {
      let subtotal = 0;
      const returnItems: { purchaseOrderItemId: string; productId: string; quantity: number; unitCost: number; totalCost: number }[] = [];

      for (const item of data.items) {
        const poItem = po.items.find((pi) => pi.id === item.purchaseOrderItemId);
        if (!poItem) throw new NotFoundException(`PO item ${item.purchaseOrderItemId} not found`);
        if (item.quantity > poItem.receivedQuantity - poItem.returnedQuantity) {
          throw new BadRequestException(
            `Cannot return more than remaining received quantity for item ${poItem.id}`
          );
        }

        // Update PO item returned quantity
        await tx.purchaseOrderItem.update({
          where: { id: item.purchaseOrderItemId },
          data: { returnedQuantity: { increment: item.quantity } },
        });

        // Reverse stock at the receiving outlet
        if (targetOutletId) {
          await adjustOutletStock(tx, tenantId, targetOutletId, poItem.productId, -item.quantity);
        } else {
          await tx.product.update({
            where: { id: poItem.productId },
            data: { stock: { decrement: item.quantity } },
          });
        }

        // Record stock movement
        await tx.stockMovement.create({
          data: {
            tenantId,
            outletId: targetOutletId,
            productId: poItem.productId,
            type: "purchase_return",
            quantity: -item.quantity,
            referenceId: po.id, referenceType: "purchase_order",
            notes: `Returned: ${data.reason}`,
          },
        });

        const totalCost = poItem.unitCost * item.quantity;
        subtotal += totalCost;
        returnItems.push({
          purchaseOrderItemId: poItem.id,
          productId: poItem.productId,
          quantity: item.quantity,
          unitCost: poItem.unitCost,
          totalCost,
        });
      }

      // Persist supplier return document
      const supplierReturn = await tx.supplierReturn.create({
        data: {
          tenantId,
          outletId: targetOutletId,
          purchaseOrderId: po.id,
          supplierId: po.supplierId,
          returnNumber,
          reason: data.reason,
          subtotal,
          items: { create: returnItems },
        },
        include: {
          items: {
            include: { product: { select: { id: true, name: true, sku: true } } },
          },
        },
      });

      return supplierReturn;
    });
  }

  async findAllReturns(tenantId: string) {
    return this.prisma.supplierReturn.findMany({
      where: { tenantId },
      include: {
        purchaseOrder: { select: { poNumber: true } },
        supplier: { select: { id: true, name: true } },
        items: {
          include: { product: { select: { id: true, name: true, sku: true } } },
        },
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
        items: {
          include: { product: { select: { id: true, name: true, sku: true } } },
        },
      },
    });
    if (!supplierReturn) throw new NotFoundException("Supplier return not found");
    return supplierReturn;
  }

  // ─── Upfront payment (prepaid suppliers) ──────────────────

  async recordPayment(id: string, tenantId: string, data: { amount: number; method?: string; reference?: string }) {
    const po = await this.prisma.purchaseOrder.findFirst({ where: { id, tenantId }, select: { total: true, paidAmount: true } });
    if (!po) throw new NotFoundException("Purchase order not found");
    if (!data.amount || data.amount <= 0) throw new BadRequestException("Payment amount must be greater than zero");

    const paid = Math.round(((po.paidAmount || 0) + data.amount) * 100) / 100;
    const paymentStatus = paid >= po.total - 0.001 ? "paid" : "partial";

    return this.prisma.purchaseOrder.update({
      where: { id },
      data: {
        paidAmount: paid,
        paymentStatus,
        paymentMethod: data.method || "bank_transfer",
        paymentReference: data.reference,
        paidAt: new Date(),
      },
      include: { supplier: { select: { id: true, name: true } }, items: true },
    });
  }

  // ─── Credit Notes ─────────────────────────────────────────

  async createCreditNote(tenantId: string, data: CreateCreditNoteDto, outletId?: string) {
    const supplierReturn = await this.prisma.supplierReturn.findFirst({
      where: { id: data.supplierReturnId, tenantId },
    });
    if (!supplierReturn) throw new NotFoundException("Supplier return not found");

    // Prevent duplicate credit notes against the same return
    const existing = await this.prisma.supplierCreditNote.findFirst({
      where: { tenantId, supplierReturnId: data.supplierReturnId },
    });
    if (existing) throw new BadRequestException("A credit note already exists for this return");

    const amount = data.amount ?? supplierReturn.subtotal;
    if (amount > supplierReturn.subtotal) {
      throw new BadRequestException("Credit note amount cannot exceed return value");
    }

    const count = await this.prisma.supplierCreditNote.count({ where: { tenantId } });
    const creditNoteNumber = `CN-${String(count + 1).padStart(5, "0")}`;
    if (!supplierReturn.supplierId) throw new BadRequestException("Return has no supplier");

    return this.prisma.supplierCreditNote.create({
      data: {
        tenantId,
        outletId: outletId || null,
        supplierId: supplierReturn.supplierId,
        supplierReturnId: supplierReturn.id,
        creditNoteNumber,
        amount,
        issuedDate: data.issuedDate ? new Date(data.issuedDate) : new Date(),
        status: "pending",
        notes: data.notes,
      },
      include: {
        supplier: { select: { id: true, name: true } },
        supplierReturn: { select: { returnNumber: true, reason: true } },
      },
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
      return { ...n, appliedAmount: Math.round(applied * 100) / 100, remainingAmount: Math.round((n.amount - applied) * 100) / 100 };
    });
  }

  async findOneCreditNote(id: string, tenantId: string) {
    const note = await this.prisma.supplierCreditNote.findFirst({
      where: { id, tenantId },
      include: {
        supplier: { select: { id: true, name: true } },
        supplierReturn: {
          select: { returnNumber: true, reason: true, items: { include: { product: { select: { name: true } } } } },
        },
        applications: {
          include: { purchaseOrder: { select: { poNumber: true } } },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!note) throw new NotFoundException("Credit note not found");
    const applied = note.applications.reduce((s, a) => s + a.amountApplied, 0);
    return { ...note, appliedAmount: Math.round(applied * 100) / 100, remainingAmount: Math.round((note.amount - applied) * 100) / 100 };
  }

  async applyCreditNote(id: string, tenantId: string, data: ApplyCreditNoteDto) {
    const note = await this.findOneCreditNote(id, tenantId);
    if (note.status === "expired") throw new BadRequestException("Expired credit notes cannot be applied");
    if (note.status === "applied") throw new BadRequestException("Credit note is fully applied");

    const applied = note.appliedAmount;
    if (data.amount > note.amount - applied) {
      throw new BadRequestException("Cannot apply more than remaining credit");
    }

    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id: data.purchaseOrderId, tenantId },
    });
    if (!po) throw new NotFoundException("Purchase order not found");
    if (po.status === "cancelled") throw new BadRequestException("Cannot apply credit to a cancelled PO");

    await this.prisma.supplierCreditApplication.create({
      data: {
        tenantId,
        creditNoteId: id,
        purchaseOrderId: data.purchaseOrderId,
        amountApplied: data.amount,
      },
    });

    const newApplied = Math.round((applied + data.amount) * 100) / 100;
    if (newApplied >= note.amount - 0.001) {
      await this.prisma.supplierCreditNote.update({
        where: { id },
        data: { status: "applied" },
      });
    }

    return this.findOneCreditNote(id, tenantId);
  }

  async expireCreditNote(id: string, tenantId: string) {
    const note = await this.findOneCreditNote(id, tenantId);
    if (note.status === "applied") throw new BadRequestException("Applied credit notes cannot be expired");

    return this.prisma.supplierCreditNote.update({
      where: { id },
      data: { status: "expired" },
    });
  }

  async createDirectReceipt(tenantId: string, data: CreateDirectReceiptDto, outletId?: string) {
    const count = await this.prisma.goodsReceipt.count({ where: { tenantId } });
    const receiptNumber = `GR-${String(count + 1).padStart(5, "0")}`;

    return this.prisma.$transaction(async (tx) => {
      const receipt = await tx.goodsReceipt.create({
        data: {
          tenantId,
          outletId: outletId || null,
          receiptNumber,
          invoiceNumber: data.invoiceNumber,
          invoiceDate: data.invoiceDate ? new Date(data.invoiceDate) : undefined,
          subtotalExclGst: data.subtotalExclGst ?? 0,
          gstAmount: data.gstAmount ?? 0,
          freightCost: data.freightCost ?? 0,
          notes: data.notes,
          unitPriceIncludesTax: data.unitPriceIncludesTax ?? false,
          allocateCosts: data.allocateCosts ?? false,
          items: {
            create: data.items.map((item) => ({
              productId: item.productId,
              quantityReceived: item.quantityReceived,
              unitCost: item.unitCost,
            })),
          },
        },
        include: {
          items: { include: { product: { select: { id: true, name: true } } } },
        },
      });

      for (const item of data.items) {
        const qty = item.quantityReceived;
        if (outletId) {
          await adjustOutletStock(tx, tenantId, outletId, item.productId, qty);
        } else {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: qty } },
          });
        }

        await tx.stockMovement.create({
          data: {
            tenantId,
            outletId: outletId || null,
            productId: item.productId,
            type: "purchase_receipt",
            quantity: qty,
            referenceId: receiptNumber, referenceType: "direct_receipt",
            notes: `Direct receipt — Invoice ${data.invoiceNumber}`,
          },
        });
      }

      return receipt;
    });
  }

  async createReceipt(tenantId: string, data: CreateGoodsReceiptDto, outletId?: string) {
    const { purchaseOrderId, items, notes, invoiceNumber, invoiceDate, subtotalExclGst, gstAmount, freightCost } = data;
    if (!purchaseOrderId) throw new BadRequestException("Purchase order is required");
    if (!items?.length) throw new BadRequestException("At least one item is required");

    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id: purchaseOrderId, tenantId },
      include: { items: true },
    });
    if (!po) throw new NotFoundException("Purchase order not found");

    // Stock lands on the outlet the PO was created for (fall back to the requesting outlet)
    const targetOutletId = po.outletId || outletId || null;

    // Auto-generate receipt number
    const count = await this.prisma.goodsReceipt.count({
      where: { tenantId },
    });
    const receiptNumber = `GR-${String(count + 1).padStart(5, "0")}`;

    return this.prisma.$transaction(async (tx) => {
      const receipt = await tx.goodsReceipt.create({
        data: {
          tenantId,
          outletId: targetOutletId,
          receiptNumber,
          purchaseOrderId,
          notes,
          invoiceNumber,
          invoiceDate: invoiceDate ? new Date(invoiceDate) : undefined,
          subtotalExclGst: subtotalExclGst ?? 0,
          gstAmount: gstAmount ?? 0,
          freightCost: freightCost ?? 0,
          items: {
            create: items.map((item: CreateReceiptItemDto) => ({
              purchaseOrderItemId: item.purchaseOrderItemId,
              productId: item.productId,
              quantityReceived: item.quantityReceived,
              unitCost: item.unitCost,
            })),
          },
        },
        include: {
          items: {
            include: { product: { select: { id: true, name: true } } },
          },
        },
      });

      // Update PO item received quantities and outlet stock
      for (const item of items) {
        const poItem = po.items.find((pi) => pi.id === item.purchaseOrderItemId);
        if (!poItem) continue;

        const newReceived = poItem.receivedQuantity + item.quantityReceived;

        // Update PO item received quantity
        await tx.purchaseOrderItem.update({
          where: { id: item.purchaseOrderItemId },
          data: { receivedQuantity: newReceived },
        });

        // Update outlet stock with the received quantity
        if (targetOutletId) {
          await adjustOutletStock(tx, tenantId, targetOutletId, item.productId, item.quantityReceived);
        } else {
          await tx.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.quantityReceived } },
          });
        }

        // Record stock movement
        await tx.stockMovement.create({
          data: {
            tenantId,
            outletId: targetOutletId,
            productId: item.productId,
            type: "purchase_receipt",
            quantity: item.quantityReceived,
            referenceId: receiptNumber, referenceType: "purchase_order",
            notes: `Received via PO ${po.poNumber}`,
          },
        });
      }

      // Update PO status based on received quantities
      const allItems = po.items;
      const allReceived = allItems.every(
        (pi) => pi.receivedQuantity + (items.find((i: CreateReceiptItemDto) => i.purchaseOrderItemId === pi.id)?.quantityReceived || 0) >= pi.quantity
      );
      const anyReceived = allItems.some(
        (pi) => pi.receivedQuantity + (items.find((i: CreateReceiptItemDto) => i.purchaseOrderItemId === pi.id)?.quantityReceived || 0) > 0
      );

      if (allReceived && po.status !== "received") {
        await tx.purchaseOrder.update({
          where: { id: purchaseOrderId },
          data: { status: "received" },
        });
      } else if (anyReceived && po.status === "sent") {
        await tx.purchaseOrder.update({
          where: { id: purchaseOrderId },
          data: { status: "partial" },
        });
      }

      return receipt;
    });
  }

  // ─── Analytics ────────────────────────────────────────────

  async supplierAnalytics(tenantId: string) {
    const [suppliers, orders, returns] = await Promise.all([
      this.prisma.supplier.findMany({
        where: { tenantId },
        select: { id: true, name: true, rating: true, isActive: true },
        orderBy: { name: "asc" },
      }),
      this.prisma.purchaseOrder.findMany({
        where: { tenantId, status: { not: "cancelled" } },
        include: {
          items: true,
          receipts: { select: { createdAt: true }, orderBy: { createdAt: "asc" } },
        },
      }),
      this.prisma.supplierReturn.findMany({
        where: { tenantId },
        include: { items: true },
      }),
    ]);

    const returnQtyByPO: Record<string, number> = {};
    for (const r of returns) {
      const qty = r.items.reduce((s, i) => s + i.quantity, 0);
      returnQtyByPO[r.purchaseOrderId] = (returnQtyByPO[r.purchaseOrderId] || 0) + qty;
    }

    // Monthly spend (all non-cancelled POs)
    const monthly = new Map<string, number>();
    for (const po of orders) {
      const key = `${po.createdAt.getFullYear()}-${String(po.createdAt.getMonth() + 1).padStart(2, "0")}`;
      monthly.set(key, (monthly.get(key) || 0) + po.total);
    }
    const monthlySpend = Array.from(monthly.entries())
      .map(([month, spend]) => ({ month, spend: Math.round(spend * 100) / 100 }))
      .sort((a, b) => a.month.localeCompare(b.month));

    const bySupplier = suppliers.map((s) => {
      const supplierOrders = orders.filter((po) => po.supplierId === s.id);
      const receivedOrders = supplierOrders.filter((po) => po.receipts.length > 0);

      const spend = supplierOrders.reduce((sum, po) => sum + po.total, 0);

      // Lead time: avg (first receipt date - sent date or created date), in days
      let leadDays = 0;
      for (const po of receivedOrders) {
        const from = po.sentAt || po.createdAt;
        const to = po.receipts[0].createdAt;
        if (to > from) {
          leadDays += (to.getTime() - from.getTime()) / 86400000;
        }
      }
      const avgLeadDays = receivedOrders.length ? Math.round((leadDays / receivedOrders.length) * 10) / 10 : null;

      // Fill rate: total received qty / total ordered qty (non-cancelled POs)
      const orderedQty = supplierOrders.reduce((s, po) => s + po.items.reduce((a, i) => a + i.quantity, 0), 0);
      const receivedQty = supplierOrders.reduce((s, po) => s + po.items.reduce((a, i) => a + i.receivedQuantity, 0), 0);
      const fillRate = orderedQty > 0 ? (receivedQty / orderedQty) * 100 : null;

      // Return rate: returned qty / received qty
      const returnedQty = supplierOrders.reduce((s, po) => s + (returnQtyByPO[po.id] || 0), 0);
      const returnRate = receivedQty > 0 ? (returnedQty / receivedQty) * 100 : null;

      // Delivery reliability score: 40% lead time, 40% fill rate, 20% return rate
      const leadScore = avgLeadDays === null ? 0 : Math.max(0, 100 - avgLeadDays * 10);
      const fillScore = fillRate === null ? 0 : Math.min(100, fillRate);
      const returnScore = returnRate === null ? 100 : Math.max(0, 100 - returnRate * 2);
      const score =
        avgLeadDays === null && fillRate === null
          ? null
          : Math.round(leadScore * 0.4 + fillScore * 0.4 + returnScore * 0.2);

      return {
        supplierId: s.id,
        supplierName: s.name,
        rating: s.rating ?? null,
        isActive: s.isActive,
        spend: Math.round(spend * 100) / 100,
        orderCount: supplierOrders.length,
        leadTimeDays: avgLeadDays,
        fillRate: fillRate === null ? null : Math.round(fillRate * 10) / 10,
        returnRate: returnRate === null ? null : Math.round(returnRate * 10) / 10,
        score,
      };
    });

    const scored = bySupplier.filter((s) => s.score !== null);
    const summary = {
      totalSpend: Math.round(bySupplier.reduce((s, x) => s + x.spend, 0) * 100) / 100,
      avgLeadTimeDays: scored.length
        ? Math.round((scored.reduce((s, x) => s + (x.leadTimeDays || 0), 0) / scored.length) * 10) / 10
        : null,
      avgFillRate: scored.length
        ? Math.round((scored.reduce((s, x) => s + (x.fillRate || 0), 0) / scored.length) * 10) / 10
        : null,
      avgReturnRate: scored.length
        ? Math.round((scored.reduce((s, x) => s + (x.returnRate || 0), 0) / scored.length) * 10) / 10
        : null,
    };

    return { summary, bySupplier, monthlySpend };
  }
}
