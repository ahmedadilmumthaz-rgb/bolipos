import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { getProductOverrides, applyProductOverrides, adjustOutletStock, getOutletStock, type ProductOverrides } from "../../common/outlet.util";
import { CreateTransferDto } from "./dto/create-transfer.dto";
import { CreateBatchDto } from "./dto/create-batch.dto";
import { CreateStockCountDto, StockCountItemDto } from "./dto/create-stock-count.dto";
import { WastageDto } from "./dto/wastage.dto";

@Injectable()
export class InventoryService {
  constructor(private prisma: PrismaService) {}

  private currentTenant: string | null = null;

  // ── Stock ──────────────────────────────────────────────

  async getStock(tenantId: string, outletId?: string | null) {
    const products = await this.prisma.product.findMany({
      where: { tenantId, trackStock: true },
      select: {
        id: true,
        name: true,
        sku: true,
        barcode: true,
        stock: true,
        lowStockThreshold: true,
        sellingPrice: true,
        costPrice: true,
        category: { select: { name: true } },
        brand: { select: { name: true } },
        unit: { select: { name: true } },
      },
      orderBy: { name: "asc" },
    });
    const overrides = await getProductOverrides(this.prisma, tenantId, outletId);
    return applyProductOverrides(products as any, overrides);
  }

