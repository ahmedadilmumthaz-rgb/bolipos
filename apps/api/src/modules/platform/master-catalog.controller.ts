import {
  Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, NotFoundException,
  BadRequestException, Res, UploadedFile, UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { AuthGuard } from "@nestjs/passport";
import { Response } from "express";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { PrismaService } from "../../common/prisma.service";
import { parseCsvLine, toCsv } from "../../common/csv.util";
import { CreateMasterProductDto, UpdateMasterProductDto } from "./dto/update-tenant.dto";

const MASTER_PRODUCT_TYPES = ["standard", "variant", "serialized", "kit", "service", "raw_material", "digital"];

const EXPORT_HEADERS = [
  "Barcode", "Name", "SKU", "Brand", "Category", "Unit", "Type", "Description", "ImageURL",
  "TaxRate", "SellingPrice", "CostPrice", "Taxable", "TrackStock",
  "ReorderLevel", "TargetStock", "MinimumOrderQty", "OrderMultiple", "Tags", "FallbackColor",
];

interface MasterImportRow {
  row: number;
  barcode: string;
  name: string;
  sku?: string;
  brand?: string;
  category?: string;
  unit?: string;
  type?: string;
  description?: string;
  imageUrl?: string;
  taxRate?: number;
  sellingPrice?: number;
  costPrice?: number;
  isTaxable?: boolean;
  trackStock?: boolean;
  reorderLevel?: number;
  targetStock?: number;
  minimumOrderQty?: number;
  orderMultiple?: number;
  tags?: string;
  fallbackColor?: string;
}

function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

@Controller("platform/master-products")
@UseGuards(AuthGuard("jwt"))
export class MasterCatalogController {
  constructor(private prisma: PrismaService) {}

  private buildWhere(search?: string) {
    const where: any = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { barcode: { contains: search } },
        { sku: { contains: search, mode: "insensitive" } },
        { brand: { contains: search, mode: "insensitive" } },
        { category: { contains: search, mode: "insensitive" } },
        { unit: { contains: search, mode: "insensitive" } },
        { tags: { contains: search, mode: "insensitive" } },
      ];
    }
    return where;
  }

  @Get()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async findAll(@Query("search") search?: string, @Query("skip") skip?: string, @Query("take") take?: string) {
    const where = this.buildWhere(search);
    const [data, total] = await Promise.all([
      this.prisma.masterProduct.findMany({
        where,
        orderBy: { name: "asc" },
        skip: parseInt(skip || "0", 10),
        take: Math.min(parseInt(take || "50", 10), 100),
      }),
      this.prisma.masterProduct.count({ where }),
    ]);
    return { data, total };
  }

  @Get("export")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async export(@Res({ passthrough: true }) res: Response, @Query("search") search?: string) {
    const items = await this.prisma.masterProduct.findMany({ where: this.buildWhere(search), orderBy: { name: "asc" } });
    const rows = items.map((p) => [
      p.barcode, p.name, p.sku, p.brand, p.category, p.unit, p.type || "standard", p.description, p.imageUrl,
      p.taxRate, p.sellingPrice, p.costPrice, p.isTaxable, p.trackStock,
      p.reorderLevel, p.targetStock, p.minimumOrderQty, p.orderMultiple, p.tags, p.fallbackColor,
    ]);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="master-catalog-export.csv"');
    return "\uFEFF" + toCsv(EXPORT_HEADERS, rows);
  }

  @Get("ids")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async findIds(@Query("search") search?: string) {
    const rows = await this.prisma.masterProduct.findMany({ where: this.buildWhere(search), select: { id: true } });
    return rows.map((r) => r.id);
  }

  @Get(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async findOne(@Param("id") id: string) {
    const product = await this.prisma.masterProduct.findUnique({ where: { id } });
    if (!product) throw new NotFoundException("Product not found");
    return product;
  }

  @Post()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async create(@Body() body: CreateMasterProductDto) {
    const barcode = body.barcode?.trim();
    if (!barcode) throw new BadRequestException("Barcode is required");
    const existing = await this.prisma.masterProduct.findUnique({ where: { barcode } });
    if (existing) throw new BadRequestException(`Barcode "${barcode}" already exists in the master catalog`);
    return this.prisma.masterProduct.create({ data: { ...body, barcode } });
  }

  @Put(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async update(@Param("id") id: string, @Body() body: UpdateMasterProductDto) {
    const existing = await this.prisma.masterProduct.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Product not found");
    if (body.barcode && body.barcode.trim() !== existing.barcode) {
      const duplicate = await this.prisma.masterProduct.findUnique({ where: { barcode: body.barcode.trim() } });
      if (duplicate) throw new BadRequestException(`Barcode "${body.barcode.trim()}" already exists in the master catalog`);
    }
    return this.prisma.masterProduct.update({ where: { id }, data: { ...body, ...(body.barcode ? { barcode: body.barcode.trim() } : {}) } });
  }

  @Delete(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async remove(@Param("id") id: string) {
    const existing = await this.prisma.masterProduct.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Product not found");
    return this.prisma.masterProduct.delete({ where: { id } });
  }

  // ── Bulk operations ─────────────────────────────────────

  @Post("bulk-delete")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async bulkDelete(@Body() body: { ids: string[] }) {
    const ids = [...new Set((Array.isArray(body?.ids) ? body.ids : []).filter((id) => typeof id === "string" && id))];
    if (ids.length === 0) return { count: 0 };
    const [, result] = await this.prisma.$transaction([
      this.prisma.tenantProductOverride.deleteMany({ where: { masterProductId: { in: ids } } }),
      this.prisma.masterProduct.deleteMany({ where: { id: { in: ids } } }),
    ]);
    return { count: result.count };
  }

  @Post("bulk-update")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async bulkUpdate(@Body() body: {
    ids: string[];
    fields: {
      brand?: string | null; category?: string | null; unit?: string | null; type?: string;
      taxRate?: number | null; sellingPrice?: number | null; costPrice?: number | null;
      sellingPriceAdjustPercent?: number; costPriceAdjustPercent?: number;
      isTaxable?: boolean; trackStock?: boolean;
      reorderLevel?: number | null; targetStock?: number | null;
      minimumOrderQty?: number | null; orderMultiple?: number | null;
      tags?: string | null; fallbackColor?: string | null;
    };
  }) {
    const ids = [...new Set((Array.isArray(body?.ids) ? body.ids : []).filter((id) => typeof id === "string" && id))];
    const fields = body?.fields || {};
    if (ids.length === 0) return { count: 0 };

    const items = await this.prisma.masterProduct.findMany({ where: { id: { in: ids } } });
    const common: any = {};
    for (const key of ["brand", "category", "unit", "tags", "fallbackColor"] as const) {
      if (fields[key] !== undefined) common[key] = fields[key] === null ? null : (String(fields[key]).trim() || null);
    }
    if (fields.type !== undefined) {
      common.type = MASTER_PRODUCT_TYPES.includes(fields.type) ? fields.type : "standard";
    }
    if (fields.isTaxable !== undefined) common.isTaxable = !!fields.isTaxable;
    if (fields.trackStock !== undefined) common.trackStock = !!fields.trackStock;
    for (const key of ["taxRate", "reorderLevel", "targetStock", "minimumOrderQty", "orderMultiple"] as const) {
      if (fields[key] !== undefined) common[key] = fields[key] === null ? null : Number(fields[key]);
    }
    if (fields.sellingPrice !== undefined && fields.sellingPriceAdjustPercent === undefined) {
      common.sellingPrice = fields.sellingPrice === null ? null : Number(fields.sellingPrice);
    }
    if (fields.costPrice !== undefined && fields.costPriceAdjustPercent === undefined) {
      common.costPrice = fields.costPrice === null ? null : Number(fields.costPrice);
    }

    let count = 0;
    for (const item of items) {
      const data: any = { ...common };
      if (fields.sellingPriceAdjustPercent !== undefined && fields.sellingPrice === undefined) {
        if (item.sellingPrice != null) data.sellingPrice = round2(item.sellingPrice * (1 + Number(fields.sellingPriceAdjustPercent) / 100));
      }
      if (fields.costPriceAdjustPercent !== undefined && fields.costPrice === undefined) {
        if (item.costPrice != null) data.costPrice = round2(item.costPrice * (1 + Number(fields.costPriceAdjustPercent) / 100));
      }
      if (Object.keys(data).length === 0) continue;
      await this.prisma.masterProduct.update({ where: { id: item.id }, data });
      count++;
    }
    return { count };
  }

  // ── CSV import (preview + merge/skip duplicate barcodes) ─

  @Post("import")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  @UseInterceptors(FileInterceptor("file"))
  async import(
    @UploadedFile() file: Express.Multer.File,
    @Query("duplicateAction") duplicateAction?: string,
  ) {
    if (!file) throw new BadRequestException("CSV file is required");
    const content = file.buffer.toString("utf-8").replace(/^\uFEFF/, "");
    const lines = content.split(/\r?\n/).map((l) => l.trim()).filter((l) => l);
    if (lines.length < 2) throw new BadRequestException("CSV must have a header row and at least one data row");

    const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
    for (const req of ["barcode", "name"]) {
      if (!headers.includes(req)) throw new BadRequestException(`Missing required column: ${req}`);
    }
    const idx = (name: string) => headers.indexOf(name);

    const errors: { row: number; message: string }[] = [];
    const rows: MasterImportRow[] = [];
    const num = (raw: string, label: string, row: number, integer = false): number | undefined => {
      if (raw === "") return undefined;
      const val = integer ? parseInt(raw, 10) : parseFloat(raw);
      if (!Number.isFinite(val)) { errors.push({ row, message: `Invalid ${label}: "${raw}"` }); return undefined; }
      return val;
    };
    const bool = (raw: string): boolean | undefined => {
      if (raw === "") return undefined;
      const v = raw.toLowerCase();
      if (["true", "yes", "1", "y"].includes(v)) return true;
      if (["false", "no", "0", "n"].includes(v)) return false;
      return undefined;
    };

    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]).map((c) => c.trim());
      const get = (name: string) => { const k = idx(name); return k >= 0 ? (cols[k] ?? "") : ""; };
      const rowNo = i + 1;
      const barcode = get("barcode");
      const name = get("name");
      if (!barcode) { errors.push({ row: rowNo, message: "Barcode is required" }); continue; }
      if (!name) { errors.push({ row: rowNo, message: "Name is required" }); continue; }
      const typeRaw = get("type").toLowerCase();
      const row: MasterImportRow = {
        row: rowNo, barcode, name,
        sku: get("sku") || undefined,
        brand: get("brand") || undefined,
        category: get("category") || undefined,
        unit: get("unit") || undefined,
        type: typeRaw && MASTER_PRODUCT_TYPES.includes(typeRaw) ? typeRaw : undefined,
        description: get("description") || undefined,
        imageUrl: get("imageurl") || undefined,
        taxRate: num(get("taxrate"), "TaxRate", rowNo),
        sellingPrice: num(get("sellingprice"), "SellingPrice", rowNo),
        costPrice: num(get("costprice"), "CostPrice", rowNo),
        isTaxable: bool(get("taxable")),
        trackStock: bool(get("trackstock")),
        reorderLevel: num(get("reorderlevel"), "ReorderLevel", rowNo, true),
        targetStock: num(get("targetstock"), "TargetStock", rowNo, true),
        minimumOrderQty: num(get("minimumorderqty"), "MinimumOrderQty", rowNo, true),
        orderMultiple: num(get("ordermultiple"), "OrderMultiple", rowNo, true),
        tags: get("tags") || undefined,
        fallbackColor: get("fallbackcolor") || undefined,
      };
      rows.push(row);
    }

    const action = duplicateAction === "merge" || duplicateAction === "skip" ? duplicateAction : undefined;
    const barcodes = [...new Set(rows.map((r) => r.barcode))];
    const existing = barcodes.length
      ? await this.prisma.masterProduct.findMany({ where: { barcode: { in: barcodes } }, select: { id: true, name: true, barcode: true } })
      : [];
    const existingByBarcode = new Map<string, { id: string; name: string }>();
    for (const p of existing) existingByBarcode.set(p.barcode, { id: p.id, name: p.name });

    const firstRowByBarcode = new Map<string, { row: number; name: string }>();
    const duplicates: { row: number; barcode: string; name: string; existingName: string; reason: "exists" | "file"; duplicateOfRow?: number }[] = [];
    for (const row of rows) {
      const ex = existingByBarcode.get(row.barcode);
      if (ex) {
        duplicates.push({ row: row.row, barcode: row.barcode, name: row.name, existingName: ex.name, reason: "exists" });
      } else if (firstRowByBarcode.has(row.barcode)) {
        const first = firstRowByBarcode.get(row.barcode)!;
        duplicates.push({ row: row.row, barcode: row.barcode, name: row.name, existingName: first.name, reason: "file", duplicateOfRow: first.row });
      } else {
        firstRowByBarcode.set(row.barcode, { row: row.row, name: row.name });
      }
    }

    if (!action) {
      return { preview: true, total: lines.length - 1, valid: rows.length, duplicates, errors, created: 0, updated: 0, skipped: 0 };
    }

    const report = { preview: false, total: lines.length - 1, created: 0, updated: 0, skipped: 0, duplicates, errors };
    const fieldData = (row: MasterImportRow) => {
      const data: any = { name: row.name };
      for (const key of ["sku", "brand", "category", "unit", "type", "description", "imageUrl", "tags", "fallbackColor"] as const) {
        if (row[key] !== undefined) data[key] = row[key];
      }
      for (const key of ["taxRate", "sellingPrice", "costPrice", "reorderLevel", "targetStock", "minimumOrderQty", "orderMultiple"] as const) {
        if (row[key] !== undefined) data[key] = row[key];
      }
      if (row.isTaxable !== undefined) data.isTaxable = row.isTaxable;
      if (row.trackStock !== undefined) data.trackStock = row.trackStock;
      return data;
    };

    for (const row of rows) {
      try {
        const ex = existingByBarcode.get(row.barcode);
        if (ex) {
          if (action === "skip") { report.skipped++; continue; }
          await this.prisma.masterProduct.update({ where: { id: ex.id }, data: fieldData(row) });
          report.updated++;
          continue;
        }
        const created = await this.prisma.masterProduct.create({ data: { barcode: row.barcode, ...fieldData(row) } });
        report.created++;
        existingByBarcode.set(row.barcode, { id: created.id, name: created.name });
      } catch (err: any) {
        report.errors.push({ row: row.row, message: err?.message || "Failed to import product" });
      }
    }

    return report;
  }
}
