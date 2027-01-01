import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { adjustOutletStock, getOutletStock, getSettingsForContext } from "../../common/outlet.util";
import { EventsGateway } from "../../common/events.gateway";
import { LoyaltyService } from "../loyalty/loyalty.service";
import { AccountingService } from "../accounting/accounting.service";
import { RecipesService } from "../recipes/recipes.service";
import { RegisterService } from "../register/register.service";
import { ExcelExportService } from "../../common/excel-export.service";
import { CreateSaleDto, SaleItemDto } from "./dto/create-sale.dto";
import { RefundSaleDto } from "./dto/refund-sale.dto";

@Injectable()
export class SalesService {
  constructor(
    private prisma: PrismaService,
    private events: EventsGateway,
    private loyalty: LoyaltyService,
    private accounting: AccountingService,
    private recipes: RecipesService,
    private register: RegisterService,
    private excel: ExcelExportService,
  ) {}

  async findAll(tenantId: string, outletId?: string, status?: string, startDate?: string, endDate?: string) {
    const where: any = { tenantId };
    if (outletId) where.outletId = outletId;
    if (status) where.status = status;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    return this.prisma.sale.findMany({
      where,
      include: {
        items: { take: 100 },
        customer: { select: { id: true, name: true, phone: true } },
        user: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: status === "held" ? 50 : 500,
    });
  }

  async findAllPaginated(tenantId: string, outletId?: string, status?: string, startDate?: string, endDate?: string, skip?: number, take?: number) {
    const where: any = { tenantId };
    if (status) where.status = status;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }
    const [data, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        include: { items: { take: 100 }, customer: { select: { id: true, name: true, phone: true } }, user: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" },
        skip: skip ?? 0,
        take: take ?? 20,
      }),
      this.prisma.sale.count({ where }),
    ]);
    return { data, total };
  }

  async findOne(id: string, tenantId: string) {
    const sale = await this.prisma.sale.findFirst({
      where: { id, tenantId },
      include: { items: true, customer: true },
    });
    if (!sale) throw new NotFoundException("Sale not found");
    return sale;
  }

  private generateReceiptSlug(): string {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    return Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  }

  /**
   * Convert sold quantity (e.g. 1 case, or 0.25 kg) to base stock units.
   * Keeps up to 3 decimal places so weighted products deduct fractional stock.
   */
  private stockQty(quantity: number, unitScale?: number | null): number {
    const scale = unitScale && unitScale > 0 ? unitScale : 1;
    return Math.round(quantity * scale * 1000) / 1000;
  }

  async create(tenantId: string, userId: string, data: CreateSaleDto, requestOutletId?: string | null) {
    const { items, amountTendered, changeDue, ...saleData } = data;
    if (!saleData.outletId && requestOutletId) saleData.outletId = requestOutletId;

    // Idempotency: offline sync retries must not create duplicates
    if (saleData.clientSaleId) {
      const existing = await this.prisma.sale.findFirst({
        where: { tenantId, clientSaleId: saleData.clientSaleId },
      });
      if (existing) return existing;
    }

    const receiptSlug = this.generateReceiptSlug();

    const isHeld = saleData.status === "held";
    const isBankTransfer = saleData.paymentMethod === "bank_transfer";

    // Bank transfer sales start as pending_verification
    if (!isHeld && isBankTransfer) {
      saleData.status = "pending_verification";
    }
    const verificationStatus = !isHeld && isBankTransfer ? "pending" : undefined;

    const cur = (await getSettingsForContext(this.prisma, tenantId, saleData.outletId))?.currency || "MVR";

    if (!isHeld && saleData.paymentMethod === "cash") {
      const status = await this.register.getStatus(tenantId, saleData.outletId);
      if (!status.isOpen) {
        throw new BadRequestException("Register must be open for cash payments");
      }
    }

    const stockUpdates: { productId: string; stock: number }[] = [];
    const sale = await this.prisma.$transaction(async (tx) => {
      const s = await tx.sale.create({
        data: {
          ...saleData,
          createdAt: saleData.createdAt ? new Date(saleData.createdAt) : undefined,
          amountTendered,
          changeDue,
          verificationStatus,
          receiptSlug,
          tenantId,
          userId,
          items: {
            create: items.map((item: SaleItemDto) => ({
              productId: item.productId,
              productName: item.productName,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              totalPrice: item.totalPrice,
              modifiers: item.modifiers,
              note: item.note,
              unitName: item.unitName,
              unitScale: item.unitScale,
            })),
          },
        },
        include: { items: true, customer: true },
      });

      if (!isHeld) {
        for (const item of items) {
          if (item.productId) {
            const qtyBase = this.stockQty(item.quantity, item.unitScale);
            const current = await tx.product.findUnique({ where: { id: item.productId }, select: { stock: true, name: true, reorderLevel: true, targetStock: true, minimumOrderQty: true, orderMultiple: true, preferredSupplierId: true, lowStockThreshold: true } });
            const productKey = { productId: item.productId, outletId: s.outletId } as any;
            let before: number;
            let after: number;
            if (s.outletId) {
              // Per-outlet stock: materialize an override from base stock on first touch
              let override = await tx.productOutlet.findUnique({ where: { productId_outletId: productKey } });
              before = override?.stock ?? current?.stock ?? 0;
              if (!override) {
                await tx.productOutlet.create({ data: { productId: item.productId, outletId: s.outletId, tenantId, stock: before } });
                override = await tx.productOutlet.findUnique({ where: { productId_outletId: productKey } });
              }
              const updatedOverride = await tx.productOutlet.update({
                where: { productId_outletId: productKey },
                data: { stock: { decrement: qtyBase } },
              });
              after = updatedOverride.stock ?? 0;
            } else {
              before = current?.stock ?? 0;
              const updated = await tx.product.update({
                where: { id: item.productId },
                data: { stock: { decrement: qtyBase } },
              });
              after = updated.stock;
            }
            stockUpdates.push({ productId: item.productId, stock: after });
            await tx.stockMovement.create({
              data: {
                tenantId, productId: item.productId, outletId: s.outletId,
                type: "sale", quantity: -qtyBase, beforeQty: before, afterQty: after,
                referenceType: "sale", referenceId: s.id, performedBy: userId,
                notes: `Sale #${s.id.slice(0, 8).toUpperCase()}`,
              },
            }).catch(() => {});
            // Threshold-crossing: auto-generate PR if stock drops to/below reorderLevel
            if (current?.reorderLevel != null && before > current.reorderLevel && after <= current.reorderLevel) {
              const prSettings = await getSettingsForContext(this.prisma, tenantId, s.outletId);
              if (prSettings?.autoCreatePR) {
                const existing = await tx.purchaseRequestItem.findFirst({
                  where: { productId: item.productId, purchaseRequest: { tenantId, status: { in: ["draft", "sent_to_supplier"] } } },
                });
                if (!existing) {
                  const prCount = await tx.purchaseRequest.count({ where: { tenantId } });
                  const prPrefix = "PR";
                  const prNumber = `${prPrefix}-${String(prCount + 1).padStart(5, "0")}`;
                  const preferredSupplier = current?.preferredSupplierId;
                  const target = current?.targetStock ?? current?.reorderLevel ?? 10;
                  let suggestedQty = Math.max(0, target - after);
                  if (current?.minimumOrderQty && suggestedQty < current.minimumOrderQty) suggestedQty = current.minimumOrderQty;
                  if (current?.orderMultiple && current.orderMultiple > 1) suggestedQty = Math.ceil(suggestedQty / current.orderMultiple) * current.orderMultiple;

                  await tx.purchaseRequest.create({
                    data: {
                      tenantId, prNumber, status: "draft",
                      supplierId: preferredSupplier || undefined,
                      packageLabel: prSettings.defaultPackageLabel || undefined,
                      packageInstructions: prSettings.defaultPackageInstructions || undefined,
                      items: {
                        create: [{
                          productId: item.productId, productName: current?.name || item.productName,
                          currentStock: after, reorderLevel: current?.reorderLevel,
                          targetStock: current?.targetStock, suggestedQty, orderedQty: suggestedQty,
                        }],
                      },
                    },
                  }).catch(() => {});
                }
              }
            }

            if (current?.lowStockThreshold && after <= current.lowStockThreshold) {
              await tx.notification.create({
                data: {
                  tenantId,
                  type: "low_stock",
                  title: after <= 0 ? `Out of stock: ${current?.name || item.productName}` : `Low stock: ${current?.name || item.productName}`,
                  message: after <= 0 ? "Stock is depleted" : `${after} units remaining (threshold: ${current.lowStockThreshold})`,
                  link: "/stock-alerts",
                },
              }).catch(() => {});
            }
          }
        }

        await this.recipes.deductIngredientsForSale(tenantId, items, tx).catch(() => {});
      }

      if (!isHeld && s.paymentMethod === "bank_transfer") {
        await tx.notification.create({
          data: {
            tenantId,
            type: "payment_pending",
            title: `Bank transfer pending: ${cur} ${s.total.toFixed(2)}`,
            message: `Sale #${s.id.slice(0, 8).toUpperCase()} — customer ${s.customer?.name || "Walk-in"}`,
            link: "/payments",
          },
        }).catch(() => {});
      }

      if (!isHeld && s.status === "completed") {
        await tx.notification.create({
          data: {
            tenantId,
            type: "sale_completed",
            title: `Sale ${cur} ${s.total.toFixed(2)} completed`,
            message: `Sale #${s.id.slice(0, 8).toUpperCase()} — ${s.items?.length || 0} items`,
            link: "/payments",
          },
        }).catch(() => {});
      }

      return s;
    });

    if (!isHeld) {
      this.events.emitSaleUpdate(tenantId, sale);

      // ── Table lifecycle (additive, no money math changes) ──
      if (sale.tableId) {
        const saleRef = sale.id.slice(0, 8).toUpperCase();
        await this.prisma.tableActivity.create({
          data: {
            tenantId,
            tableId: sale.tableId,
            type: "order",
            message: `Order placed — Sale #${saleRef} (${sale.items?.length || 0} items)`,
            waiterName: userId,
          },
        }).catch(() => {});
        if (sale.status === "completed") {
          const updatedTable = await this.prisma.restaurantTable.update({
            where: { id: sale.tableId },
            data: { status: "available", occupiedAt: null },
          }).catch(() => null);
          if (updatedTable) {
            await this.prisma.tableActivity.create({
              data: {
                tenantId,
                tableId: sale.tableId,
                type: "paid",
                message: `Payment received — Sale #${saleRef} (${cur} ${sale.total.toFixed(2)})`,
                waiterName: userId,
              },
            }).catch(() => {});
            this.events.emitTableUpdate(tenantId, updatedTable);
          }
        }
      }

      if (sale.paymentMethod === "cash") {
        await this.register.recordCashSale(tenantId, sale.id, sale.total, sale.outletId).catch(() => {});
      }

      // Emit the real post-sale stock values collected inside the transaction.
      for (const u of stockUpdates) {
        this.events.emitStockUpdate(tenantId, u.productId, u.stock);
      }

      if (sale.customerId && sale.status === "completed") {
        await this.loyalty.earnPoints(tenantId, sale.customerId, sale.total, sale.id);
      }

      if (sale.status === "completed") {
        await this.accounting.autoPostSale(tenantId, sale);
      }

      if (sale.paymentMethod === "credit" && sale.customerId) {
        const customer = await this.prisma.customer.findUnique({
          where: { id: sale.customerId },
          select: { outstandingBalance: true, creditLimit: true },
        });
        if (customer) {
          const newBalance = customer.outstandingBalance + sale.total;
          if (newBalance > customer.creditLimit) {
            console.warn(
              `Credit limit exceeded for customer ${sale.customerId}: ` +
              `${customer.outstandingBalance} + ${sale.total} = ${newBalance} > ${customer.creditLimit}`
            );
          }
          await this.prisma.customer.update({
            where: { id: sale.customerId },
            data: { outstandingBalance: { increment: sale.total } },
          });
        }
      }

      // ── Auto-create kitchen orders (respect outlet/tenant setting) ──
      const kitchenSettings = await getSettingsForContext(this.prisma, tenantId, sale.outletId);
      if (items.length > 0 && kitchenSettings?.autoRouteToStation !== false) {
        let tableName: string | undefined;
        if (sale.tableId) {
          const table = await this.prisma.restaurantTable.findUnique({ where: { id: sale.tableId }, select: { name: true } });
          tableName = table?.name;
        }
        const productIds = items.filter((i: SaleItemDto) => i.productId).map((i: SaleItemDto) => i.productId!);
        const productsWithStation = productIds.length > 0
          ? await this.prisma.product.findMany({
              where: { tenantId, id: { in: productIds } },
              select: { id: true, stationId: true, name: true },
            })
          : [];
        const productStationMap = new Map(productsWithStation.map(p => [p.id, p.stationId]));
        const stationBuckets = new Map<string, { name: string; qty: number; modifiers: string; course?: string | null }[]>();
        const unassigned: { name: string; qty: number; modifiers: string; course?: string | null }[] = [];

        for (const item of items) {
          const sid = item.productId ? productStationMap.get(item.productId) : undefined;
          const entry = { name: item.productName, qty: item.quantity, modifiers: item.modifiers || "", course: item.course || null };
          if (sid) {
            if (!stationBuckets.has(sid)) stationBuckets.set(sid, []);
            stationBuckets.get(sid)!.push(entry);
          } else {
            unassigned.push(entry);
          }
        }

        const emitKitchenOrder = async (koData: any) => {
          const ko = await this.prisma.kitchenOrder.create({ data: koData, include: { station: true } }).catch(() => null);
          if (ko) {
            this.events.emitToTenant(tenantId, "kitchen:new", ko);
          }
        };

        for (const [stationId, stationItems] of stationBuckets) {
          await emitKitchenOrder({
            tenantId,
            outletId: sale.outletId,
            saleId: sale.id,
            stationId,
            tableName,
            items: JSON.stringify(stationItems),
          });
        }
        if (unassigned.length > 0) {
          await emitKitchenOrder({
            tenantId,
            outletId: sale.outletId,
            saleId: sale.id,
            tableName,
            items: JSON.stringify(unassigned),
          });
        }
      }
    }

    return sale;
  }

  async completeHeldSale(id: string, tenantId: string, data: any) {
    const { items, amountTendered, changeDue, ...saleData } = data;

    const existing = await this.prisma.sale.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException("Sale not found");
    if (existing.status !== "held") throw new NotFoundException("Sale is not in held status");

    const heldSettings = await getSettingsForContext(this.prisma, tenantId, saleData.outletId ?? existing.outletId);
    const heldCur = heldSettings?.currency || "MVR";

    const paymentMethod = saleData.paymentMethod || existing.paymentMethod;
    const completeVerificationStatus = paymentMethod === "bank_transfer" ? "pending" : undefined;
    if (paymentMethod === "bank_transfer") {
      saleData.status = "pending_verification";
    }
    if (paymentMethod === "cash") {
      const status = await this.register.getStatus(tenantId, saleData.outletId ?? existing.outletId);
      if (!status.isOpen) {
        throw new BadRequestException("Register must be open for cash payments");
      }
    }

    const stockUpdates: { productId: string; stock: number }[] = [];
    const sale = await this.prisma.$transaction(async (tx) => {
      await tx.saleItem.deleteMany({ where: { saleId: id } });

      const s = await tx.sale.update({
        where: { id },
        data: {
          ...saleData,
          amountTendered,
          changeDue,
          verificationStatus: completeVerificationStatus,
          status: saleData.status || "completed",
          items: {
            create: items.map((item: SaleItemDto) => ({
              productId: item.productId,
              productName: item.productName,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              totalPrice: item.totalPrice,
              modifiers: item.modifiers,
              note: item.note,
              course: item.course,
              seatNumber: item.seatNumber,
              unitName: item.unitName,
              unitScale: item.unitScale,
            })),
          },
        },
        include: { items: true, customer: true },
      });

      for (const item of items) {
        if (item.productId) {
          const qtyBase = this.stockQty(item.quantity, item.unitScale);
          const product = await tx.product.findUnique({ where: { id: item.productId }, select: { lowStockThreshold: true, name: true } });
          let after: number;
          if (s.outletId) {
            const r = await adjustOutletStock(tx, tenantId, s.outletId, item.productId, -qtyBase);
            after = r.after;
          } else {
            const updated = await tx.product.update({
              where: { id: item.productId },
              data: { stock: { decrement: qtyBase } },
            });
            after = updated.stock;
          }
          if (product?.lowStockThreshold && after <= product.lowStockThreshold && after > 0) {
            await tx.notification.create({
              data: {
                tenantId,
                type: "low_stock",
                title: `Low stock: ${item.productName || product?.name}`,
                message: `${after} units remaining (threshold: ${product.lowStockThreshold})`,
                link: "/inventory",
              },
            }).catch(() => {});
          }
          stockUpdates.push({ productId: item.productId, stock: after });
        }
      }

      await this.recipes.deductIngredientsForSale(tenantId, items, tx).catch(() => {});

      if (s.paymentMethod === "bank_transfer") {
        await tx.notification.create({
          data: {
            tenantId,
            type: "payment_pending",
            title: `Bank transfer pending: ${heldCur} ${s.total.toFixed(2)}`,
            message: `Sale #${s.id.slice(0, 8).toUpperCase()} — customer ${s.customer?.name || "Walk-in"}`,
            link: "/payments",
          },
        }).catch(() => {});
      }

      await tx.notification.create({
          data: {
            tenantId,
            type: "sale_completed",
            title: `Sale ${heldCur} ${s.total.toFixed(2)} completed`,
            message: `Sale #${s.id.slice(0, 8).toUpperCase()} — ${items?.length || 0} items`,
            link: "/payments",
          },
        }).catch(() => {});

      return s;
    });

    this.events.emitSaleUpdate(tenantId, sale);

    if (sale.paymentMethod === "cash") {
      await this.register.recordCashSale(tenantId, sale.id, sale.total, sale.outletId).catch(() => {});
    }

    // Emit the real post-sale stock values collected inside the transaction.
    for (const u of stockUpdates) {
      this.events.emitStockUpdate(tenantId, u.productId, u.stock);
    }

    if (sale.customerId) {
      await this.loyalty.earnPoints(tenantId, sale.customerId, sale.total, sale.id);
    }

    await this.accounting.autoPostSale(tenantId, sale);

    if (sale.paymentMethod === "credit" && sale.customerId) {
      const customer = await this.prisma.customer.findUnique({
        where: { id: sale.customerId },
        select: { outstandingBalance: true, creditLimit: true },
      });
      if (customer) {
        const newBalance = customer.outstandingBalance + sale.total;
        if (newBalance > customer.creditLimit) {
          console.warn(`Credit limit exceeded for customer ${sale.customerId}: ${customer.outstandingBalance} + ${sale.total} = ${newBalance} > ${customer.creditLimit}`);
        }
        await this.prisma.customer.update({
          where: { id: sale.customerId },
          data: { outstandingBalance: { increment: sale.total } },
        });
      }
    }

    return sale;
  }

  /** Update a held sale in place (used when switching between held-sale tabs). */
  async updateHeldSale(id: string, tenantId: string, data: any) {
    const { items, amountTendered, changeDue, ...saleData } = data || {};
    const existing = await this.prisma.sale.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException("Sale not found");
    if (existing.status !== "held") throw new NotFoundException("Sale is not in held status");

    return this.prisma.$transaction(async (tx) => {
      await tx.saleItem.deleteMany({ where: { saleId: id } });
      return tx.sale.update({
        where: { id },
        data: {
          ...saleData,
          status: "held",
          items: {
            create: (items || []).map((item: SaleItemDto) => ({
              productId: item.productId,
              productName: item.productName,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              totalPrice: item.totalPrice,
              modifiers: item.modifiers,
              note: item.note,
              course: item.course,
              seatNumber: item.seatNumber,
              unitName: item.unitName,
              unitScale: item.unitScale,
            })),
          },
        },
        include: { items: true, customer: { select: { id: true, name: true, phone: true } } },
      });
    });
  }

  async deleteHeldSale(id: string, tenantId: string) {
    const sale = await this.prisma.sale.findFirst({ where: { id, tenantId } });
    if (!sale) throw new NotFoundException("Sale not found");
    if (sale.status !== "held") throw new NotFoundException("Only held sales can be discarded");
    return this.prisma.sale.delete({ where: { id } });
  }

  async getDashboardStats(tenantId: string, outletId?: string) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const yesterday = new Date(today.getTime() - 86400000);
    const yesterdayEnd = new Date(yesterday.getTime() + 86400000);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 1);

    const [totalSales, ordersCount, todayOrdersCount, outOfStockCount, trackableProducts, settings, todaySales, yesterdaySales, monthSales, lastMonthSales, ytdSales] = await Promise.all([
      this.prisma.sale.aggregate({
        where: { tenantId, status: "completed", ...(outletId ? { outletId } : {}) },
        _sum: { total: true },
      }),
      this.prisma.sale.count({
        where: { tenantId, createdAt: { gte: today } },
      }),
      this.prisma.sale.count({
        where: { tenantId, status: "completed", createdAt: { gte: today } },
      }),
      this.prisma.product.count({
        where: { tenantId, trackStock: true, stock: { lte: 0 } },
      }),
      this.prisma.product.findMany({
        where: { tenantId, trackStock: true, stock: { gt: 0 } },
        select: { id: true, stock: true, lowStockThreshold: true },
      }),
      getSettingsForContext(this.prisma, tenantId, outletId),
      this.prisma.sale.aggregate({
        where: { tenantId, status: "completed", createdAt: { gte: today } },
        _sum: { total: true },
      }),
      this.prisma.sale.aggregate({
        where: { tenantId, status: "completed", createdAt: { gte: yesterday, lt: today } },
        _sum: { total: true },
      }),
      this.prisma.sale.aggregate({
        where: { tenantId, status: "completed", createdAt: { gte: monthStart } },
        _sum: { total: true },
      }),
      this.prisma.sale.aggregate({
        where: { tenantId, status: "completed", createdAt: { gte: lastMonthStart, lt: lastMonthEnd } },
        _sum: { total: true },
      }),
      this.prisma.sale.aggregate({
        where: { tenantId, status: "completed", createdAt: { gte: new Date(now.getFullYear(), 0, 1) } },
        _sum: { total: true },
      }),
    ]);

    const lowStockCount = trackableProducts.filter((p) => p.lowStockThreshold != null && p.stock <= p.lowStockThreshold).length;
    const expiryThreshold = new Date(now.getTime() + (settings?.expiryAlertDays ?? 30) * 24 * 60 * 60 * 1000);
    const expiringCount = await this.prisma.stockBatch.count({
      where: { tenantId, quantity: { gt: 0 }, expiryDate: { not: null, lte: expiryThreshold } },
    });

    // MVR 1M GST registration threshold notification
    const yearStart = new Date(now.getFullYear(), 0, 1);
    const yearRevenue = await this.prisma.sale.aggregate({
      where: { tenantId, status: "completed", createdAt: { gte: yearStart } },
      _sum: { total: true },
    });
    const totalYearRevenue = yearRevenue._sum.total || 0;
    if (totalYearRevenue >= 1000000 && !settings?.gstRegNo) {
      const existingAlert = await this.prisma.notification.findFirst({
        where: { tenantId, type: "gst_threshold", createdAt: { gte: new Date(now.getTime() - 7 * 86400000) } },
      });
      if (!existingAlert) {
        await this.prisma.notification.create({
          data: {
            tenantId, type: "gst_threshold",
            title: "GST Registration May Be Required",
            message: `Revenue has reached MVR ${totalYearRevenue.toLocaleString()} this year — MIRA requires GST registration above MVR 1,000,000. Add your GST TIN in Settings.`,
            link: "/settings",
          },
        }).catch(() => {});
      }
    }

    let salesTargets = { daily: 0, monthly: 0 };
    if (settings?.salesTargets) { try { salesTargets = JSON.parse(settings.salesTargets); } catch {} }

    const todayRev = todaySales._sum.total || 0;
    const yesterdayRev = yesterdaySales._sum.total || 0;
    const monthRev = monthSales._sum.total || 0;
    const lastMonthRev = lastMonthSales._sum.total || 0;

    return {
      totalSales: totalSales._sum.total || 0,
      ordersToday: ordersCount,
      completedOrdersToday: todayOrdersCount,
      outOfStockCount: outOfStockCount,
      lowStockCount: lowStockCount,
      expiringCount: expiringCount,
      todaySales: todayRev,
      yesterdaySales: yesterdayRev,
      todayVsYesterday: yesterdayRev > 0 ? ((todayRev - yesterdayRev) / yesterdayRev) * 100 : 0,
      monthSales: monthRev,
      lastMonthSales: lastMonthRev,
      monthVsLastMonth: lastMonthRev > 0 ? ((monthRev - lastMonthRev) / lastMonthRev) * 100 : 0,
      ytdSales: ytdSales._sum.total || 0,
      salesTargets,
    };
  }

  async updateVerification(tenantId: string, id: string, data: any) {
    const sale = await this.prisma.sale.findFirst({ where: { id, tenantId } });
    if (!sale) throw new NotFoundException("Sale not found");
    return this.prisma.sale.update({ where: { id }, data });
  }

  async refund(tenantId: string, saleId: string, data: RefundSaleDto) {
    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, tenantId },
      include: { items: true, customer: true },
    });
    if (!sale) throw new NotFoundException("Sale not found");
    if (sale.status === "refunded" || sale.status === "voided") {
      throw new NotFoundException("Sale already refunded or voided");
    }

    const reason = data.reason;
    const refundItems = data.items;

    // Determine which items to refund
    const itemsToRefund = refundItems && refundItems.length > 0
      ? sale.items
          .map((item) => {
            const ri = refundItems.find((r) => r.saleItemId === item.id);
            if (!ri) return null;
            const qty = Math.min(ri.quantity, item.quantity - item.refundedQuantity);
            return qty > 0 ? { ...item, refundQty: qty } : null;
          })
          .filter(Boolean) as any[]
      : sale.items.map((item) => ({ ...item, refundQty: item.quantity }));

    if (itemsToRefund.length === 0) {
      throw new BadRequestException("No refundable items specified");
    }

    const refundTotal = itemsToRefund.reduce((s, item: any) => s + (item.unitPrice * item.refundQty), 0);
    const allRefunded = sale.items.every((item) => {
      const ri = itemsToRefund.find((r: any) => r.id === item.id);
      const refundedQty = ri ? (ri as any).refundQty : 0;
      return item.quantity - item.refundedQuantity - refundedQty <= 0.0001;
    });
    const newStatus = allRefunded ? "refunded" : "partially_refunded";

    await this.prisma.$transaction(async (tx) => {
      // Update status and note
      await tx.sale.update({
        where: { id: saleId },
        data: {
          status: newStatus,
          note: reason ? `Refunded: ${reason}` : (newStatus === "refunded" ? "Refunded" : "Partially refunded"),
        },
      });

      // Update each refunded item's refundedQuantity
      for (const item of itemsToRefund) {
        await tx.saleItem.update({
          where: { id: item.id },
          data: { refundedQuantity: { increment: item.refundQty } },
        });

        // Reverse stock (in base units — sold units may be cases/packs)
        if (item.productId) {
          const qtyBase = this.stockQty(item.refundQty, item.unitScale);
          let before: number;
          let after: number;
          if (sale.outletId) {
            const current = await getOutletStock(tx, tenantId, sale.outletId, item.productId);
            before = current;
            const r = await adjustOutletStock(tx, tenantId, sale.outletId, item.productId, qtyBase);
            after = r.after;
          } else {
            const current = await tx.product.findUnique({ where: { id: item.productId }, select: { stock: true } });
            before = current?.stock ?? 0;
            const updated = await tx.product.update({
              where: { id: item.productId },
              data: { stock: { increment: qtyBase } },
            });
            after = updated.stock;
          }
          await tx.stockMovement.create({
            data: {
              tenantId, productId: item.productId,
              outletId: sale.outletId,
              type: "refund", quantity: qtyBase, beforeQty: before, afterQty: after,
              referenceType: "refund", referenceId: sale.id, performedBy: sale.userId,
              notes: `Refund #${sale.id.slice(0, 8).toUpperCase()}`,
            },
          }).catch(() => {});
        }
      }

      // Reverse ingredient deductions for refunded items
      await this.recipes.reverseIngredientsForSale(tenantId, itemsToRefund, tx).catch(() => {});

      // Notification
      await tx.notification.create({
        data: {
          tenantId,
          type: "sale_refunded",
          title: `Refund MVR ${refundTotal.toFixed(2)}${newStatus === "partially_refunded" ? " (partial)" : ""}`,
          message: `Sale #${sale.id.slice(0, 8).toUpperCase()} refunded${reason ? ` — ${reason}` : ""}`,
          link: "/payments",
        },
      }).catch(() => {});
    });

    // Reversal entries
    const refundedSale = { ...sale, total: refundTotal, items: itemsToRefund };
    await this.accounting.autoPostRefund(tenantId, refundedSale as any);

    // Reverse register cash
    if (sale.paymentMethod === "cash" && sale.sessionId) {
      await this.register
        .reverseCashSale(tenantId, sale.id, refundTotal, "Refund", sale.outletId)
        .catch(() => {});
    }

    // Reverse customer credit (proportional to refund)
    if (sale.paymentMethod === "credit" && sale.customerId) {
      await this.prisma.customer.update({
        where: { id: sale.customerId },
        data: { outstandingBalance: { decrement: refundTotal } },
      });
    }

    // Reverse loyalty points (proportional)
    if (sale.customerId) {
      const customer = await this.prisma.customer.findUnique({
        where: { id: sale.customerId },
        select: { loyaltyPoints: true },
      });
      if (customer && customer.loyaltyPoints > 0) {
        const pointsToReverse = Math.min(Math.floor(refundTotal), customer.loyaltyPoints);
        try {
          await this.prisma.loyaltyTransaction.create({
            data: {
              tenantId,
              customerId: sale.customerId,
              type: "earn",
              points: -pointsToReverse,
              balanceAfter: customer.loyaltyPoints - pointsToReverse,
              saleId: sale.id,
              description: `Reversed points from refund`,
            },
          });
          await this.prisma.customer.update({
            where: { id: sale.customerId },
            data: { loyaltyPoints: { decrement: pointsToReverse } },
          });
        } catch { /* skip */ }
      }
    }

    this.events.emitSaleUpdate(tenantId, { ...sale, status: newStatus });

    return { message: allRefunded ? "Sale refunded" : "Partial refund processed" };
  }

  async voidSale(tenantId: string, saleId: string, reason?: string) {
    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, tenantId },
      include: { items: true, customer: true },
    });
    if (!sale) throw new NotFoundException("Sale not found");
    if (sale.status === "refunded" || sale.status === "voided") {
      throw new NotFoundException("Sale already refunded or voided");
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.sale.update({
        where: { id: saleId },
        data: { status: "voided", note: reason ? `Voided: ${reason}` : "Voided" },
      });

      // Reverse stock (in base units — sold units may be cases/packs)
      for (const item of sale.items) {
        if (item.productId) {
          const qtyBase = this.stockQty(item.quantity, item.unitScale);
          let before: number;
          let after: number;
          if (sale.outletId) {
            before = await getOutletStock(tx, tenantId, sale.outletId, item.productId);
            const r = await adjustOutletStock(tx, tenantId, sale.outletId, item.productId, qtyBase);
            after = r.after;
          } else {
            const current = await tx.product.findUnique({ where: { id: item.productId }, select: { stock: true } });
            before = current?.stock ?? 0;
            const updated = await tx.product.update({
              where: { id: item.productId },
              data: { stock: { increment: qtyBase } },
            });
            after = updated.stock;
          }
          await tx.stockMovement.create({
            data: {
              tenantId, productId: item.productId,
              outletId: sale.outletId,
              type: "void", quantity: qtyBase, beforeQty: before, afterQty: after,
              referenceType: "void", referenceId: sale.id, performedBy: sale.userId,
              notes: `Voided #${sale.id.slice(0, 8).toUpperCase()}`,
            },
          }).catch(() => {});
        }
      }

      // Reverse ingredient deductions via recipe
      await this.recipes.reverseIngredientsForSale(tenantId, sale.items, tx).catch(() => {});

      await tx.notification.create({
        data: {
          tenantId,
          type: "sale_voided",
          title: `Sale MVR ${sale.total.toFixed(2)} voided`,
          message: `Sale #${sale.id.slice(0, 8).toUpperCase()} voided${reason ? ` — ${reason}` : ""}`,
          link: "/payments",
        },
      }).catch(() => {});
    });

    // Reverse register cash for cash voids
    if (sale.paymentMethod === "cash" && sale.sessionId) {
      await this.register
        .reverseCashSale(tenantId, sale.id, sale.total, "Voided", sale.outletId)
        .catch(() => {});
    }

    // Reverse credit balance
    if (sale.paymentMethod === "credit" && sale.customerId) {
      await this.prisma.customer.update({
        where: { id: sale.customerId },
        data: { outstandingBalance: { decrement: sale.total } },
      });
    }

    this.events.emitSaleUpdate(tenantId, { ...sale, status: "voided" });

    return { message: "Sale voided" };
  }

  async getSalesReport(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const where: any = { tenantId, status: "completed", ...(outletId ? { outletId } : {}) };
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    const sales = await this.prisma.sale.findMany({
      where,
      include: {
        items: {
          include: { product: { select: { isTaxable: true } } },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    const totalRevenue = sales.filter((s) => s.paymentMethod !== "credit").reduce((s, r) => s + r.total, 0);
    const totalCredit = sales.filter((s) => s.paymentMethod === "credit").reduce((s, r) => s + r.total, 0);
    const totalTax = sales.reduce((s, r) => s + r.tax, 0);
    const totalDiscount = sales.reduce((s, r) => s + r.discount, 0);
    const totalOrders = sales.length;

    const byMethod: Record<string, number> = {};
    for (const s of sales) {
      byMethod[s.paymentMethod] = (byMethod[s.paymentMethod] || 0) + s.total;
    }

    const dailyTotals: Record<string, { revenue: number; credit: number }> = {};
    const dailyTaxable: Record<string, { taxable: number; nonTaxable: number }> = {};

    for (const s of sales) {
      const day = new Date(s.createdAt).toISOString().slice(0, 10);
      if (!dailyTotals[day]) dailyTotals[day] = { revenue: 0, credit: 0 };
      if (!dailyTaxable[day]) dailyTaxable[day] = { taxable: 0, nonTaxable: 0 };

      if (s.paymentMethod === "credit") {
        dailyTotals[day].credit += s.total;
      } else {
        dailyTotals[day].revenue += s.total;
      }

      for (const item of s.items) {
        const isTaxable = item.product?.isTaxable !== false;
        if (isTaxable) {
          dailyTaxable[day].taxable += item.totalPrice;
        } else {
          dailyTaxable[day].nonTaxable += item.totalPrice;
        }
      }
    }

    const byMethodEntries = Object.entries(byMethod).map(([method, total]) => ({ method, total }));
    const dailyEntries = Object.entries(dailyTotals).map(([date, val]) => ({ date, revenue: val.revenue, credit: val.credit }));
    const taxableDailyEntries = Object.entries(dailyTaxable).map(([date, val]) => ({ date, taxable: val.taxable, nonTaxable: val.nonTaxable }));

    return {
      totalRevenue,
      totalCredit,
      totalTax,
      totalDiscount,
      totalOrders,
      byMethod: byMethodEntries,
      dailyTotals: dailyEntries,
      dailyTaxable: taxableDailyEntries,
    };
  }

  // ─── Floor & Seat ERP Report ────────────────────────────
  async getFloorSeatReport(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const where: any = { tenantId, status: "completed", ...(outletId ? { outletId } : {}) };
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    const sales = await this.prisma.sale.findMany({
      where,
      include: {
        items: true,
        table: { select: { id: true, name: true, sectionId: true } },
        customer: { select: { name: true } },
        user: { select: { name: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    const byTable: Record<string, { tableId: string; tableName: string; orders: number; revenue: number; covers: number }> = {};
    const bySection: Record<string, { sectionId: string | null; sectionName: string; orders: number; revenue: number }> = {};
    const byCourse: Record<string, { course: string; quantity: number; revenue: number }> = {};
    const bySeat: Record<string, { seat: string; quantity: number; revenue: number }> = {};
    const byTableAndCourse: Record<string, { tableId: string; tableName: string; course: string; quantity: number; revenue: number }> = {};

    const tableNames = new Map<string, string>();

    for (const s of sales) {
      if (s.tableId) {
        const t = s.table;
        const tName = t?.name || s.tableId;
        tableNames.set(s.tableId, tName);
        const bucket = byTable[s.tableId] || { tableId: s.tableId, tableName: tName, orders: 0, revenue: 0, covers: 0 };
        bucket.orders += 1;
        bucket.revenue += s.total;
        bucket.covers += s.items.reduce((sum, i) => sum + i.quantity, 0);
        byTable[s.tableId] = bucket;

        const sectionKey = t?.sectionId || "none";
        const sectionBucket = bySection[sectionKey] || { sectionId: t?.sectionId || null, sectionName: sectionKey === "none" ? "Unassigned" : sectionKey, orders: 0, revenue: 0 };
        sectionBucket.orders += 1;
        sectionBucket.revenue += s.total;
        bySection[sectionKey] = sectionBucket;
      }
    }

    for (const s of sales) {
      for (const item of s.items) {
        const course = item.course || "Uncoursed";
        const seat = item.seatNumber || "Open";

        const courseBucket = byCourse[course] || { course, quantity: 0, revenue: 0 };
        courseBucket.quantity += item.quantity;
        courseBucket.revenue += item.totalPrice;
        byCourse[course] = courseBucket;

        const seatBucket = bySeat[seat] || { seat, quantity: 0, revenue: 0 };
        seatBucket.quantity += item.quantity;
        seatBucket.revenue += item.totalPrice;
        bySeat[seat] = seatBucket;

        if (s.tableId) {
          const tName = tableNames.get(s.tableId) || s.tableId;
          const key = `${s.tableId}::${course}`;
          const tcb = byTableAndCourse[key] || { tableId: s.tableId, tableName: tName, course, quantity: 0, revenue: 0 };
          tcb.quantity += item.quantity;
          tcb.revenue += item.totalPrice;
          byTableAndCourse[key] = tcb;
        }
      }
    }

    const topTables = Object.values(byTable)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 20);
    const topSections = Object.values(bySection)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 20);
    const courseBreakdown = Object.values(byCourse)
      .sort((a, b) => b.revenue - a.revenue);
    const seatBreakdown = Object.values(bySeat)
      .sort((a, b) => b.revenue - a.revenue);
    const tableCourseMatrix = Object.values(byTableAndCourse)
      .sort((a, b) => a.tableName.localeCompare(b.tableName));

    return {
      period: { startDate: startDate || null, endDate: endDate || null },
      summary: {
        totalRevenue: sales.reduce((s, r) => s + r.total, 0),
        totalOrders: sales.length,
        totalCovers: sales.reduce((s, r) => s + r.items.reduce((x, i) => x + i.quantity, 0), 0),
      },
      topTables,
      topSections,
      courseBreakdown,
      seatBreakdown,
      tableCourseMatrix,
    };
  }

  async getTaxSummary(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const where: any = { tenantId, status: "completed", ...(outletId ? { outletId } : {}) };
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    const sales = await this.prisma.sale.findMany({
      where,
      include: {
        items: {
          include: { product: { select: { isTaxable: true } } },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    let totalTaxable = 0;
    let totalNonTaxable = 0;
    for (const s of sales) {
      for (const item of s.items) {
        const isTaxable = item.product?.isTaxable !== false;
        if (isTaxable) totalTaxable += item.totalPrice;
        else totalNonTaxable += item.totalPrice;
      }
    }

    const totalTax = sales.reduce((s, r) => s + r.tax, 0);

    return {
      totalTaxable,
      totalNonTaxable,
      totalTax,
      totalRevenue: sales.reduce((s, r) => s + r.total, 0),
      transactionCount: sales.length,
      effectiveRate: totalTaxable > 0 ? (totalTax / totalTaxable) * 100 : 0,
    };
  }

  async getTopProducts(tenantId: string, outletId?: string) {
    const sales = await this.prisma.saleItem.findMany({
      where: {
        sale: { tenantId, status: "completed" },
      },
      select: {
        productName: true,
        quantity: true,
        totalPrice: true,
      },
      orderBy: { totalPrice: "desc" },
      take: 10,
    });

    const grouped: Record<string, { qty: number; total: number }> = {};
    for (const item of sales) {
      if (!grouped[item.productName]) {
        grouped[item.productName] = { qty: 0, total: 0 };
      }
      grouped[item.productName].qty += item.quantity;
      grouped[item.productName].total += item.totalPrice;
    }

    return Object.entries(grouped)
      .map(([productName, data]) => ({
        productName,
        qty: data.qty,
        total: data.total,
      }))
      .sort((a, b) => b.total - a.total);
  }

  async getGSTReport(tenantId: string, outletId?: string, from?: string, to?: string) {
    const where: any = { tenantId, status: "completed", ...(outletId ? { outletId } : {}) };
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(from);
      if (to) where.createdAt.lte = new Date(to);
    }

    const [sales, expenses] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        include: { items: { include: { product: { select: { isTaxable: true } } } } },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.expense.findMany({ where: { tenantId, ...(from || to ? { date: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } } : {}) } }),
    ]);

    // Group by year-month
    const periods: Record<string, { taxableSales: number; nonTaxableSales: number; taxCollected: number; inputGst: number; transactionCount: number; taxableTransactions: number }> = {};
    let totalTaxableSales = 0;
    let totalNonTaxableSales = 0;
    let totalTaxCollected = 0;
    let totalInputGst = 0;
    let totalTransactions = 0;
    let totalTaxableTransactions = 0;

    for (const s of sales) {
      const period = s.createdAt.toISOString().slice(0, 7);
      if (!periods[period]) periods[period] = { taxableSales: 0, nonTaxableSales: 0, taxCollected: 0, inputGst: 0, transactionCount: 0, taxableTransactions: 0 };

      periods[period].taxCollected += s.tax;
      periods[period].transactionCount += 1;
      totalTaxCollected += s.tax;
      totalTransactions += 1;

      let hasTaxable = false;
      for (const item of s.items) {
        const isTaxable = item.product?.isTaxable !== false;
        if (isTaxable) { periods[period].taxableSales += item.totalPrice; totalTaxableSales += item.totalPrice; hasTaxable = true; }
        else { periods[period].nonTaxableSales += item.totalPrice; totalNonTaxableSales += item.totalPrice; }
      }
      if (hasTaxable) { periods[period].taxableTransactions += 1; totalTaxableTransactions += 1; }
    }

    // Add expense input GST to periods
    for (const e of expenses) {
      if (e.gstAmount > 0) {
        const period = e.date.toISOString().slice(0, 7);
        if (!periods[period]) periods[period] = { taxableSales: 0, nonTaxableSales: 0, taxCollected: 0, inputGst: 0, transactionCount: 0, taxableTransactions: 0 };
        periods[period].inputGst += e.gstAmount;
        totalInputGst += e.gstAmount;
      }
    }

    return {
      periods: Object.entries(periods).map(([period, data]) => ({ period, ...data })),
      summary: {
        totalTaxableSales,
        totalNonTaxableSales,
        totalTaxCollected,
        totalInputGst,
        netGstPayable: totalTaxCollected - totalInputGst,
        totalTransactions,
        totalTaxableTransactions,
        effectiveRate: totalTaxableSales > 0 ? (totalTaxCollected / totalTaxableSales) * 100 : 0,
      },
    };
  }

  async getSalesByUser(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const where: any = { tenantId, status: "completed", ...(outletId ? { outletId } : {}) };
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    const sales = await this.prisma.sale.findMany({
      where,
      include: { user: { select: { id: true, name: true } } },
    });

    const byUser: Record<string, { name: string; total: number; count: number; avgOrder: number }> = {};
    for (const s of sales) {
      const uid = s.userId;
      if (!byUser[uid]) byUser[uid] = { name: s.user?.name ?? "Unknown", total: 0, count: 0, avgOrder: 0 };
      byUser[uid].total += s.total;
      byUser[uid].count += 1;
    }
    for (const uid of Object.keys(byUser)) {
      byUser[uid].avgOrder = byUser[uid].count > 0 ? byUser[uid].total / byUser[uid].count : 0;
    }

    return Object.entries(byUser)
      .map(([userId, data]) => ({ userId, ...data }))
      .sort((a, b) => b.total - a.total);
  }

  async exportGSTReportXlsx(tenantId: string, outletId?: string, from?: string, to?: string) {
    const report = await this.getGSTReport(tenantId, from, to);
    const rows = report.periods.map((p) => ({
      Period: p.period,
      "Taxable Sales": p.taxableSales,
      "Non-Taxable Sales": p.nonTaxableSales,
      "Output GST": p.taxCollected,
      "Input GST": p.inputGst,
      "Net GST": p.taxCollected - p.inputGst,
      Transactions: p.transactionCount,
    }));
    const wb = await this.excel.createWorkbook(
      [
        { header: "Period", key: "Period", width: 12 },
        { header: "Taxable Sales", key: "Taxable Sales", width: 18 },
        { header: "Non-Taxable Sales", key: "Non-Taxable Sales", width: 20 },
        { header: "Output GST", key: "Output GST", width: 16 },
        { header: "Input GST", key: "Input GST", width: 16 },
        { header: "Net GST", key: "Net GST", width: 14 },
        { header: "Transactions", key: "Transactions", width: 14 },
      ],
      rows,
      "GST Report"
    );
    return this.excel.toBuffer(wb);
  }

  async exportSalesReportXlsx(tenantId: string, outletId?: string, startDate?: string, endDate?: string) {
    const report = await this.getSalesReport(tenantId, startDate, endDate);
    const rows = report.dailyTotals.map((d) => ({
      Date: d.date,
      Revenue: d.revenue,
      Credit: d.credit,
      Total: d.revenue + d.credit,
    }));
    const wb = await this.excel.createWorkbook(
      [
        { header: "Date", key: "Date", width: 14 },
        { header: "Revenue", key: "Revenue", width: 14 },
        { header: "Credit", key: "Credit", width: 14 },
        { header: "Total", key: "Total", width: 14 },
      ],
      rows,
      "Sales Report"
    );
    return this.excel.toBuffer(wb);
  }
}