  async getExpiringBatches(tenantId: string, thresholdDays?: number) {
    if (!thresholdDays) {
      const settings = await this.prisma.tenantSettings.findUnique({ where: { tenantId }, select: { expiryAlertDays: true } });
      thresholdDays = settings?.expiryAlertDays ?? 30;
    }
    const now = new Date();
    const threshold = new Date(now.getTime() + thresholdDays * 24 * 60 * 60 * 1000);

    const batches = await this.prisma.stockBatch.findMany({
      where: { tenantId, quantity: { gt: 0 } },
      include: { product: { select: { id: true, name: true, sku: true } } },
      orderBy: { expiryDate: "asc" },
    });

    const expired = batches.filter((b) => b.expiryDate && b.expiryDate < now);
    const expiringSoon = batches.filter((b) => b.expiryDate && b.expiryDate >= now && b.expiryDate <= threshold);

    // Auto-create notifications for expiring batches
    const existingNotifications = await this.prisma.notification.findMany({
      where: { tenantId, type: "expiry_alert", createdAt: { gte: new Date(now.getTime() - 86400000) } },
      select: { message: true },
    });
    const existingMessages = new Set(existingNotifications.map((n) => n.message));

    for (const b of expired) {
      const msg = `Expired: ${b.product?.name} (batch ${b.batchNumber})`;
      if (!existingMessages.has(msg)) {
        await this.prisma.notification.create({ data: { tenantId, type: "expiry_alert", title: "Batch Expired", message: msg, link: "/inventory?tab=expiring" } }).catch(() => {});
      }
    }
    for (const b of expiringSoon) {
      const days = Math.ceil((b.expiryDate!.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      const msg = `Expiring in ${days}d: ${b.product?.name} (batch ${b.batchNumber})`;
      if (!existingMessages.has(msg)) {
        await this.prisma.notification.create({ data: { tenantId, type: "expiry_alert", title: "Batch Expiring Soon", message: msg, link: "/inventory?tab=expiring" } }).catch(() => {});
      }
    }

    return {
      expired: expired.map((b) => ({ id: b.id, batchNumber: b.batchNumber, quantity: b.quantity, expiryDate: b.expiryDate, costPrice: b.costPrice, product: b.product, daysUntilExpiry: b.expiryDate ? Math.ceil((b.expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)) : null })),
      expiringSoon: expiringSoon.map((b) => ({ id: b.id, batchNumber: b.batchNumber, quantity: b.quantity, expiryDate: b.expiryDate, costPrice: b.costPrice, product: b.product, daysUntilExpiry: b.expiryDate ? Math.ceil((b.expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)) : null })),
      alertCount: expired.length + expiringSoon.length,
    };
  }

  async getStockAlerts(tenantId: string, outletId?: string | null) {
    const products = await this.prisma.product.findMany({
      where: { tenantId, trackStock: true },
      select: {
        id: true, name: true, sku: true, barcode: true,
        stock: true, lowStockThreshold: true, sellingPrice: true, costPrice: true,
        category: { select: { name: true } },
        unit: { select: { name: true } },
      },
      orderBy: { stock: "asc" },
    });
    const overrides = await getProductOverrides(this.prisma, tenantId, outletId);
    applyProductOverrides(products as any, overrides);

    const outOfStock = products.filter((p) => p.stock <= 0);
    const lowStock = products.filter((p) => p.lowStockThreshold != null && p.stock > 0 && p.stock <= p.lowStockThreshold);

    return {
      outOfStock: outOfStock.map((p) => ({ ...p, suggestedOrder: Math.max(p.lowStockThreshold ?? 10, 10) })),
      lowStock: lowStock.map((p) => ({ ...p, suggestedOrder: (p.lowStockThreshold ?? 10) - p.stock + 5 })),
      alertCount: outOfStock.length + lowStock.length,
    };
  }

  async getMovements(tenantId: string, productId?: string, _outletId?: string, from?: string, to?: string) {
    const where: any = { tenantId };
    if (productId) where.productId = productId;
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(from);
      if (to) where.createdAt.lte = new Date(to);
    }
    return this.prisma.stockMovement.findMany({
      where,
      include: { product: { select: { name: true, sku: true } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
  }

  async adjustStock(tenantId: string, productId: string, quantity: number, type: string, notes?: string, outletId?: string | null) {
    const product = await this.prisma.product.findFirst({ where: { id: productId, tenantId } });
    if (!product) throw new NotFoundException("Product not found");

    let before: number;
    let after: number;
    if (outletId) {
      const r = await adjustOutletStock(this.prisma, tenantId, outletId, productId, quantity);
      before = r.before;
      after = r.after;
    } else {
      before = product.stock;
      const updated = await this.prisma.product.update({
        where: { id: productId },
        data: { stock: { increment: quantity } },
      });
      after = updated.stock;
    }

    await this.prisma.stockMovement.create({
      data: { tenantId, productId, outletId: outletId || undefined, type, quantity, beforeQty: before, afterQty: after, notes },
    });
    if (product.lowStockThreshold && after <= product.lowStockThreshold && after > 0) {
      await this.prisma.notification.create({
        data: {
          tenantId,
          type: "low_stock",
          title: `Low stock: ${product.name}`,
          message: `${after} units remaining (threshold: ${product.lowStockThreshold})`,
          link: "/inventory",
        },
      }).catch(() => {});
    }

    return { id: productId, stock: after };
  }

  // ── Transfers ──────────────────────────────────────────

  private transferInclude() {
    return {
      product: { select: { name: true, sku: true } },
      source: { select: { name: true } },
      dest: { select: { name: true } },
      items: {
        include: { product: { select: { name: true, sku: true } } },
      },
    };
  }

  /** Resolve items for a transfer: prefer the explicit multi-item array, else the legacy single-product fields. */
  private async resolveTransferItems(tenantId: string, data: CreateTransferDto) {
    let items: { productId: string; quantity: number }[] = [];
    if (data.items && data.items.length > 0) {
      items = data.items;
    } else if (data.productId && data.quantity) {
      items = [{ productId: data.productId, quantity: data.quantity }];
    }
    if (items.length === 0) throw new BadRequestException("At least one transfer item is required");

    const ids = items.map((i) => i.productId);
    const products = await this.prisma.product.findMany({ where: { id: { in: ids }, tenantId } });
    const byId = new Map(products.map((p) => [p.id, p]));
    for (const it of items) {
      if (!byId.has(it.productId)) throw new NotFoundException(`Product ${it.productId} not found`);
    }
    return items;
  }

  /** Read a product's stock in an outlet context (override when materialized, else base). */
  private async stockFor(productId: string, outletId?: string | null): Promise<number> {
    if (!outletId) {
      const p = await this.prisma.product.findUnique({ where: { id: productId }, select: { stock: true } });
      return p?.stock ?? 0;
    }
    return getOutletStock(this.prisma, this.currentTenant!, outletId, productId);
  }

  private async adjustFor(productId: string, outletId: string | null | undefined, delta: number) {
    if (!outletId) {
      const p = await this.prisma.product.update({ where: { id: productId }, data: { stock: { increment: delta } } });
      return { before: p.stock - delta, after: p.stock };
    }
    return adjustOutletStock(this.prisma, this.currentTenant!, outletId, productId, delta);
  }

  async getTransfers(tenantId: string) {
    return this.prisma.stockTransfer.findMany({
      where: { tenantId },
      include: this.transferInclude(),
      orderBy: { createdAt: "desc" },
    });
  }

  async createTransfer(tenantId: string, data: CreateTransferDto) {
    this.currentTenant = tenantId;
    const items = await this.resolveTransferItems(tenantId, data);

    // Validate stock at the source (outlet-aware when a source outlet is given)
    for (const it of items) {
      const stock = await this.stockFor(it.productId, data.sourceOutletId);
      if (stock < it.quantity) {
        const p = await this.prisma.product.findUnique({ where: { id: it.productId }, select: { name: true } });
        throw new BadRequestException(`Insufficient stock for ${p?.name || it.productId}: ${stock} available, ${it.quantity} requested`);
      }
    }

    const transfer = await this.prisma.$transaction(async (tx) => {
      // Decrement source stock (outlet-aware)
      for (const it of items) {
        await this.adjustFor(it.productId, data.sourceOutletId, -it.quantity);
      }

      const transferNumber = await this.nextTransferNumber(tenantId);
      const created = await tx.stockTransfer.create({
        data: {
          tenantId,
          transferNumber,
          sourceOutletId: data.sourceOutletId,
          destOutletId: data.destOutletId,
          productId: items[0].productId,
          quantity: items[0].quantity,
          notes: data.notes,
          items: {
            create: items.map((it) => ({ productId: it.productId, quantity: it.quantity })),
          },
        },
        include: this.transferInclude(),
      });

      for (const it of items) {
        await tx.stockMovement.create({
          data: {
            tenantId,
            productId: it.productId,
            outletId: data.sourceOutletId || undefined,
            type: "transfer",
            quantity: -it.quantity,
            referenceId: created.id,
            referenceType: "transfer",
            notes: data.notes || `Transfer ${created.transferNumber} to ${data.destOutletId || "unknown"}`,
          },
        });
      }
      return created;
    });

    return transfer;
  }

  async acceptTransfer(tenantId: string, id: string) {
    this.currentTenant = tenantId;
    const transfer = await this.prisma.stockTransfer.findFirst({ where: { id, tenantId }, include: { items: true } });
    if (!transfer) throw new NotFoundException("Transfer not found");
    if (transfer.status !== "pending") throw new BadRequestException("Transfer is not pending");

    const items = transfer.items.length > 0
      ? transfer.items
      : transfer.productId && transfer.quantity
        ? [{ productId: transfer.productId, quantity: transfer.quantity }]
        : [];

    return this.prisma.$transaction(async (tx) => {
      for (const it of items) {
        if (transfer.destOutletId) {
          await adjustOutletStock(tx as any, tenantId, transfer.destOutletId, it.productId, it.quantity);
        } else {
          await tx.product.update({ where: { id: it.productId }, data: { stock: { increment: it.quantity } } });
        }
        await tx.stockMovement.create({
          data: {
            tenantId,
            productId: it.productId,
            outletId: transfer.destOutletId || undefined,
            type: "transfer",
            quantity: it.quantity,
            referenceId: id,
            referenceType: "transfer",
            notes: `Transfer accepted from ${transfer.sourceOutletId || "unknown"}`,
          },
        });
      }

      await tx.stockTransfer.update({ where: { id }, data: { status: "accepted" } });
    });

    return this.prisma.stockTransfer.findUnique({ where: { id }, include: this.transferInclude() });
  }

  async cancelTransfer(tenantId: string, id: string) {
    this.currentTenant = tenantId;
    const transfer = await this.prisma.stockTransfer.findFirst({ where: { id, tenantId }, include: { items: true } });
    if (!transfer) throw new NotFoundException("Transfer not found");
    if (transfer.status !== "pending") throw new BadRequestException("Transfer is not pending");

    const items = transfer.items.length > 0
      ? transfer.items
      : transfer.productId && transfer.quantity
        ? [{ productId: transfer.productId, quantity: transfer.quantity }]
        : [];

    await this.prisma.$transaction(async (tx) => {
      for (const it of items) {
        if (transfer.sourceOutletId) {
          await adjustOutletStock(tx as any, tenantId, transfer.sourceOutletId, it.productId, it.quantity);
        } else {
          await tx.product.update({ where: { id: it.productId }, data: { stock: { increment: it.quantity } } });
        }
        await tx.stockMovement.create({
          data: {
            tenantId,
            productId: it.productId,
            outletId: transfer.sourceOutletId || undefined,
            type: "transfer",
            quantity: it.quantity,
            referenceId: id,
            referenceType: "transfer",
            notes: `Transfer cancelled, stock returned to ${transfer.sourceOutletId || "source"}`,
          },
        });
      }
      await tx.stockTransfer.update({ where: { id }, data: { status: "cancelled" } });
    });

    return this.prisma.stockTransfer.findUnique({ where: { id }, include: this.transferInclude() });
  }

  /** Sequential per-tenant transfer number: TR-00001. */
  private async nextTransferNumber(tenantId: string): Promise<string> {
    const count = await this.prisma.stockTransfer.count({ where: { tenantId } });
    const n = count + 1;
    const prefix = "TR";
    return `${prefix}-${String(n).padStart(5, "0")}`;
  }

  // ── Batches ────────────────────────────────────────────

  async getBatches(tenantId: string, productId?: string) {
    const where: any = { tenantId };
    if (productId) where.productId = productId;
    return this.prisma.stockBatch.findMany({
      where,
      include: { product: { select: { name: true, sku: true } } },
      orderBy: { receivedAt: "desc" },
    });
  }

  async createBatch(tenantId: string, data: CreateBatchDto) {
    const product = await this.prisma.product.findFirst({ where: { id: data.productId, tenantId } });
    if (!product) throw new NotFoundException("Product not found");

    return this.prisma.stockBatch.create({
      data: {
        tenantId,
        productId: data.productId,
        batchNumber: data.batchNumber,
        quantity: data.quantity ?? 0,
        costPrice: data.costPrice,
        expiryDate: data.expiryDate ? new Date(data.expiryDate) : undefined,
        notes: data.notes,
      },
      include: { product: { select: { name: true, sku: true } } },
    });
  }

  async deleteBatch(tenantId: string, id: string) {
    const batch = await this.prisma.stockBatch.findFirst({ where: { id, tenantId } });
    if (!batch) throw new NotFoundException("Batch not found");
    return this.prisma.stockBatch.delete({ where: { id } });
  }

  // ── Stock Counts ───────────────────────────────────────

  async getStockCounts(tenantId: string) {
    return this.prisma.stockCount.findMany({
      where: { tenantId },
      include: { items: { include: { product: { select: { name: true } } } } },
      orderBy: { createdAt: "desc" },
    });
  }

  async getStockCount(tenantId: string, id: string) {
    const count = await this.prisma.stockCount.findFirst({
      where: { id, tenantId },
      include: {
        outlet: { select: { name: true } },
        items: { include: { product: { select: { name: true, sku: true } } } },
      },
    });
    if (!count) throw new NotFoundException("Stock count not found");
    return count;
  }

  async createStockCount(tenantId: string, data: CreateStockCountDto) {
    const count = await this.prisma.stockCount.create({
      data: {
        tenantId,
        outletId: data.outletId,
        notes: data.notes,
        status: "in_progress",
        items: data.items ? {
          create: await Promise.all(data.items.map(async (item: StockCountItemDto) => {
            const expectedQty = data.outletId
              ? await getOutletStock(this.prisma, tenantId, data.outletId, item.productId)
              : (await this.prisma.product.findFirst({ where: { id: item.productId, tenantId } }))?.stock ?? 0;
            return {
              productId: item.productId,
              expectedQty,
              countedQty: item.countedQty,
              variance: item.countedQty - expectedQty,
              notes: item.notes,
            };
          })),
        } : undefined,
      },
      include: { items: true, outlet: { select: { name: true } } },
    });
    return count;
  }

  async completeStockCount(tenantId: string, id: string) {
    const count = await this.prisma.stockCount.findFirst({
      where: { id, tenantId },
      include: { items: true },
    });
    if (!count) throw new NotFoundException("Stock count not found");
    if (count.status !== "in_progress") throw new Error("Stock count is not in progress");

    // Apply variances to product stock (per-outlet override when the count is outlet-scoped)
    for (const item of count.items) {
      if (item.variance !== 0) {
        if (count.outletId) {
          await adjustOutletStock(this.prisma, tenantId, count.outletId, item.productId, item.variance);
        } else {
          await this.prisma.product.update({
            where: { id: item.productId },
            data: { stock: { increment: item.variance } },
          });
        }
        await this.prisma.stockMovement.create({
          data: {
            tenantId,
            productId: item.productId,
            outletId: count.outletId || undefined,
            type: "adjusted",
            quantity: item.variance,
            referenceId: id, referenceType: "stock_count",
            notes: item.notes || `Stock count adjustment (variance: ${item.variance})`,
          },
        });
      }
    }

    return this.prisma.stockCount.update({
      where: { id },
      data: { status: "completed", completedAt: new Date() },
      include: { items: { include: { product: { select: { name: true, sku: true } } } }, outlet: { select: { name: true } } },
    });
  }

  async cancelStockCount(tenantId: string, id: string) {
    const count = await this.prisma.stockCount.findFirst({ where: { id, tenantId } });
    if (!count) throw new NotFoundException("Stock count not found");
    return this.prisma.stockCount.update({ where: { id }, data: { status: "cancelled" } });
  }

  // ── Wastage ────────────────────────────────────────────

  async logWastage(tenantId: string, data: WastageDto, outletId?: string | null) {
    const product = await this.prisma.product.findFirst({ where: { id: data.productId, tenantId } });
    if (!product) throw new NotFoundException("Product not found");

    let before: number;
    let after: number;
    if (outletId) {
      const r = await adjustOutletStock(this.prisma, tenantId, outletId, data.productId, -data.quantity);
      before = r.before;
      after = r.after;
    } else {
      const current = await this.prisma.product.findUnique({ where: { id: data.productId }, select: { stock: true } });
      before = current?.stock ?? 0;
      const pm = await this.prisma.product.update({
        where: { id: data.productId },
        data: { stock: { decrement: data.quantity } },
      });
      after = pm.stock;
    }

    const movement = await this.prisma.stockMovement.create({
      data: {
        tenantId,
        productId: data.productId,
        outletId: outletId || undefined,
        type: "wastage",
        quantity: -data.quantity,
        beforeQty: before,
        afterQty: after,
        notes: data.reason || "Wastage",
      },
    });

return movement;
  }

  // ── Forecasting ─────────────────────────────────────────

  /**
   * Inventory forecasting: per-product sales velocity (net of refunds), days of
   * stock remaining, deterministic confidence, and a recommended reorder quantity
   * driven by targetStock (falling back to a 14-day cover of current velocity).
   * When a single outlet is active the forecast is scoped to that outlet's stock
   * and sales; otherwise it spans the whole tenant.
   */
  async getForecast(tenantId: string, outletId?: string | null) {
    const windowDays = 30;
    const startD = new Date(Date.now() - windowDays * 86400000);

    const [products, saleItems, outlets, overrides] = await Promise.all([
      this.prisma.product.findMany({
        where: { tenantId, trackStock: true },
        select: {
          id: true, name: true, sku: true, stock: true, reorderLevel: true,
          targetStock: true, minimumOrderQty: true, orderMultiple: true,
          sellingPrice: true, costPrice: true,
          category: { select: { name: true } },
        },
      }),
      this.prisma.saleItem.findMany({
        where: {
          sale: { tenantId, status: "completed", createdAt: { gte: startD } },
          productId: { not: null },
        },
        select: { productId: true, quantity: true, refundedQuantity: true, sale: { select: { outletId: true } } },
      }),
      this.prisma.outlet.findMany({ where: { tenantId }, select: { id: true, name: true, code: true } }),
      outletId ? getProductOverrides(this.prisma, tenantId, outletId) : Promise.resolve({}),
    ]);

    const days = windowDays;
    const saleScope: { all: boolean; outletId?: string } = { all: !outletId };
    if (outletId) saleScope.outletId = outletId;

    // Net units sold per product (scoped to the active outlet when set)
    const velocityByProduct = new Map<string, number>();
    for (const si of saleItems) {
      if (saleScope.outletId && si.sale.outletId !== saleScope.outletId) continue;
      const net = si.quantity - si.refundedQuantity;
      velocityByProduct.set(si.productId!, (velocityByProduct.get(si.productId!) || 0) + net);
    }

    // Per-outlet sales velocity (tenant-wide view) for cross-outlet opportunities
    const velocityByOutletProduct = new Map<string, Map<string, number>>();
    for (const si of saleItems) {
      const outletId2 = si.sale.outletId || "none";
      if (!velocityByOutletProduct.has(outletId2)) velocityByOutletProduct.set(outletId2, new Map());
      const net = si.quantity - si.refundedQuantity;
      const m = velocityByOutletProduct.get(outletId2)!;
      m.set(si.productId!, (m.get(si.productId!) || 0) + net);
    }

    // Per-outlet current stock for cross-outlet analysis
    const productOutlets = await this.prisma.productOutlet.findMany({
      where: { tenantId },
      select: { productId: true, outletId: true, stock: true },
    });
    const stockByOutletProduct = new Map<string, Map<string, number>>();
    for (const po of productOutlets) {
      if (!stockByOutletProduct.has(po.outletId)) stockByOutletProduct.set(po.outletId, new Map());
      stockByOutletProduct.get(po.outletId)!.set(po.productId, po.stock ?? 0);
    }

    const overridesMap: ProductOverrides = overrides;

    const rows: any[] = [];
    const overstock: any[] = [];
    for (const p of products) {
      const stock = outletId && overridesMap[p.id]?.stock != null
        ? overridesMap[p.id].stock!
        : p.stock;
      const net = velocityByProduct.get(p.id) || 0;
      const dailyRate = net / days;
      const daysRemaining = dailyRate > 0 ? stock / dailyRate : null;
      const txConfidence = Math.min(net, 200);
      const confidence = dailyRate > 0 ? this.forecastConfidence(txConfidence) : 0;

      const target = p.targetStock ?? Math.ceil(Math.max(dailyRate * 14, p.reorderLevel ?? 0));
      const suggested = Math.max(0, Math.ceil(target - stock));

      let level: "CRITICAL" | "HIGH" | "MEDIUM" | "OK" | "OVERSTOCK" = "OK";
      if (daysRemaining != null && daysRemaining <= 3) level = "CRITICAL";
      else if (daysRemaining != null && daysRemaining <= 7) level = "HIGH";
      else if (daysRemaining != null && daysRemaining <= 14) level = "MEDIUM";
      else if (daysRemaining != null && daysRemaining > 90) level = "OVERSTOCK";

      const row: { productId: string; name: string; sku: string | null; category: string | null; stock: number; velocity: number; daysRemaining: number | null; confidence: number; recommendedOrderQty: number; targetStock: number; reorderLevel: number | null; costPrice: number; sellingPrice: number; level: string } = {
        productId: p.id,
        name: p.name,
        sku: p.sku,
        category: p.category?.name || null,
        stock,
        velocity: round2(dailyRate),
        daysRemaining: daysRemaining != null ? round2(daysRemaining) : null,
        confidence,
        recommendedOrderQty: level === "OVERSTOCK" ? 0 : suggested,
        targetStock: target,
        reorderLevel: p.reorderLevel ?? null,
        costPrice: p.costPrice ?? 0,
        sellingPrice: p.sellingPrice ?? 0,
        level,
      };
      rows.push(row);
      if (level === "OVERSTOCK") overstock.push(row);
    }

    // Sort: stockouts first, then by days remaining
    const rank: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, OK: 3, OVERSTOCK: 4 };
    rows.sort((a, b) => (rank[a.level] - rank[b.level]) || ((a.daysRemaining ?? Infinity) - (b.daysRemaining ?? Infinity)));
    overstock.sort((a, b) => (b.stock - b.targetStock) - (a.stock - a.targetStock));

    // Cross-outlet transfer opportunities (tenant-wide): surplus outlet feeding a deficit outlet
    const opportunities: any[] = [];
    if (!outletId && outlets.length > 1) {
      const outletName = new Map(outlets.map((o) => [o.id, o.name]));
      for (const p of products) {
        const perOutlet = outlets.map((o) => {
          const stock = stockByOutletProduct.get(o.id)?.get(p.id) ?? p.stock;
          const vOut = velocityByOutletProduct.get(o.id)?.get(p.id) || 0;
          const rate = vOut / days;
          return { outlet: o, stock, rate, days: rate > 0 ? stock / rate : Infinity };
        });
        const deficit = perOutlet.filter((x) => x.days <= 14 && x.stock > 0);
        const surplus = perOutlet.filter((x) => x.days > 30 && x.stock > 0);
        if (deficit.length === 0 || surplus.length === 0) continue;
        for (const d of deficit) {
          for (const s of surplus) {
            if (d.outlet.id === s.outlet.id) continue;
            const suggestedQty = Math.min(Math.ceil(d.stock), Math.floor((s.stock - Math.ceil(s.rate * 14)) * 0.8));
            if (suggestedQty <= 0) continue;
            opportunities.push({
              productId: p.id,
              name: p.name,
              fromOutletId: s.outlet.id,
              fromOutletName: outletName.get(s.outlet.id) || s.outlet.name,
              toOutletId: d.outlet.id,
              toOutletName: outletName.get(d.outlet.id) || d.outlet.name,
              qty: suggestedQty,
              fromDays: round2(s.days),
              toDays: round2(d.days),
            });
          }
        }
      }
      opportunities.sort((a, b) => (b.toDays ? 0 : 0) - 0); // stable; keep as-is
    }

    const atRisk = rows.filter((r) => r.level !== "OK" && r.level !== "OVERSTOCK");

    return {
      generatedAt: new Date().toISOString(),
      windowDays: days,
      outlet: outletId ? outlets.find((o) => o.id === outletId)?.name || outletId : null,
      outlets: outlets.length,
      summary: {
        products: rows.length,
        atRisk: atRisk.length,
        overstock: overstock.length,
        opportunities: opportunities.length,
        stockValue: round2(rows.reduce((s, r) => s + (r.costPrice || 0) * r.stock, 0)),
      },
      rows,
      overstock,
      opportunities,
    };
  }

  private forecastConfidence(sample: number): number {
    if (sample <= 0) return 0;
    if (sample < 10) return Math.min(40, 30 + sample);
    if (sample < 50) return Math.min(70, 50 + Math.round((sample - 10) / 2));
    if (sample < 200) return Math.min(85, 70 + Math.round((sample - 50) / 10));
    return 95;
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
