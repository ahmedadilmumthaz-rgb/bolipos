import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { getProductOverrides, applyProductOverrides } from "../../common/outlet.util";
import { CreateProductDto } from "./dto/create-product.dto";
import { UpdateProductDto } from "./dto/update-product.dto";

@Injectable()
export class ProductsService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string, outletId?: string | null) {
    const products = await this.prisma.product.findMany({
      where: { tenantId },
      include: { category: true, brand: true, unit: true, taxGroup: true, variants: true },
      orderBy: { createdAt: "desc" },
    });
    const overrides = await getProductOverrides(this.prisma, tenantId, outletId);
    return applyProductOverrides(products as any, overrides);
  }

  async findAllPaginated(tenantId: string, search?: string, skip?: number, take?: number, outletId?: string | null) {
    const where: any = { tenantId };
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { sku: { contains: search } },
        { barcode: { contains: search } },
      ];
    }
    const [data, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: { category: true, brand: true, unit: true, taxGroup: true, variants: true },
        orderBy: { createdAt: "desc" },
        skip: skip ?? 0,
        take: take ?? 20,
      }),
      this.prisma.product.count({ where }),
    ]);
    const overrides = await getProductOverrides(this.prisma, tenantId, outletId);
    return { data: applyProductOverrides(data as any, overrides), total };
  }

  async findOne(id: string, tenantId: string, outletId?: string | null) {
    const product = await this.prisma.product.findFirst({
      where: { id, tenantId },
      include: { category: true, brand: true, unit: true, taxGroup: true, variants: true },
    });
    if (!product) throw new NotFoundException("Product not found");
    const overrides = await getProductOverrides(this.prisma, tenantId, outletId);
    return applyProductOverrides([product as any], overrides)[0];
  }

  /**
   * Resolve optional name-based references (categoryName, brandName, unitName)
   * to existing tenant records, creating them when missing. Explicit ids win.
   */
  private async resolveNamedRefs(tenantId: string, data: any) {
    const { categoryName, brandName, unitName, ...rest } = data;
    if (categoryName && !rest.categoryId) {
      let cat = await this.prisma.category.findFirst({ where: { tenantId, name: categoryName } });
      if (!cat) cat = await this.prisma.category.create({ data: { tenantId, name: categoryName } });
      rest.categoryId = cat.id;
    }
    if (brandName && !rest.brandId) {
      let brand = await this.prisma.brand.findFirst({ where: { tenantId, name: brandName } });
      if (!brand) brand = await this.prisma.brand.create({ data: { tenantId, name: brandName } });
      rest.brandId = brand.id;
    }
    if (unitName && !rest.unitId) {
      let unit = await this.prisma.unit.findFirst({ where: { tenantId, name: unitName } });
      if (!unit) unit = await this.prisma.unit.create({ data: { tenantId, name: unitName } });
      rest.unitId = unit.id;
    }
    return rest;
  }

  async create(tenantId: string, data: any) {
    const rest = await this.resolveNamedRefs(tenantId, data);
    for (const fk of ["brandId", "unitId", "taxGroupId", "categoryId", "preferredSupplierId"]) {
      if (rest[fk] === "") rest[fk] = null;
    }
    return this.prisma.product.create({
      data: { ...rest, tenantId },
      include: { category: true, brand: true, unit: true, taxGroup: true, variants: true },
    });
  }

  async update(id: string, tenantId: string, data: UpdateProductDto) {
    await this.findOne(id, tenantId);
    const rest = await this.resolveNamedRefs(tenantId, data as any);
    const updateData: any = {};
    for (const key of Object.keys(rest) as (keyof UpdateProductDto)[]) {
      if (rest[key] !== undefined) updateData[key] = rest[key];
    }
    // Convert empty string foreign keys to null to avoid FK constraint violations
    for (const fk of ["brandId", "unitId", "taxGroupId", "categoryId", "preferredSupplierId"]) {
      if (updateData[fk] === "") updateData[fk] = null;
    }
    return this.prisma.product.update({
      where: { id },
      data: updateData,
      include: { category: true, brand: true, unit: true, taxGroup: true, variants: true },
    });
  }

  async getStats(id: string, tenantId: string) {
    const product = await this.findOne(id, tenantId);

    const [batches, recentSales, recentMovements, totalSold] = await Promise.all([
      this.prisma.stockBatch.findMany({
        where: { tenantId, productId: id },
        orderBy: { receivedAt: "desc" },
        take: 20,
      }),
      this.prisma.saleItem.findMany({
        where: { productId: id, sale: { tenantId, status: "completed" } },
        include: { sale: { select: { id: true, total: true, createdAt: true, customer: { select: { name: true } } } } },
        orderBy: { sale: { createdAt: "desc" } },
        take: 10,
      }),
      this.prisma.stockMovement.findMany({
        where: { tenantId, productId: id },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      this.prisma.saleItem.aggregate({
        where: { productId: id, sale: { tenantId, status: "completed" } },
        _sum: { quantity: true, totalPrice: true },
      }),
    ]);

    return {
      product,
      batches,
      recentSales,
      recentMovements,
      totalSoldQty: totalSold._sum.quantity ?? 0,
      totalSoldValue: totalSold._sum.totalPrice ?? 0,
    };
  }

  async generateBarcode(id: string, tenantId: string) {
    const product = await this.findOne(id, tenantId);

    const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    let barcode: string;
    let attempts = 0;
    do {
      const code = Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
      barcode = `INV${code}`;
      attempts++;
      const existing = await this.prisma.product.findFirst({ where: { barcode, tenantId } });
      if (!existing) break;
    } while (attempts < 50);

    return this.prisma.product.update({
      where: { id },
      data: { barcode },
      include: { category: true, brand: true, unit: true, taxGroup: true, variants: true },
    });
  }

  async batchGenerateBarcodes(tenantId: string) {
    const products = await this.prisma.product.findMany({
      where: { tenantId, barcode: null },
      select: { id: true },
    });

    const updated: string[] = [];
    for (const p of products) {
      const result = await this.generateBarcode(p.id, tenantId);
      updated.push(result.id);
    }

    return { count: updated.length, productIds: updated };
  }

  async batchArchive(tenantId: string, ids: string[]) {
    const result = await this.prisma.product.updateMany({
      where: { id: { in: ids }, tenantId },
      data: { isActive: false },
    });
    return { count: result.count };
  }

  async batchDelete(tenantId: string, ids: string[]) {
    const result = await this.prisma.product.deleteMany({
      where: { id: { in: ids }, tenantId },
    });
    return { count: result.count };
  }

  // ── Product Units ──────────────────────────────────────
  async getUnits(productId: string, tenantId: string) {
    await this.findOne(productId, tenantId);
    return this.prisma.productUnit.findMany({ where: { productId }, orderBy: { scale: "asc" } });
  }

  async addUnit(productId: string, tenantId: string, data: { name: string; scale: number; isBase?: boolean; isDefault?: boolean }) {
    await this.findOne(productId, tenantId);
    if (data.isBase) {
      await this.prisma.productUnit.updateMany({ where: { productId }, data: { isBase: false } });
    }
    if (data.isDefault) {
      await this.prisma.productUnit.updateMany({ where: { productId }, data: { isDefault: false } });
    }
    return this.prisma.productUnit.create({ data: { ...data, productId, tenantId, scale: data.scale || 1 } });
  }

  async updateUnit(productId: string, unitId: string, tenantId: string, data: any) {
    await this.findOne(productId, tenantId);
    if (data.isBase) {
      await this.prisma.productUnit.updateMany({ where: { productId }, data: { isBase: false } });
    }
    if (data.isDefault) {
      await this.prisma.productUnit.updateMany({ where: { productId }, data: { isDefault: false } });
    }
    return this.prisma.productUnit.update({ where: { id: unitId }, data });
  }

  async deleteUnit(productId: string, unitId: string, tenantId: string) {
    await this.findOne(productId, tenantId);
    return this.prisma.productUnit.delete({ where: { id: unitId } });
  }

  async remove(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    return this.prisma.product.delete({ where: { id } });
  }
}
