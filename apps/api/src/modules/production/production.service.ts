import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { AuditLogsService } from "../audit-logs/audit-logs.service";
import { adjustOutletStock } from "../../common/outlet.util";
import { ProduceDto } from "./dto/produce.dto";

@Injectable()
export class ProductionService {
  constructor(
    private prisma: PrismaService,
    private auditLogs: AuditLogsService
  ) {}

  /** Products that have a recipe, with ingredient requirements + stock + max producible. */
  async productsWithRecipes(tenantId: string) {
    const products = await this.prisma.product.findMany({
      where: { tenantId, isActive: true },
      include: {
        recipeItems: { include: { ingredient: true } },
      },
    });

    return products
      .filter((p) => p.recipeItems.length > 0)
      .map((p) => {
        let maxProducible = Infinity;
        const requirements = p.recipeItems.map((r) => {
          const perUnit = r.quantity;
          const maxFor = perUnit > 0 ? Math.floor(r.ingredient.stock / perUnit) : Infinity;
          maxProducible = Math.min(maxProducible, maxFor);
          return {
            ingredientId: r.ingredientId,
            name: r.ingredient.name,
            unit: r.ingredient.unit,
            stock: r.ingredient.stock,
            costPrice: r.ingredient.costPrice,
            perUnit,
          };
        });
        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          sellingPrice: p.sellingPrice,
          costPrice: p.costPrice,
          stock: p.stock,
          requirements,
          maxProducible: Number.isFinite(maxProducible) ? maxProducible : 0,
        };
      });
  }

  async findAll(tenantId: string, outletId?: string | null, skip = 0, take = 50) {
    const where: any = { tenantId };
    if (outletId) where.outletId = outletId;

    const [items, total] = await Promise.all([
      this.prisma.productionRun.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take,
        include: {
          product: { select: { id: true, name: true, sku: true } },
          items: true,
        },
      }),
      this.prisma.productionRun.count({ where }),
    ]);

    // Resolve createdBy user ids to names for display.
    const userIds = [...new Set(items.map((r) => r.createdBy).filter(Boolean))] as string[];
    const users = userIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u.name]));
    const itemsWithNames = items.map((r) => ({
      ...r,
      createdByName: r.createdBy ? userMap.get(r.createdBy) || null : null,
    }));

    return { items: itemsWithNames, total };
  }

  async findOne(id: string, tenantId: string) {
    const run = await this.prisma.productionRun.findFirst({
      where: { id, tenantId },
      include: {
        product: { select: { id: true, name: true, sku: true } },
        items: true,
      },
    });
    if (!run) throw new NotFoundException("Production run not found");
    return run;
  }

  async produce(tenantId: string, data: ProduceDto, outletId?: string | null, userId?: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: data.productId, tenantId },
    });
    if (!product) throw new NotFoundException("Product not found");

    const recipeItems = await this.prisma.recipeItem.findMany({
      where: { productId: product.id },
      include: { ingredient: true },
    });
    if (recipeItems.length === 0) {
      throw new BadRequestException("Product has no recipe");
    }

    const requirements = recipeItems.map((r) => {
      const required = r.quantity * data.quantity;
      return { ingredient: r.ingredient, required };
    });

    const shortages = requirements.filter((req) => req.ingredient.stock < req.required);
    if (shortages.length > 0) {
      const msg = shortages
        .map((s) => `${s.ingredient.name}: need ${s.required.toFixed(2)} ${s.ingredient.unit}, have ${s.ingredient.stock.toFixed(2)}`)
        .join(", ");
      throw new BadRequestException(`Insufficient ingredients: ${msg}`);
    }

    const run = await this.prisma.$transaction(async (tx) => {
      let before: number;
      let after: number;
      if (outletId) {
        const r = await adjustOutletStock(tx, tenantId, outletId, product.id, data.quantity);
        before = r.before;
        after = r.after;
      } else {
        before = product.stock ?? 0;
        const updated = await tx.product.update({
          where: { id: product.id },
          data: { stock: { increment: data.quantity } },
        });
        after = updated.stock;
      }

      const created = await tx.productionRun.create({
        data: {
          tenantId,
          outletId: outletId || undefined,
          productId: product.id,
          batchRef: data.batchRef || null,
          quantity: data.quantity,
          status: "completed",
          notes: data.notes || null,
          createdBy: userId,
        },
      });

      for (const req of requirements) {
        await tx.ingredient.update({
          where: { id: req.ingredient.id },
          data: { stock: { decrement: req.required } },
        });
        await tx.productionRunItem.create({
          data: {
            productionRunId: created.id,
            tenantId,
            ingredientId: req.ingredient.id,
            ingredientName: req.ingredient.name,
            unit: req.ingredient.unit,
            requiredQty: req.required,
            stockBefore: req.ingredient.stock,
            stockAfter: req.ingredient.stock - req.required,
            costPrice: req.ingredient.costPrice,
          },
        });

        if (req.ingredient.lowStockThreshold && req.ingredient.stock - req.required <= req.ingredient.lowStockThreshold && req.ingredient.stock - req.required > 0) {
          await tx.notification
            .create({
              data: {
                tenantId,
                type: "low_stock",
                title: `Low ingredient: ${req.ingredient.name}`,
                message: `${(req.ingredient.stock - req.required).toFixed(0)} units remaining (threshold: ${req.ingredient.lowStockThreshold})`,
                link: "/ingredients",
              },
            })
            .catch(() => {});
        }
      }

      await tx.stockMovement.create({
        data: {
          tenantId,
          productId: product.id,
          outletId: outletId || undefined,
          type: "produced",
          quantity: data.quantity,
          beforeQty: before,
          afterQty: after,
          referenceType: "production",
          referenceId: created.id,
          performedBy: userId,
          notes: data.notes || null,
        },
      });

      return created;
    });

    await this.auditLogs.log(tenantId, {
      userId,
      action: "production.run.completed",
      entity: "production",
      entityId: run.id,
      metadata: {
        productId: product.id,
        productName: product.name,
        quantity: data.quantity,
        outletId: outletId || null,
        batchRef: data.batchRef || null,
      },
    });

    return this.findOne(run.id, tenantId);
  }
}