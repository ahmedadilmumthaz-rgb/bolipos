import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

@Injectable()
export class SupplierPortalService {
  constructor(private prisma: PrismaService) {}

  // ─── Scoped helpers ───────────────────────────────────────
  private async assertOwnPO(tenantId: string, supplierId: string, poId: string) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: { id: poId, tenantId, supplierId },
      include: { items: { include: { product: { select: { name: true, sku: true } } } }, outlet: true, supplier: true },
    });
    if (!po) throw new NotFoundException("Purchase order not found");
    return po;
  }

  private async assertOwnDelivery(tenantId: string, supplierId: string, id: string) {
    const delivery = await this.prisma.supplierDelivery.findFirst({
      where: { id, tenantId, supplierId },
      include: { purchaseOrder: true },
    });
    if (!delivery) throw new NotFoundException("Delivery not found");
    return delivery;
  }

  private async assertOwnInvoice(tenantId: string, supplierId: string, id: string) {
    const invoice = await this.prisma.supplierInvoice.findFirst({
      where: { id, tenantId, supplierId },
      include: { purchaseOrder: true },
    });
    if (!invoice) throw new NotFoundException("Invoice not found");
    return invoice;
  }

  // ─── Profile ──────────────────────────────────────────────
  async me(tenantId: string, supplierId: string, supplierUserId: string) {
    const [supplier, user] = await Promise.all([
      this.prisma.supplier.findFirst({ where: { id: supplierId, tenantId } }),
      this.prisma.supplierUser.findUnique({ where: { id: supplierUserId } }),
    ]);
    if (!supplier) throw new NotFoundException("Supplier not found");
    return {
      supplier: {
        id: supplier.id,
        name: supplier.name,
        phone: supplier.phone,
        email: supplier.email,
        address: supplier.address,
        boatName: supplier.boatName,
        island: supplier.island,
        rating: supplier.rating,
      },
      user: { email: user?.email, isActive: user?.isActive },
    };
  }

  // ─── Dashboard ────────────────────────────────────────────
  async dashboard(tenantId: string, supplierId: string) {
    const [orders, deliveries, invoices, creditNotes] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where: { tenantId, supplierId, status: { in: ["sent", "acknowledged", "accepted", "partially_confirmed", "pending_approval", "approved"] } },
        select: { id: true, total: true, status: true },
      }),
      this.prisma.supplierDelivery.findMany({
        where: { tenantId, supplierId, status: "delivered" },
        select: { id: true, deliveredAt: true },
      }),
      this.prisma.supplierInvoice.findMany({
        where: { tenantId, supplierId, status: "submitted" },
        select: { id: true, amount: true },
      }),
      this.prisma.supplierCreditNote.findMany({
        where: { tenantId, supplierId, status: "pending" },
        select: { id: true, amount: true },
      }),
    ]);

    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const deliveredThisMonth = deliveries.filter((d) => d.deliveredAt && d.deliveredAt >= monthStart);

    const perf = await this.performance(tenantId, supplierId);

    return {
      openOrders: orders.length,
      openOrderValue: round2(orders.reduce((s, o) => s + o.total, 0)),
      deliveredThisMonth: deliveredThisMonth.length,
      outstandingCredits: round2(creditNotes.reduce((s, c) => s + c.amount, 0)),
      outstandingCreditsCount: creditNotes.length,
      pendingInvoices: invoices.length,
      pendingInvoicesValue: round2(invoices.reduce((s, i) => s + i.amount, 0)),
      performance: perf.score,
    };
  }

  // ─── Orders ───────────────────────────────────────────────
  async orders(tenantId: string, supplierId: string, status?: string) {
    const where: any = { tenantId, supplierId };
    if (status) where.status = status;
    const orders = await this.prisma.purchaseOrder.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true } },
        items: { select: { id: true, quantity: true, receivedQuantity: true, unitCost: true, totalCost: true, product: { select: { name: true, sku: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });
    return orders.map((o) => ({
      id: o.id,
      poNumber: o.poNumber,
      status: o.status,
      date: o.createdAt,
      outlet: o.outlet?.name || "—",
      amount: o.total,
      notes: o.notes,
      acknowledgedAt: o.acknowledgedAt,
      acceptedAt: o.acceptedAt,
      rejectedAt: o.rejectedAt,
      rejectionReason: o.rejectionReason,
      items: o.items,
    }));
  }

  async orderDetail(tenantId: string, supplierId: string, poId: string) {
    const po = await this.assertOwnPO(tenantId, supplierId, poId);
    const [messages, deliveries, invoices] = await Promise.all([
      this.prisma.supplierMessage.findMany({
        where: { tenantId, purchaseOrderId: poId },
        include: { attachments: true },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.supplierDelivery.findMany({ where: { tenantId, purchaseOrderId: poId }, orderBy: { createdAt: "desc" } }),
      this.prisma.supplierInvoice.findMany({ where: { tenantId, purchaseOrderId: poId }, orderBy: { createdAt: "desc" } }),
    ]);
    return { ...po, messages, deliveries, invoices };
  }

  async acknowledgePO(tenantId: string, supplierId: string, poId: string) {
    const po = await this.assertOwnPO(tenantId, supplierId, poId);
    if (!["sent", "acknowledged"].includes(po.status)) {
      throw new BadRequestException(`Cannot acknowledge a ${po.status} order`);
    }
    const updated = await this.prisma.purchaseOrder.update({
      where: { id: poId },
      data: { status: "acknowledged", acknowledgedAt: new Date() },
      include: { items: true, outlet: true },
    });
    await this.prisma.supplierMessage.create({
      data: {
        tenantId,
        purchaseOrderId: poId,
        senderRole: "supplier",
        senderName: "Supplier",
        body: `Order ${po.poNumber} acknowledged.`,
      },
    });
    return updated;
  }

  async acceptPO(tenantId: string, supplierId: string, poId: string, note?: string) {
    const po = await this.assertOwnPO(tenantId, supplierId, poId);
    if (!["sent", "acknowledged"].includes(po.status)) {
      throw new BadRequestException(`Cannot accept a ${po.status} order`);
    }
    const updated = await this.prisma.purchaseOrder.update({
      where: { id: poId },
      data: { status: "accepted", acceptedAt: new Date(), rejectionReason: null },
      include: { items: true, outlet: true },
    });
    await this.prisma.supplierMessage.create({
      data: {
        tenantId,
        purchaseOrderId: poId,
        senderRole: "supplier",
        senderName: "Supplier",
        body: note ? `Order ${po.poNumber} accepted. ${note}` : `Order ${po.poNumber} accepted.`,
      },
    });
    return updated;
  }

  async rejectPO(tenantId: string, supplierId: string, poId: string, reason?: string) {
    const po = await this.assertOwnPO(tenantId, supplierId, poId);
    if (!["sent", "acknowledged"].includes(po.status)) {
      throw new BadRequestException(`Cannot reject a ${po.status} order`);
    }
    if (!reason) throw new BadRequestException("A reason is required to reject an order");
    const updated = await this.prisma.purchaseOrder.update({
      where: { id: poId },
      data: { status: "rejected", rejectedAt: new Date(), rejectionReason: reason },
      include: { items: true, outlet: true },
    });
    await this.prisma.supplierMessage.create({
      data: {
        tenantId,
        purchaseOrderId: poId,
        senderRole: "supplier",
        senderName: "Supplier",
        body: `Order ${po.poNumber} rejected. Reason: ${reason}`,
      },
    });
    return updated;
  }

  async requestChangesPO(tenantId: string, supplierId: string, poId: string, note?: string) {
    const po = await this.assertOwnPO(tenantId, supplierId, poId);
    if (!["sent", "acknowledged"].includes(po.status)) {
      throw new BadRequestException(`Cannot request changes on a ${po.status} order`);
    }
    const updated = await this.prisma.purchaseOrder.update({
      where: { id: poId },
      data: { status: "acknowledged", acknowledgedAt: po.acknowledgedAt || new Date() },
      include: { items: true, outlet: true },
    });
    await this.prisma.supplierMessage.create({
      data: {
        tenantId,
        purchaseOrderId: poId,
        senderRole: "supplier",
        senderName: "Supplier",
        body: note ? `Change requested: ${note}` : "Change requested for this order.",
      },
    });
    return updated;
  }

  // ─── Deliveries ───────────────────────────────────────────
  async deliveries(tenantId: string, supplierId: string) {
    return this.prisma.supplierDelivery.findMany({
      where: { tenantId, supplierId },
      include: { purchaseOrder: { select: { poNumber: true, total: true, outlet: { select: { name: true } } } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async confirmDelivery(tenantId: string, supplierId: string, data: { purchaseOrderId: string; deliveryDate?: string; note?: string }) {
    if (!data.purchaseOrderId) throw new BadRequestException("Purchase order is required");
    await this.assertOwnPO(tenantId, supplierId, data.purchaseOrderId);
    return this.prisma.supplierDelivery.create({
      data: {
        tenantId,
        supplierId,
        purchaseOrderId: data.purchaseOrderId,
        status: "confirmed",
        deliveryDate: data.deliveryDate ? new Date(data.deliveryDate) : null,
        note: data.note,
      },
      include: { purchaseOrder: { select: { poNumber: true } } },
    });
  }

  async shipDelivery(tenantId: string, supplierId: string, id: string) {
    const delivery = await this.assertOwnDelivery(tenantId, supplierId, id);
    if (delivery.status !== "confirmed") throw new BadRequestException(`Cannot ship a ${delivery.status} delivery`);
    return this.prisma.supplierDelivery.update({
      where: { id },
      data: { status: "shipped", shippedAt: new Date() },
      include: { purchaseOrder: { select: { poNumber: true } } },
    });
  }

  async markDelivered(tenantId: string, supplierId: string, id: string) {
    const delivery = await this.assertOwnDelivery(tenantId, supplierId, id);
    if (delivery.status === "delivered") throw new BadRequestException("Delivery already marked delivered");
    return this.prisma.supplierDelivery.update({
      where: { id },
      data: { status: "delivered", deliveredAt: new Date() },
      include: { purchaseOrder: { select: { poNumber: true } } },
    });
  }

  async attachDeliveryNote(tenantId: string, supplierId: string, id: string, fileUrl: string) {
    await this.assertOwnDelivery(tenantId, supplierId, id);
    return this.prisma.supplierDelivery.update({
      where: { id },
      data: { attachmentUrl: fileUrl },
      include: { purchaseOrder: { select: { poNumber: true } } },
    });
  }

  // ─── Invoices ─────────────────────────────────────────────
  async invoices(tenantId: string, supplierId: string) {
    return this.prisma.supplierInvoice.findMany({
      where: { tenantId, supplierId },
      include: { purchaseOrder: { select: { poNumber: true, total: true, outlet: { select: { name: true } } } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async submitInvoice(tenantId: string, supplierId: string, data: { purchaseOrderId: string; invoiceNumber: string; invoiceDate?: string; amount: number; notes?: string; fileUrl?: string }) {
    if (!data.purchaseOrderId || !data.invoiceNumber) throw new BadRequestException("Purchase order and invoice number are required");
    if (!data.amount || data.amount <= 0) throw new BadRequestException("Invoice amount must be greater than zero");
    await this.assertOwnPO(tenantId, supplierId, data.purchaseOrderId);
    return this.prisma.supplierInvoice.create({
      data: {
        tenantId,
        supplierId,
        purchaseOrderId: data.purchaseOrderId,
        invoiceNumber: data.invoiceNumber,
        invoiceDate: data.invoiceDate ? new Date(data.invoiceDate) : new Date(),
        amount: data.amount,
        notes: data.notes,
        fileUrl: data.fileUrl,
      },
      include: { purchaseOrder: { select: { poNumber: true } } },
    });
  }

  async attachInvoiceFile(tenantId: string, supplierId: string, id: string, fileUrl: string) {
    await this.assertOwnInvoice(tenantId, supplierId, id);
    return this.prisma.supplierInvoice.update({
      where: { id },
      data: { fileUrl },
      include: { purchaseOrder: { select: { poNumber: true } } },
    });
  }

  // ─── Messaging ────────────────────────────────────────────
  async messages(tenantId: string, supplierId: string, poId?: string) {
    const where: any = { tenantId };
    if (poId) {
      await this.assertOwnPO(tenantId, supplierId, poId);
      where.purchaseOrderId = poId;
    } else {
      const myPOs = await this.prisma.purchaseOrder.findMany({ where: { tenantId, supplierId }, select: { id: true } });
      where.purchaseOrderId = { in: myPOs.map((p) => p.id) };
    }
    const messages = await this.prisma.supplierMessage.findMany({
      where,
      include: { attachments: true, purchaseOrder: { select: { poNumber: true } } },
      orderBy: { createdAt: "asc" },
    });
    return messages;
  }

  async postMessage(tenantId: string, supplierId: string, supplierUserId: string, data: { purchaseOrderId: string; body: string; attachments?: { filename: string; fileUrl: string }[] }) {
    if (!data.purchaseOrderId || !data.body?.trim()) throw new BadRequestException("Purchase order and message body are required");
    const po = await this.assertOwnPO(tenantId, supplierId, data.purchaseOrderId);
    const supplier = await this.prisma.supplier.findFirst({ where: { id: supplierId, tenantId } });
    return this.prisma.supplierMessage.create({
      data: {
        tenantId,
        purchaseOrderId: data.purchaseOrderId,
        senderRole: "supplier",
        senderName: supplier?.name || "Supplier",
        body: data.body,
        attachments: data.attachments?.length ? { create: data.attachments } : undefined,
      },
      include: { attachments: true, purchaseOrder: { select: { poNumber: true } } },
    });
  }

  // ─── Performance ──────────────────────────────────────────
  async performance(tenantId: string, supplierId: string) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id: supplierId, tenantId },
      select: { id: true, name: true, rating: true },
    });
    if (!supplier) throw new NotFoundException("Supplier not found");

    const [orders, returns] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where: { tenantId, supplierId, status: { not: "cancelled" } },
        include: {
          items: true,
          receipts: { select: { createdAt: true }, orderBy: { createdAt: "asc" } },
          deliveries: { select: { status: true, deliveredAt: true, deliveryDate: true } },
        },
      }),
      this.prisma.supplierReturn.findMany({ where: { tenantId, supplierId }, include: { items: true } }),
    ]);

    const returnQty = returns.reduce((s, r) => s + r.items.reduce((a, i) => a + i.quantity, 0), 0);
    const receivedOrders = orders.filter((po) => po.receipts.length > 0);

    let leadDays = 0;
    for (const po of receivedOrders) {
      const from = po.sentAt || po.createdAt;
      const to = po.receipts[0].createdAt;
      if (to > from) leadDays += (to.getTime() - from.getTime()) / 86400000;
    }
    const leadTimeDays = receivedOrders.length ? round2(leadDays / receivedOrders.length) : null;

    const orderedQty = orders.reduce((s, po) => s + po.items.reduce((a, i) => a + i.quantity, 0), 0);
    const receivedQty = orders.reduce((s, po) => s + po.items.reduce((a, i) => a + i.receivedQuantity, 0), 0);
    const fillRate = orderedQty > 0 ? round2((receivedQty / orderedQty) * 100) : null;
    const returnRate = receivedQty > 0 ? round2((returnQty / receivedQty) * 100) : null;

    const deliveredOnTime = orders.reduce((s, po) => {
      for (const d of po.deliveries) {
        if (d.status === "delivered" && d.deliveryDate && d.deliveredAt && d.deliveredAt <= d.deliveryDate) s += 1;
      }
      return s;
    }, 0);
    const totalDeliveries = orders.reduce((s, po) => s + po.deliveries.length, 0);
    const deliveryScore = totalDeliveries > 0 ? round2((deliveredOnTime / totalDeliveries) * 100) : null;

    const leadScore = leadTimeDays === null ? 0 : Math.max(0, 100 - leadTimeDays * 10);
    const fillScore = fillRate === null ? 0 : Math.min(100, fillRate);
    const returnScore = returnRate === null ? 100 : Math.max(0, 100 - returnRate * 2);
    const score =
      leadTimeDays === null && fillRate === null
        ? null
        : Math.round(leadScore * 0.35 + fillScore * 0.35 + returnScore * 0.15 + (deliveryScore ?? 0) * 0.15);

    return {
      supplier: supplier.name,
      rating: supplier.rating ?? null,
      leadTimeDays,
      fillRate,
      returnRate,
      deliveryScore,
      score,
    };
  }

  // ─── Risk notifications (AI extension) ────────────────────
  async riskNotifications(tenantId: string, supplierId: string) {
    const end = new Date();
    const start = new Date(end.getTime() - 30 * 86400000);
    const prevStart = new Date(end.getTime() - 60 * 86400000);

    const [cur, prev] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where: { tenantId, supplierId, createdAt: { gte: start }, status: { not: "cancelled" } },
        include: {
          items: true,
          receipts: { select: { createdAt: true }, orderBy: { createdAt: "asc" } },
          deliveries: { select: { status: true, deliveredAt: true, deliveryDate: true } },
        },
      }),
      this.prisma.purchaseOrder.findMany({
        where: { tenantId, supplierId, createdAt: { gte: prevStart, lt: start }, status: { not: "cancelled" } },
        include: {
          items: true,
          receipts: { select: { createdAt: true }, orderBy: { createdAt: "asc" } },
          deliveries: { select: { status: true, deliveredAt: true, deliveryDate: true } },
        },
      }),
    ]);

    const aggregate = (orders: typeof cur) => {
      const received = orders.filter((po) => po.receipts.length > 0);
      let leadDays = 0;
      for (const po of received) {
        const from = po.sentAt || po.createdAt;
        const to = po.receipts[0].createdAt;
        if (to > from) leadDays += (to.getTime() - from.getTime()) / 86400000;
      }
      const orderedQty = orders.reduce((s, po) => s + po.items.reduce((a, i) => a + i.quantity, 0), 0);
      const receivedQty = orders.reduce((s, po) => s + po.items.reduce((a, i) => a + i.receivedQuantity, 0), 0);
      return {
        leadTimeDays: received.length ? leadDays / received.length : null,
        fillRate: orderedQty > 0 ? (receivedQty / orderedQty) * 100 : null,
      };
    };

    const curA = aggregate(cur);
    const prevA = aggregate(prev);

    const notifications: { type: string; severity: "positive" | "neutral" | "warning"; title: string; body: string; deltaPct?: number | null; deltaValue?: string }[] = [];

    if (curA.fillRate != null && prevA.fillRate != null && prevA.fillRate > 0 && curA.fillRate < prevA.fillRate - 5) {
      const deltaPct = round2(((curA.fillRate - prevA.fillRate) / prevA.fillRate) * 100);
      notifications.push({
        type: "fill_rate_drop",
        severity: "warning",
        title: "Fill rate dropped",
        body: `Your order fill rate fell from ${round2(prevA.fillRate)}% to ${round2(curA.fillRate)}% over the last 30 days.`,
        deltaPct,
      });
    }

    if (curA.leadTimeDays != null && prevA.leadTimeDays != null && prevA.leadTimeDays > 0 && curA.leadTimeDays > prevA.leadTimeDays + 0.5) {
      const deltaValue = round2(curA.leadTimeDays - prevA.leadTimeDays);
      notifications.push({
        type: "lead_time_increase",
        severity: "warning",
        title: "Average delivery time increased",
        body: `Average lead time grew from ${round2(prevA.leadTimeDays)} to ${round2(curA.leadTimeDays)} days over the last 30 days.`,
        deltaValue: `+${deltaValue} days`,
      });
    }

    if (notifications.length === 0) {
      notifications.push({
        type: "all_clear",
        severity: "positive",
        title: "No risk flags",
        body: "Your recent performance shows no material risk signals compared with the prior 30 days.",
      });
    }

    return { range: { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10) }, notifications };
  }
}