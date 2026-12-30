import { Injectable, NotFoundException, ConflictException, BadRequestException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { getProductOverrides, applyProductOverrides } from "../../common/outlet.util";
import { barcodesEquivalent, canonicalBarcode } from "../../common/barcode.util";
import { CreateProductDto } from "./dto/create-product.dto";
import { UpdateProductDto } from "./dto/update-product.dto";

@Injectable()
export class ProductsService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string, outletId?: string | null) {
    const products = await this.prisma.product.findMany({
      where: { tenantId },
      include: { category: true, brand: true, unit: true, taxGroup: true, variants: true, units: true },
      orderBy: { createdAt: "desc" },
    });
    const overrides = await getProductOverrides(this.prisma, tenantId, outletId);
    return applyProductOverrides(products as any, overrides);
  }

  /**
   * Lightweight catalog for the POS screen. Returns only active, sellable
   * products with the fields POS actually needs (no heavy unused relations) so
   * large catalogs (thousands of items) load dramatically faster.
   */
  async findPosCatalog(tenantId: string, outletId?: string | null) {
    const products = await this.prisma.product.findMany({
      where: { tenantId, isActive: true, type: { not: "raw_material" } },
      select: {
        id: true,
        name: true,
        sku: true,
        barcode: true,
        sellingPrice: true,
        costPrice: true,
        image: true,
        fallbackColor: true,
        tags: true,
        type: true,
        isWeighted: true,
        isActive: true,
        isFavorite: true,
        isPopular: true,
        isTaxable: true,
        tax: true,
        trackStock: true,
        stock: true,
        category: { select: { id: true, name: true } },
        unit: { select: { id: true, name: true } },
        taxGroup: { select: { rate: true } },
        variants: {
          select: {
            id: true,
            name: true,
            sku: true,
            barcode: true,
            priceAdjustment: true,
            stock: true,
            trackStock: true,
          },
        },
        units: {
          select: {
            id: true,
            name: true,
            scale: true,
            price: true,
            barcode: true,
            isBase: true,
            isDefault: true,
          },
        },
      },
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
        include: { category: true, brand: true, unit: true, taxGroup: true, variants: true, units: true },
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
      include: { category: true, brand: true, unit: true, taxGroup: true, variants: true, units: true },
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

  private normalizeBarcode(value?: string | null): string | null {
    const code = (value ?? "").trim();
    return code ? code : null;
  }

  /**
   * Find who owns a barcode within a tenant (products + variants), tolerating
   * leading-zero padding from hardware scanners (e.g. "00123" ↔ "123").
   */
  private async findBarcodeOwner(
    tenantId: string,
    barcode: string,
    opts: { excludeProductId?: string; excludeVariantId?: string; excludeUnitId?: string } = {},
  ): Promise<{ type: "product" | "variant" | "unit"; id: string; name: string } | null> {
    const code = this.normalizeBarcode(barcode);
    if (!code) return null;
    const product = await this.prisma.product.findFirst({
      where: { tenantId, barcode: code, ...(opts.excludeProductId ? { id: { not: opts.excludeProductId } } : {}) },
      select: { id: true, name: true },
    });
    if (product) return { type: "product", ...product };
    const variant = await this.prisma.productVariant.findFirst({
      where: { tenantId, barcode: code, ...(opts.excludeVariantId ? { id: { not: opts.excludeVariantId } } : {}) },
      select: { id: true, name: true },
    });
    if (variant) return { type: "variant", ...variant };
    const unit = await this.prisma.productUnit.findFirst({
      where: { tenantId, barcode: code, ...(opts.excludeUnitId ? { id: { not: opts.excludeUnitId } } : {}) },
      select: { id: true, name: true, product: { select: { name: true } } },
    });
    if (unit) return { type: "unit", id: unit.id, name: `${unit.name} (${unit.product?.name || "product"})` };

    const canonical = canonicalBarcode(code);
    const suffix = canonical === "0" ? "" : canonical;
    const barcodeFilter = suffix ? { not: null, endsWith: suffix, mode: "insensitive" as const } : { not: null };
    const [productCandidates, variantCandidates, unitCandidates] = await Promise.all([
      this.prisma.product.findMany({
        where: {
          tenantId,
          barcode: barcodeFilter,
          ...(opts.excludeProductId ? { id: { not: opts.excludeProductId } } : {}),
        },
        select: { id: true, name: true, barcode: true },
      }),
      this.prisma.productVariant.findMany({
        where: {
          tenantId,
          barcode: barcodeFilter,
          ...(opts.excludeVariantId ? { id: { not: opts.excludeVariantId } } : {}),
        },
        select: { id: true, name: true, barcode: true },
      }),
      this.prisma.productUnit.findMany({
        where: {
          tenantId,
          barcode: barcodeFilter,
          ...(opts.excludeUnitId ? { id: { not: opts.excludeUnitId } } : {}),
        },
        select: { id: true, name: true, barcode: true, product: { select: { name: true } } },
      }),
    ]);
    const looseProduct = productCandidates.find((p) => barcodesEquivalent(p.barcode, code));
    if (looseProduct) return { type: "product", id: looseProduct.id, name: looseProduct.name };
    const looseVariant = variantCandidates.find((v) => barcodesEquivalent(v.barcode, code));
    if (looseVariant) return { type: "variant", id: looseVariant.id, name: looseVariant.name };
    const looseUnit = unitCandidates.find((u) => barcodesEquivalent(u.barcode, code));
    if (looseUnit) return { type: "unit", id: looseUnit.id, name: `${looseUnit.name} (${looseUnit.product?.name || "product"})` };
    return null;
  }

  /**
   * Barcodes must be unique within a tenant across products, variants and
   * selling units (e.g. a case/box barcode is different from the piece).
   * Throws a 409 with a human-readable message when the barcode is already used.
   */
  private async assertBarcodeAvailable(
    tenantId: string,
    barcode: string | null | undefined,
    opts: { excludeProductId?: string; excludeVariantId?: string; excludeUnitId?: string } = {},
  ): Promise<string | null> {
    const code = this.normalizeBarcode(barcode);
    if (!code) return null;
    const owner = await this.findBarcodeOwner(tenantId, code, opts);
    if (owner) {
      throw new ConflictException(`Barcode "${code}" is already used by ${owner.type} "${owner.name}"`);
    }
    return code;
  }

  /** Lightweight availability check used by the Add/Edit Product form. */
  async checkBarcode(tenantId: string, barcode?: string, excludeId?: string) {
    const code = this.normalizeBarcode(barcode);
    if (!code) return { available: true, barcode: null as string | null };
    const owner = await this.findBarcodeOwner(tenantId, code, { excludeProductId: excludeId });
    if (owner) return { available: false, barcode: code, usedBy: owner.name, type: owner.type };
    return { available: true, barcode: code };
  }

  private async normalizeMasterProductLink(data: any) {
    if (!("masterProductId" in data)) return;
    if (!data.masterProductId) {
      data.masterProductId = null;
      return;
    }
    const master = await this.prisma.masterProduct.findUnique({
      where: { id: data.masterProductId },
      select: { id: true },
    });
    if (!master) throw new BadRequestException("Linked global catalog product not found");
  }

  private normalizeUnitBarcode(value: any): string | null {
    const code = (value ?? "").toString().trim();
    return code || null;
  }

  /**
   * Validate and normalize the selling-units payload sent with the Add/Edit
   * Product form. Each unit may carry its own barcode (e.g. a case barcode),
   * and barcodes share the tenant-wide namespace with products and variants.
   */
  private async prepareUnits(
    tenantId: string,
    units: any,
    existingUnitIds: Set<string> = new Set(),
    productBarcode?: string | null,
  ) {
    if (units === undefined) return undefined;
    if (!Array.isArray(units)) throw new BadRequestException("Units must be an array");
    const prepared: any[] = [];
    const seen = new Set<string>();
    let baseAssigned = false;
    let defaultAssigned = false;
    for (const raw of units) {
      const name = String(raw?.name ?? "").trim();
      if (!name) throw new BadRequestException("Unit name is required");
      const scale = Number(raw?.scale) > 0 ? Number(raw.scale) : 1;
      const isBase = !!raw?.isBase && !baseAssigned;
      if (isBase) baseAssigned = true;
      const isDefault = !!raw?.isDefault && !defaultAssigned;
      if (isDefault) defaultAssigned = true;
      const existingId = raw?.id && existingUnitIds.has(String(raw.id)) ? String(raw.id) : undefined;
      const barcode = this.normalizeUnitBarcode(raw?.barcode);
      if (barcode) {
        const key = canonicalBarcode(barcode);
        if (seen.has(key)) throw new ConflictException(`Barcode "${barcode}" is used by more than one selling unit`);
        seen.add(key);
        if (productBarcode && barcodesEquivalent(productBarcode, barcode)) {
          throw new ConflictException(`Barcode "${barcode}" is used by both the product and a selling unit`);
        }
        const owner = await this.findBarcodeOwner(tenantId, barcode, { excludeUnitId: existingId });
        if (owner) throw new ConflictException(`Barcode "${barcode}" is already used by ${owner.type} "${owner.name}"`);
      }
      prepared.push({
        id: existingId,
        name,
        scale,
        price: isBase ? null : this.normalizeUnitPrice(raw?.price),
        barcode,
        isBase,
        isDefault,
      });
    }
    return prepared;
  }

  private async syncUnits(tx: any, tenantId: string, productId: string, units: any[]) {
    const existing = await tx.productUnit.findMany({ where: { productId, tenantId }, select: { id: true } });
    const existingIds = new Set(existing.map((u: any) => u.id));
    const keep = new Set<string>();
    for (const unit of units) {
      if (unit.id && existingIds.has(unit.id)) {
        await tx.productUnit.update({
          where: { id: unit.id },
          data: {
            name: unit.name,
            scale: unit.scale,
            price: unit.price,
            barcode: unit.barcode,
            isBase: unit.isBase,
            isDefault: unit.isDefault,
          },
        });
        keep.add(unit.id);
      } else {
        const created = await tx.productUnit.create({
          data: {
            tenantId,
            productId,
            name: unit.name,
            scale: unit.scale,
            price: unit.price,
            barcode: unit.barcode,
            isBase: unit.isBase,
            isDefault: unit.isDefault,
          },
        });
        keep.add(created.id);
      }
    }
    const removeIds = existing.filter((u: any) => !keep.has(u.id)).map((u: any) => u.id);
    if (removeIds.length > 0) await tx.productUnit.deleteMany({ where: { id: { in: removeIds } } });
  }

  async create(tenantId: string, data: any) {
    const { units, ...rawData } = data || {};
    const rest = await this.resolveNamedRefs(tenantId, rawData);
    for (const fk of ["brandId", "unitId", "taxGroupId", "categoryId", "preferredSupplierId", "masterProductId"]) {
      if (rest[fk] === "") rest[fk] = null;
    }
    await this.normalizeMasterProductLink(rest);
    if (rest.barcode !== undefined) {
      rest.barcode = await this.assertBarcodeAvailable(tenantId, rest.barcode);
    }
    const preparedUnits = await this.prepareUnits(tenantId, units, new Set(), rest.barcode);
    const created = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: { ...rest, tenantId },
        include: { category: true, brand: true, unit: true, taxGroup: true, variants: true, units: true },
      });
      if (preparedUnits !== undefined) {
        await this.syncUnits(tx, tenantId, product.id, preparedUnits);
        return tx.product.findUniqueOrThrow({
          where: { id: product.id },
          include: { category: true, brand: true, unit: true, taxGroup: true, variants: true, units: true },
        });
      }
      return product;
    });
    if (created.barcode) {
      await this.recordCatalogSubmission(tenantId, created).catch((err) =>
        console.error("Failed to record master catalog submission:", err)
      );
    }
    return created;
  }

  /**
   * New tenant products with a barcode that isn't already in the global
   * catalogue are queued for platform-admin review. Prices, tax and stock are
   * tenant-specific and are intentionally not sent to the master catalogue.
   */
  private async recordCatalogSubmission(tenantId: string, product: any) {
    const code = this.normalizeBarcode(product.barcode);
    if (!code) return;

    // Skip if an equivalent barcode already exists in the Master Catalog.
    const exact = await this.prisma.masterProduct.findUnique({ where: { barcode: code }, select: { id: true } });
    if (exact) return;
    const canonical = canonicalBarcode(code);
    const suffix = canonical === "0" ? "" : canonical;
    const candidates = await this.prisma.masterProduct.findMany({
      where: suffix ? { barcode: { endsWith: suffix, mode: "insensitive" } } : {},
      select: { barcode: true },
    });
    if (candidates.some((c) => barcodesEquivalent(c.barcode, code))) return;

    const payload = {
      barcode: code,
      name: product.name,
      brand: product.brand?.name || null,
      category: product.category?.name || null,
      unit: product.unit?.name || null,
      type: product.type || "standard",
      imageUrl: product.image || null,
      description: product.description || null,
      tags: product.tags || null,
    };

    // Deduplicate pending submissions by barcode (leading zeros ignored).
    const pending = await this.prisma.masterProductSubmission.findMany({
      where: { status: "pending" },
      select: { id: true, barcode: true },
    });
    const existingPending = pending.find((s) => barcodesEquivalent(s.barcode, code));
    if (existingPending) {
      await this.prisma.masterProductSubmission.update({
        where: { id: existingPending.id },
        data: payload,
      });
      return;
    }

    const submission = await this.prisma.masterProductSubmission.create({
      data: { ...payload, tenantId, productId: product.id },
    });

    // Notify platform admins (in-app notifications on their platform tenant).
    const admins = await this.prisma.user.findMany({
      where: { role: "platform_admin", isActive: true },
      select: { tenantId: true },
      distinct: ["tenantId"],
    });
    for (const admin of admins) {
      await this.prisma.notification.create({
        data: {
          tenantId: admin.tenantId,
          type: "catalog_submission",
          title: "New product waiting for Master Catalog review",
          message: `${submission.name}${submission.brand ? ` by ${submission.brand}` : ""} · barcode ${submission.barcode}`,
          link: "/admin/catalog-submissions",
        },
      }).catch(() => {});
    }
  }

  async update(id: string, tenantId: string, data: UpdateProductDto) {
    const existingProduct = await this.findOne(id, tenantId);
    const { units, ...rawData } = data as any;
    const rest = await this.resolveNamedRefs(tenantId, rawData);
    const updateData: any = {};
    for (const key of Object.keys(rest) as (keyof UpdateProductDto)[]) {
      if (rest[key] !== undefined) updateData[key] = rest[key];
    }
    // Convert empty string foreign keys to null to avoid FK constraint violations
    for (const fk of ["brandId", "unitId", "taxGroupId", "categoryId", "preferredSupplierId", "masterProductId"]) {
      if (updateData[fk] === "") updateData[fk] = null;
    }
    await this.normalizeMasterProductLink(updateData);
    if (updateData.barcode !== undefined) {
      updateData.barcode = await this.assertBarcodeAvailable(tenantId, updateData.barcode, { excludeProductId: id });
    }
    const existingUnitIds = units !== undefined
      ? new Set(
          (await this.prisma.productUnit.findMany({ where: { productId: id, tenantId }, select: { id: true } })).map(
            (u) => u.id
          )
        )
      : new Set<string>();
    const effectiveBarcode = updateData.barcode !== undefined ? updateData.barcode : existingProduct.barcode;
    const preparedUnits = await this.prepareUnits(tenantId, units, existingUnitIds, effectiveBarcode);
    return this.prisma.$transaction(async (tx) => {
      if (Object.keys(updateData).length > 0) {
        await tx.product.update({ where: { id }, data: updateData });
      }
      if (preparedUnits !== undefined) {
        await this.syncUnits(tx, tenantId, id, preparedUnits);
      }
      return tx.product.findUniqueOrThrow({
        where: { id },
        include: { category: true, brand: true, unit: true, taxGroup: true, variants: true, units: true },
      });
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
    await this.findOne(id, tenantId);

    const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    let barcode = "";
    let attempts = 0;
    do {
      const code = Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
      barcode = `INV${code}`;
      attempts++;
      const [existingProduct, existingVariant, existingUnit] = await Promise.all([
        this.prisma.product.findFirst({ where: { barcode, tenantId }, select: { id: true } }),
        this.prisma.productVariant.findFirst({ where: { barcode, tenantId }, select: { id: true } }),
        this.prisma.productUnit.findFirst({ where: { barcode, tenantId }, select: { id: true } }),
      ]);
      if (!existingProduct && !existingVariant && !existingUnit) break;
    } while (attempts < 50);

    return this.prisma.product.update({
      where: { id },
      data: { barcode },
      include: { category: true, brand: true, unit: true, taxGroup: true, variants: true, units: true },
    });
  }

  async batchGenerateBarcodes(tenantId: string) {
    const products = await this.prisma.product.findMany({
      where: { tenantId, OR: [{ barcode: null }, { barcode: "" }] },
      select: { id: true },
    });

    const updated: string[] = [];
    for (const p of products) {
      const result = await this.generateBarcode(p.id, tenantId);
      updated.push(result.id);
    }

    return { count: updated.length, productIds: updated };
  }

  /** Generate unique sequential SKUs (PRD-00001…) for all products missing one. */
  async batchGenerateSkus(tenantId: string) {
    const [missing, existingProducts, existingVariants] = await Promise.all([
      this.prisma.product.findMany({
        where: { tenantId, OR: [{ sku: null }, { sku: "" }] },
        select: { id: true },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.product.findMany({ where: { tenantId, sku: { not: null } }, select: { sku: true } }),
      this.prisma.productVariant.findMany({ where: { tenantId, sku: { not: null } }, select: { sku: true } }),
    ]);

    const used = new Set<string>();
    let maxNumber = 0;
    for (const s of [...existingProducts.map((p) => p.sku), ...existingVariants.map((v) => v.sku)]) {
      if (!s) continue;
      used.add(s);
      const m = /^PRD-(\d+)$/i.exec(s);
      if (m) maxNumber = Math.max(maxNumber, parseInt(m[1], 10));
    }

    let next = maxNumber + 1;
    const productIds: string[] = [];
    for (const p of missing) {
      let sku: string;
      do {
        sku = `PRD-${String(next).padStart(5, "0")}`;
        next++;
      } while (used.has(sku));
      used.add(sku);
      await this.prisma.product.update({ where: { id: p.id }, data: { sku } });
      productIds.push(p.id);
    }

    return { count: productIds.length, productIds };
  }

  // ── CSV Import (preview / skip / merge duplicates) ─────

  async importRows(
    tenantId: string,
    rows: {
      row: number;
      name: string;
      sku?: string;
      barcode?: string;
      description?: string;
      sellingPrice?: number;
      costPrice?: number;
      categoryName?: string;
      stock?: number;
      trackStock?: boolean;
      isTaxable?: boolean;
    }[],
    duplicateAction?: string,
  ) {
    const action = duplicateAction === "merge" || duplicateAction === "skip" ? duplicateAction : undefined;
    const hasBarcodeRows = rows.some((r) => !!this.normalizeBarcode(r.barcode));
    // Compare barcodes by canonical key (leading zeros ignored) so CSV rows
    // match existing products even when scanners add/strip zero padding.
    const existingProducts = hasBarcodeRows
      ? await this.prisma.product.findMany({
          where: { tenantId, barcode: { not: null } },
          select: { id: true, name: true, barcode: true },
        })
      : [];
    const existingByBarcode = new Map<string, { id: string; name: string }>();
    for (const p of existingProducts) if (p.barcode) existingByBarcode.set(canonicalBarcode(p.barcode), { id: p.id, name: p.name });

    const firstRowByBarcode = new Map<string, { row: number; name: string }>();
    const duplicates: { row: number; barcode: string; name: string; existingName: string; reason: "exists" | "file"; duplicateOfRow?: number }[] = [];
    const errors: { row: number; message: string }[] = [];
    const validRows: typeof rows = [];

    for (const row of rows) {
      if (!row.name?.trim()) { errors.push({ row: row.row, message: "Name is required" }); continue; }
      validRows.push(row);
      const code = this.normalizeBarcode(row.barcode);
      if (!code) continue;
      const key = canonicalBarcode(code);
      const existing = existingByBarcode.get(key);
      if (existing) {
        duplicates.push({ row: row.row, barcode: code, name: row.name, existingName: existing.name, reason: "exists" });
      } else if (firstRowByBarcode.has(key)) {
        const first = firstRowByBarcode.get(key)!;
        duplicates.push({ row: row.row, barcode: code, name: row.name, existingName: first.name, reason: "file", duplicateOfRow: first.row });
      } else {
        firstRowByBarcode.set(key, { row: row.row, name: row.name });
      }
    }

    // Preview mode: do not write anything, let the client prompt merge/skip.
    if (!action) {
      return {
        preview: true,
        total: rows.length,
        valid: validRows.length,
        duplicates,
        errors,
        created: 0,
        updated: 0,
        skipped: 0,
      };
    }

    const report = { preview: false, total: rows.length, created: 0, updated: 0, skipped: 0, duplicates, errors, createdIds: [] as string[] };
    const firstRowByBarcodeApplied = new Map<string, { id: string; name: string }>();

    const resolveCategory = async (name?: string) => {
      if (!name) return undefined;
      let cat = await this.prisma.category.findFirst({ where: { tenantId, name } });
      if (!cat) cat = await this.prisma.category.create({ data: { tenantId, name } });
      return cat.id;
    };

    for (const row of validRows) {
      const code = this.normalizeBarcode(row.barcode);
      const key = code ? canonicalBarcode(code) : "";
      try {
        const existing = key ? (existingByBarcode.get(key) || firstRowByBarcodeApplied.get(key)) : undefined;
        if (key && existing) {
          if (action === "skip") {
            report.skipped++;
            continue;
          }
          // Merge: update the existing product with the CSV values that were provided.
          const patch: any = { name: row.name.trim() };
          if (row.sku !== undefined) patch.sku = row.sku;
          if (row.description !== undefined) patch.description = row.description;
          if (row.sellingPrice !== undefined) patch.sellingPrice = row.sellingPrice;
          if (row.costPrice !== undefined) patch.costPrice = row.costPrice;
          if (row.stock !== undefined) patch.stock = row.stock;
          if (row.trackStock !== undefined) patch.trackStock = row.trackStock;
          if (row.isTaxable !== undefined) patch.isTaxable = row.isTaxable;
          const categoryId = await resolveCategory(row.categoryName);
          if (categoryId) patch.categoryId = categoryId;
          await this.prisma.product.update({ where: { id: existing.id }, data: patch });
          report.updated++;
          continue;
        }

        const dto: any = {
          name: row.name.trim(),
          sku: row.sku,
          barcode: code || undefined,
          description: row.description,
          sellingPrice: row.sellingPrice ?? 0,
          costPrice: row.costPrice,
          stock: row.stock,
          trackStock: row.trackStock,
          isTaxable: row.isTaxable,
          categoryName: row.categoryName,
        };
        const created = await this.create(tenantId, dto);
        report.created++;
        report.createdIds.push(created.id);
        if (key) {
          existingByBarcode.set(key, { id: created.id, name: created.name });
          firstRowByBarcodeApplied.set(key, { id: created.id, name: created.name });
        }
      } catch (err: any) {
        report.errors.push({ row: row.row, message: err?.message || "Failed to import product" });
      }
    }

    return report;
  }

  async batchArchive(tenantId: string, ids: string[]) {
    const result = await this.prisma.product.updateMany({
      where: { id: { in: ids }, tenantId },
      data: { isActive: false },
    });
    return { count: result.count };
  }

  /**
   * Tables that hold historical/transactional references to a product. These
   * rows must never be destroyed silently by a product delete (FK restrict).
   */
  private readonly productReferenceModels: { model: string; label: string }[] = [
    { model: "saleItem", label: "sales" },
    { model: "invoiceItem", label: "invoices" },
    { model: "quoteItem", label: "quotations" },
    { model: "stockMovement", label: "stock movements" },
    { model: "stockTransfer", label: "stock transfers" },
    { model: "stockTransferItem", label: "stock transfers" },
    { model: "outletStockRequestItem", label: "outlet stock requests" },
    { model: "stockBatch", label: "stock batches" },
    { model: "stockCountItem", label: "stock counts" },
    { model: "rfqItem", label: "RFQs" },
    { model: "supplierQuoteItem", label: "supplier quotes" },
    { model: "purchaseOrderItem", label: "purchase orders" },
    { model: "purchaseRequestItem", label: "purchase requests" },
    { model: "goodsReceiptItem", label: "goods receipts" },
    { model: "supplierReturnItem", label: "supplier returns" },
    { model: "productionRun", label: "production runs" },
  ];

  /** Map productId → distinct reference categories for the given product ids. */
  private async getProductReferences(tenantId: string, ids: string[]): Promise<Map<string, string[]>> {
    const reasons = new Map<string, Set<string>>();
    if (ids.length === 0) return new Map();
    await Promise.all(
      this.productReferenceModels.map(async ({ model, label }) => {
        try {
          const rows: { productId?: string | null }[] = await (this.prisma as any)[model].findMany({
            where: { productId: { in: ids } },
            select: { productId: true },
            distinct: ["productId"],
          });
          for (const row of rows) {
            if (!row.productId) continue;
            if (!reasons.has(row.productId)) reasons.set(row.productId, new Set());
            reasons.get(row.productId)!.add(label);
          }
        } catch {
          // Ignore models whose schema differs or that aren't generated.
        }
      }),
    );
    return new Map([...reasons.entries()].map(([id, set]) => [id, [...set]]));
  }

  async batchDelete(tenantId: string, ids: string[]) {
    const uniqueIds = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === "string" && id))];
    if (uniqueIds.length === 0) return { count: 0, deleted: [], skipped: [] };

    const products = await this.prisma.product.findMany({
      where: { id: { in: uniqueIds }, tenantId },
      select: { id: true, name: true },
    });
    const nameById = new Map(products.map((p) => [p.id, p.name]));
    const knownIds = products.map((p) => p.id);
    const references = await this.getProductReferences(tenantId, knownIds);

    const deletableIds: string[] = [];
    const skipped: { id: string; name: string; reason: string }[] = [];
    for (const id of knownIds) {
      const refs = references.get(id);
      if (refs && refs.length > 0) {
        skipped.push({ id, name: nameById.get(id) || id, reason: `used in ${refs.join(", ")}` });
      } else {
        deletableIds.push(id);
      }
    }

    let deletedIds: string[] = [];
    if (deletableIds.length > 0) {
      try {
        const result = await this.prisma.product.deleteMany({ where: { id: { in: deletableIds }, tenantId } });
        deletedIds = result.count === deletableIds.length ? deletableIds : [];
        if (deletedIds.length === 0) {
          // Some unexpected FK blocked a row — delete individually so one bad
          // product cannot fail the whole batch.
          for (const id of deletableIds) {
            try {
              await this.prisma.product.delete({ where: { id } });
              deletedIds.push(id);
            } catch (err: any) {
              skipped.push({ id, name: nameById.get(id) || id, reason: "used in other records" });
            }
          }
        }
      } catch (err: any) {
        for (const id of deletableIds) {
          try {
            await this.prisma.product.delete({ where: { id } });
            deletedIds.push(id);
          } catch (e: any) {
            skipped.push({ id, name: nameById.get(id) || id, reason: "used in other records" });
          }
        }
      }
    }

    return { count: deletedIds.length, deleted: deletedIds, skipped };
  }

  // ── Product Units ──────────────────────────────────────
  async getUnits(productId: string, tenantId: string) {
    await this.findOne(productId, tenantId);
    return this.prisma.productUnit.findMany({ where: { productId }, orderBy: { scale: "asc" } });
  }

  private normalizeUnitPrice(price: any): number | null {
    if (price === "" || price === undefined || price === null) return null;
    const n = Number(price);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  async addUnit(productId: string, tenantId: string, data: { name: string; scale: number; price?: number | null; barcode?: string | null; isBase?: boolean; isDefault?: boolean }) {
    await this.findOne(productId, tenantId);
    const name = (data.name || "").trim();
    if (!name) throw new BadRequestException("Unit name is required");
    const isBase = !!data.isBase;
    const scale = Number(data.scale) > 0 ? Number(data.scale) : 1;
    const barcode = await this.assertBarcodeAvailable(tenantId, data.barcode);
    if (isBase) {
      await this.prisma.productUnit.updateMany({ where: { productId }, data: { isBase: false } });
    }
    if (data.isDefault) {
      await this.prisma.productUnit.updateMany({ where: { productId }, data: { isDefault: false } });
    }
    return this.prisma.productUnit.create({
      data: {
        productId,
        tenantId,
        name,
        scale,
        // Base unit always uses the product's base selling price.
        price: isBase ? null : this.normalizeUnitPrice(data.price),
        barcode,
        isBase,
        isDefault: !!data.isDefault,
      },
    });
  }

  async updateUnit(productId: string, unitId: string, tenantId: string, data: any) {
    await this.findOne(productId, tenantId);
    const unit = await this.prisma.productUnit.findFirst({ where: { id: unitId, productId, tenantId } });
    if (!unit) throw new NotFoundException("Unit not found");
    const update: any = {};
    if (data.name !== undefined) {
      const name = String(data.name).trim();
      if (!name) throw new BadRequestException("Unit name is required");
      update.name = name;
    }
    if (data.scale !== undefined) update.scale = Number(data.scale) > 0 ? Number(data.scale) : 1;
    if (data.isBase !== undefined) update.isBase = !!data.isBase;
    if (data.isDefault !== undefined) update.isDefault = !!data.isDefault;
    if (data.price !== undefined) update.price = this.normalizeUnitPrice(data.price);
    if (data.barcode !== undefined) {
      update.barcode = await this.assertBarcodeAvailable(tenantId, data.barcode, { excludeUnitId: unitId });
    }
    const finalIsBase = update.isBase ?? unit.isBase;
    if (finalIsBase) update.price = null;
    if (update.isBase) {
      await this.prisma.productUnit.updateMany({ where: { productId, id: { not: unitId } }, data: { isBase: false } });
    }
    if (update.isDefault) {
      await this.prisma.productUnit.updateMany({ where: { productId, id: { not: unitId } }, data: { isDefault: false } });
    }
    return this.prisma.productUnit.update({ where: { id: unitId }, data: update });
  }

  async deleteUnit(productId: string, unitId: string, tenantId: string) {
    await this.findOne(productId, tenantId);
    return this.prisma.productUnit.delete({ where: { id: unitId } });
  }

  async remove(id: string, tenantId: string) {
    const product = await this.findOne(id, tenantId);
    const references = await this.getProductReferences(tenantId, [id]);
    const refs = references.get(id);
    if (refs && refs.length > 0) {
      throw new ConflictException(
        `Cannot delete "${product.name}" because it is used in ${refs.join(", ")}. Archive it instead.`
      );
    }
    try {
      return await this.prisma.product.delete({ where: { id } });
    } catch {
      throw new ConflictException(`Cannot delete "${product.name}" because it is used in other records. Archive it instead.`);
    }
  }
}
