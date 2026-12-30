import {
  Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, NotFoundException,
  BadRequestException, Res, UploadedFile, UseInterceptors, Req,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { AuthGuard } from "@nestjs/passport";
import { Response } from "express";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { PrismaService } from "../../common/prisma.service";
import { parseCsvLine, toCsv } from "../../common/csv.util";
import { barcodesEquivalent, canonicalBarcode, trimBarcode } from "../../common/barcode.util";
import { CreateMasterProductDto, UpdateMasterProductDto } from "./dto/update-tenant.dto";

const MASTER_PRODUCT_TYPES = ["standard", "variant", "serialized", "kit", "service", "raw_material", "digital"];

// The Master Catalog is a descriptive reference catalogue only — prices, tax
// and stock are configured per tenant and deliberately NOT stored here.
const EXPORT_HEADERS = ["Barcode", "Name", "Brand", "Category", "Unit", "Type", "Description", "ImageURL", "Tags"];

interface MasterImportRow {
  row: number;
  barcode: string;
  name: string;
  brand?: string;
  category?: string;
  unit?: string;
  type?: string;
  description?: string;
  imageUrl?: string;
  tags?: string;
}

@Controller("platform/master-products")
@UseGuards(AuthGuard("jwt"))
export class MasterCatalogController {
  constructor(private prisma: PrismaService) {}

  private buildWhere(search?: string) {
    const where: any = {};
    const term = (search || "").trim();
    if (term) {
      const or: any[] = [
        { name: { contains: term, mode: "insensitive" } },
        { barcode: { contains: term, mode: "insensitive" } },
        { brand: { contains: term, mode: "insensitive" } },
        { category: { contains: term, mode: "insensitive" } },
        { unit: { contains: term, mode: "insensitive" } },
        { tags: { contains: term, mode: "insensitive" } },
      ];
      const stripped = term.replace(/^0+/, "");
      if (stripped && stripped !== term) {
        or.push({ barcode: { contains: stripped, mode: "insensitive" } });
      }
      where.OR = or;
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
      p.barcode, p.name, p.brand, p.category, p.unit, p.type || "standard", p.description, p.imageUrl, p.tags,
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

  // ── Tenant product submissions awaiting review ──────────

  @Get("submissions/pending-count")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async pendingCount() {
    const count = await this.prisma.masterProductSubmission.count({ where: { status: "pending" } });
    return { count };
  }

  @Get("submissions")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async submissions(@Query("status") status?: string) {
    const where: any = {};
    if (status) where.status = status;
    const [data, total] = await Promise.all([
      this.prisma.masterProductSubmission.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 200,
        // Deliberately excludes tenantId — tenant identity is not exposed to the catalogue.
        select: {
          id: true, barcode: true, name: true, brand: true, category: true, unit: true,
          type: true, imageUrl: true, description: true, tags: true, status: true,
          masterProductId: true, reviewedAt: true, createdAt: true,
        },
      }),
      this.prisma.masterProductSubmission.count({ where }),
    ]);
    return { data, total };
  }

  @Post("submissions/:id/approve")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async approveSubmission(@Param("id") id: string, @Body() body: Partial<CreateMasterProductDto>, @Req() req: any) {
    const submission = await this.prisma.masterProductSubmission.findUnique({ where: { id } });
    if (!submission) throw new NotFoundException("Submission not found");
    if (submission.status !== "pending") throw new BadRequestException("This submission has already been reviewed");

    const pick = (key: keyof CreateMasterProductDto): string | null => {
      const raw = (body as any)?.[key] !== undefined ? (body as any)[key] : (submission as any)[key];
      if (raw === null || raw === undefined) return null;
      const v = String(raw).trim();
      return v || null;
    };
    const barcode = trimBarcode((body as any)?.barcode ?? submission.barcode);
    const name = pick("name");
    if (!barcode) throw new BadRequestException("Barcode is required");
    if (!name) throw new BadRequestException("Name is required");

    const duplicate = await this.findLooseMasterProduct(barcode);
    if (duplicate) throw new BadRequestException(`Barcode "${barcode}" already exists in the master catalog ("${duplicate.name}")`);

    const typeRaw = pick("type") || "standard";
    const masterProduct = await this.prisma.masterProduct.create({
      data: {
        barcode,
        name,
        brand: pick("brand"),
        category: pick("category"),
        unit: pick("unit"),
        type: MASTER_PRODUCT_TYPES.includes(typeRaw) ? typeRaw : "standard",
        description: pick("description"),
        imageUrl: pick("imageUrl"),
        tags: pick("tags"),
      },
    });
    const updated = await this.prisma.masterProductSubmission.update({
      where: { id },
      data: { status: "approved", masterProductId: masterProduct.id, reviewedBy: req.user?.id, reviewedAt: new Date() },
    });
    return { masterProduct, submission: { id: updated.id, status: updated.status, masterProductId: updated.masterProductId } };
  }

  @Post("submissions/:id/reject")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async rejectSubmission(@Param("id") id: string, @Req() req: any) {
    const submission = await this.prisma.masterProductSubmission.findUnique({ where: { id } });
    if (!submission) throw new NotFoundException("Submission not found");
    if (submission.status !== "pending") throw new BadRequestException("This submission has already been reviewed");
    const updated = await this.prisma.masterProductSubmission.update({
      where: { id },
      data: { status: "rejected", reviewedBy: req.user?.id, reviewedAt: new Date() },
    });
    return { id: updated.id, status: updated.status };
  }

  @Get(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async findOne(@Param("id") id: string) {
    const product = await this.prisma.masterProduct.findUnique({ where: { id } });
    if (!product) throw new NotFoundException("Product not found");
    return product;
  }

  // ── CRUD ────────────────────────────────────────────────

  /** Find a master product by barcode ignoring leading-zero padding. */
  private async findLooseMasterProduct(barcode: string) {
    const code = trimBarcode(barcode);
    if (!code) return null;
    const exact = await this.prisma.masterProduct.findUnique({ where: { barcode: code } });
    if (exact) return exact;
    const canonical = canonicalBarcode(code);
    const suffix = canonical === "0" ? "" : canonical;
    const candidates = await this.prisma.masterProduct.findMany({
      where: suffix ? { barcode: { endsWith: suffix, mode: "insensitive" } } : {},
    });
    return candidates.find((p) => barcodesEquivalent(p.barcode, code)) || null;
  }

  private cleanMasterData(body: any) {
    const data: any = {};
    for (const key of ["brand", "category", "unit", "description", "imageUrl", "tags"] as const) {
      if (body[key] !== undefined) {
        const v = body[key] === null ? "" : String(body[key]).trim();
        data[key] = v || null;
      }
    }
    if (body.type !== undefined) {
      data.type = MASTER_PRODUCT_TYPES.includes(body.type) ? body.type : "standard";
    }
    return data;
  }

  @Post()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async create(@Body() body: CreateMasterProductDto) {
    const barcode = trimBarcode(body.barcode);
    if (!barcode) throw new BadRequestException("Barcode is required");
    if (!body.name?.trim()) throw new BadRequestException("Name is required");
    const existing = await this.findLooseMasterProduct(barcode);
    if (existing) throw new BadRequestException(`Barcode "${barcode}" already exists in the master catalog ("${existing.name}")`);
    return this.prisma.masterProduct.create({
      data: { ...this.cleanMasterData(body), barcode, name: body.name.trim(), type: body.type && MASTER_PRODUCT_TYPES.includes(body.type) ? body.type : "standard" },
    });
  }

  @Put(":id")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async update(@Param("id") id: string, @Body() body: UpdateMasterProductDto) {
    const existing = await this.prisma.masterProduct.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Product not found");
    const barcode = body.barcode !== undefined ? trimBarcode(body.barcode) : "";
    if (barcode && barcode !== existing.barcode) {
      if (!barcode) throw new BadRequestException("Barcode is required");
      const duplicate = await this.findLooseMasterProduct(barcode);
      if (duplicate && duplicate.id !== id) {
        throw new BadRequestException(`Barcode "${barcode}" already exists in the master catalog ("${duplicate.name}")`);
      }
    }
    if (body.name !== undefined && !body.name?.trim()) throw new BadRequestException("Name is required");
    const data: any = { ...this.cleanMasterData(body) };
    if (barcode) data.barcode = barcode;
    if (body.name !== undefined) data.name = body.name.trim();
    return this.prisma.masterProduct.update({ where: { id }, data });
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
    fields: { brand?: string | null; category?: string | null; unit?: string | null; type?: string; tags?: string | null };
  }) {
    const ids = [...new Set((Array.isArray(body?.ids) ? body.ids : []).filter((id) => typeof id === "string" && id))];
    const fields = body?.fields || {};
    if (ids.length === 0) return { count: 0 };
    const data: any = {};
    for (const key of ["brand", "category", "unit", "tags"] as const) {
      if (fields[key] !== undefined) data[key] = fields[key] === null ? null : (String(fields[key]).trim() || null);
    }
    if (fields.type !== undefined) data.type = MASTER_PRODUCT_TYPES.includes(fields.type) ? fields.type : "standard";
    if (Object.keys(data).length === 0) return { count: 0 };
    const result = await this.prisma.masterProduct.updateMany({ where: { id: { in: ids } }, data });
    return { count: result.count };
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
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]).map((c) => c.trim());
      const get = (name: string) => { const k = idx(name); return k >= 0 ? (cols[k] ?? "") : ""; };
      const rowNo = i + 1;
      const barcode = get("barcode");
      const name = get("name");
      if (!barcode) { errors.push({ row: rowNo, message: "Barcode is required" }); continue; }
      if (!name) { errors.push({ row: rowNo, message: "Name is required" }); continue; }
      const typeRaw = get("type").toLowerCase();
      rows.push({
        row: rowNo, barcode, name,
        brand: get("brand") || undefined,
        category: get("category") || undefined,
        unit: get("unit") || undefined,
        type: typeRaw && MASTER_PRODUCT_TYPES.includes(typeRaw) ? typeRaw : undefined,
        description: get("description") || undefined,
        imageUrl: get("imageurl") || undefined,
        tags: get("tags") || undefined,
      });
    }

    const action = duplicateAction === "merge" || duplicateAction === "skip" ? duplicateAction : undefined;
    const existing = await this.prisma.masterProduct.findMany({ select: { id: true, name: true, barcode: true } });
    const existingByBarcode = new Map<string, { id: string; name: string }>();
    for (const p of existing) existingByBarcode.set(canonicalBarcode(p.barcode), { id: p.id, name: p.name });

    const firstRowByBarcode = new Map<string, { row: number; name: string }>();
    const duplicates: { row: number; barcode: string; name: string; existingName: string; reason: "exists" | "file"; duplicateOfRow?: number }[] = [];
    for (const row of rows) {
      const key = canonicalBarcode(row.barcode);
      const ex = existingByBarcode.get(key);
      if (ex) {
        duplicates.push({ row: row.row, barcode: row.barcode, name: row.name, existingName: ex.name, reason: "exists" });
      } else if (firstRowByBarcode.has(key)) {
        const first = firstRowByBarcode.get(key)!;
        duplicates.push({ row: row.row, barcode: row.barcode, name: row.name, existingName: first.name, reason: "file", duplicateOfRow: first.row });
      } else {
        firstRowByBarcode.set(key, { row: row.row, name: row.name });
      }
    }

    if (!action) {
      return { preview: true, total: lines.length - 1, valid: rows.length, duplicates, errors, created: 0, updated: 0, skipped: 0 };
    }

    const report = { preview: false, total: lines.length - 1, created: 0, updated: 0, skipped: 0, duplicates, errors };
    const fieldData = (row: MasterImportRow) => {
      const data: any = { name: row.name };
      for (const key of ["brand", "category", "unit", "type", "description", "imageUrl", "tags"] as const) {
        if (row[key] !== undefined) data[key] = row[key];
      }
      return data;
    };

    for (const row of rows) {
      const key = canonicalBarcode(row.barcode);
      try {
        const ex = existingByBarcode.get(key);
        if (ex) {
          if (action === "skip") { report.skipped++; continue; }
          await this.prisma.masterProduct.update({ where: { id: ex.id }, data: fieldData(row) });
          report.updated++;
          continue;
        }
        const created = await this.prisma.masterProduct.create({
          data: { barcode: row.barcode, type: "standard", ...fieldData(row) },
        });
        report.created++;
        existingByBarcode.set(key, { id: created.id, name: created.name });
      } catch (err: any) {
        report.errors.push({ row: row.row, message: err?.message || "Failed to import product" });
      }
    }

    return report;
  }
}
