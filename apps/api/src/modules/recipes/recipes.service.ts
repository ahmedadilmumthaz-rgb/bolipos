import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { Prisma } from "@prisma/client";

@Injectable()
export class RecipesService {
  constructor(private prisma: PrismaService) {}

  async findByProduct(productId: string, tenantId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, tenantId },
    });
    if (!product) throw new NotFoundException("Product not found");

    return this.prisma.recipeItem.findMany({
      where: { productId },
      include: {
        ingredient: {
          select: { id: true, name: true, sku: true, unit: true, costPrice: true },
        },
      },
    });
  }

  async addIngredient(productId: string, tenantId: string, ingredientId: string, quantity: number) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, tenantId },
    });
    if (!product) throw new NotFoundException("Product not found");

    const ingredient = await this.prisma.ingredient.findFirst({
      where: { id: ingredientId, tenantId },
    });
    if (!ingredient) throw new NotFoundException("Ingredient not found");

    if (!quantity || quantity <= 0) {
      throw new BadRequestException("Quantity must be positive");
    }

    return this.prisma.recipeItem.upsert({
      where: { productId_ingredientId: { productId, ingredientId } },
      create: { productId, ingredientId, quantity },
      update: { quantity },
      include: {
        ingredient: {
          select: { id: true, name: true, sku: true, unit: true, costPrice: true },
        },
      },
    });
  }

  async removeIngredient(productId: string, tenantId: string, ingredientId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, tenantId },
    });
    if (!product) throw new NotFoundException("Product not found");

    const item = await this.prisma.recipeItem.findUnique({
      where: { productId_ingredientId: { productId, ingredientId } },
    });
    if (!item) throw new NotFoundException("Recipe item not found");

    return this.prisma.recipeItem.delete({
      where: { productId_ingredientId: { productId, ingredientId } },
    });
  }

  async deductIngredientsForSale(
    tenantId: string,
    items: { productId?: string | null; quantity: number }[],
    tx?: Prisma.TransactionClient
  ) {
    const prisma = tx || this.prisma;
    const productIds = items.filter(i => i.productId).map(i => i.productId!);
    if (productIds.length === 0) return;

    const recipeItems = await prisma.recipeItem.findMany({
      where: { productId: { in: productIds } },
      include: { ingredient: { select: { id: true, name: true, lowStockThreshold: true, stock: true } } },
    });

    const deductions = new Map<string, { totalQty: number; name: string; threshold: number | null }>();

    for (const saleItem of items) {
      if (!saleItem.productId) continue;
      for (const recipe of recipeItems.filter(r => r.productId === saleItem.productId)) {
        const qty = recipe.quantity * saleItem.quantity;
        const prev = deductions.get(recipe.ingredientId) || { totalQty: 0, name: recipe.ingredient.name, threshold: recipe.ingredient.lowStockThreshold };
        prev.totalQty += qty;
        deductions.set(recipe.ingredientId, prev);
      }
    }

    for (const [id, d] of deductions) {
      const updated = await prisma.ingredient.update({
        where: { id },
        data: { stock: { decrement: d.totalQty } },
      });
      if (d.threshold && updated.stock <= d.threshold && updated.stock > 0) {
        await prisma.notification.create({
          data: {
            tenantId,
            type: "low_stock",
            title: `Low ingredient: ${d.name}`,
            message: `${updated.stock} units remaining (threshold: ${d.threshold})`,
            link: "/ingredients",
          },
        }).catch(() => {});
      }
    }
  }

  async reverseIngredientsForSale(
    tenantId: string,
    items: { productId?: string | null; quantity: number }[],
    tx?: Prisma.TransactionClient
  ) {
    const prisma = tx || this.prisma;
    const productIds = items.filter(i => i.productId).map(i => i.productId!);
    if (productIds.length === 0) return;

    const recipeItems = await prisma.recipeItem.findMany({
      where: { productId: { in: productIds } },
    });

    const reversals = new Map<string, number>();

    for (const saleItem of items) {
      if (!saleItem.productId) continue;
      for (const recipe of recipeItems.filter(r => r.productId === saleItem.productId)) {
        const qty = recipe.quantity * saleItem.quantity;
        reversals.set(recipe.ingredientId, (reversals.get(recipe.ingredientId) || 0) + qty);
      }
    }

    for (const [id, qty] of reversals) {
      await prisma.ingredient.update({
        where: { id },
        data: { stock: { increment: qty } },
      });
    }
  }
}
