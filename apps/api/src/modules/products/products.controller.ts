import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { extname, join } from "path";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { ProductsService } from "./products.service";
import { CreateProductDto } from "./dto/create-product.dto";
import { UpdateProductDto } from "./dto/update-product.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

/** Minimal CSV line parser supporting quoted fields (e.g. names containing commas). */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur); cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

@Controller("products")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class ProductsController {
  constructor(private productsService: ProductsService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.productsService.findAll(req.tenantId, req.outletId);
  }

  @Get("paginated")
  findAllPaginated(
    @Req() req: AuthenticatedRequest,
    @Query("search") search?: string,
    @Query("skip") skip?: string,
    @Query("take") take?: string,
  ) {
    return this.productsService.findAllPaginated(req.tenantId, search, skip ? parseInt(skip, 10) : undefined, take ? parseInt(take, 10) : undefined, req.outletId);
  }

  @Get(":id/stats")
  getStats(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.productsService.getStats(id, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post("batch-archive")
  batchArchive(@Body("ids") ids: string[], @Req() req: AuthenticatedRequest) {
    return this.productsService.batchArchive(req.tenantId, ids);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post("batch-delete")
  batchDelete(@Body("ids") ids: string[], @Req() req: AuthenticatedRequest) {
    return this.productsService.batchDelete(req.tenantId, ids);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post("batch-generate-barcodes")
  batchGenerateBarcodes(@Req() req: AuthenticatedRequest) {
    return this.productsService.batchGenerateBarcodes(req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post("batch-generate-skus")
  batchGenerateSkus(@Req() req: AuthenticatedRequest) {
    return this.productsService.batchGenerateSkus(req.tenantId);
  }

  @Get("check-barcode")
  checkBarcode(@Req() req: AuthenticatedRequest, @Query("barcode") barcode?: string, @Query("excludeId") excludeId?: string) {
    return this.productsService.checkBarcode(req.tenantId, barcode, excludeId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post(":id/generate-barcode")
  generateBarcode(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.productsService.generateBarcode(id, req.tenantId);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.productsService.findOne(id, req.tenantId, req.outletId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post()
  create(@Body() body: CreateProductDto, @Req() req: AuthenticatedRequest) {
    return this.productsService.create(req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_EDIT_PRICE)
  @Put(":id")
  update(
    @Param("id") id: string,
    @Body() body: UpdateProductDto,
    @Req() req: AuthenticatedRequest
  ) {
    return this.productsService.update(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post(":id/upload-image")
  @UseInterceptors(FileInterceptor("file", {
    storage: diskStorage({
      destination: join(__dirname, "..", "..", "..", "public", "uploads", "products"),
      filename: (_req, file, cb) => {
        const name = `product-${Date.now()}${extname(file.originalname)}`;
        cb(null, name);
      },
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!file.mimetype.match(/^image\//)) { cb(new BadRequestException("Only image files allowed"), false); return; }
      cb(null, true);
    },
  }))
  async uploadImage(@Param("id") id: string, @Req() req: AuthenticatedRequest, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException("File is required");
    const imageUrl = `/uploads/products/${file.filename}`;
    return this.productsService.update(id, req.tenantId, { image: imageUrl } as any);
  }

  // ── Product Units ──────────────────────────────────────
  @Get(":id/units")
  getUnits(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.productsService.getUnits(id, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post(":id/units")
  addUnit(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.productsService.addUnit(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Put(":id/units/:unitId")
  updateUnit(@Param("id") id: string, @Param("unitId") unitId: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.productsService.updateUnit(id, unitId, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Delete(":id/units/:unitId")
  deleteUnit(@Param("id") id: string, @Param("unitId") unitId: string, @Req() req: AuthenticatedRequest) {
    return this.productsService.deleteUnit(id, unitId, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.productsService.remove(id, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post("import")
  @UseInterceptors(FileInterceptor("file"))
  async import(
    @Req() req: AuthenticatedRequest,
    @UploadedFile() file: Express.Multer.File,
    @Query("duplicateAction") duplicateAction?: string,
  ) {
    if (!file) throw new BadRequestException("CSV file is required");
    const content = file.buffer.toString("utf-8").replace(/^\uFEFF/, "");
    const lines = content.split(/\r?\n/).map((l) => l.trim()).filter((l) => l);
    if (lines.length < 2) throw new BadRequestException("CSV must have a header row and at least one data row");

    const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
    const required = ["name"];
    for (const r of required) {
      if (!headers.includes(r)) throw new BadRequestException(`Missing required column: ${r}`);
    }

    const nameIdx = headers.indexOf("name");
    const skuIdx = headers.indexOf("sku");
    const barcodeIdx = headers.indexOf("barcode");
    const descIdx = headers.indexOf("description");
    const priceIdx = headers.indexOf("sellingprice");
    const costIdx = headers.indexOf("costprice");
    const catIdx = headers.indexOf("category");
    const stockIdx = headers.indexOf("stock");
    const trackIdx = headers.indexOf("trackstock");
    const taxIdx = headers.indexOf("istaxable");

    const rows: {
      row: number; name: string; sku?: string; barcode?: string; description?: string;
      sellingPrice?: number; costPrice?: number; categoryName?: string; stock?: number;
      trackStock?: boolean; isTaxable?: boolean;
    }[] = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]).map((c) => c.trim());
      const row: (typeof rows)[number] = { row: i + 1, name: cols[nameIdx] || "" };
      if (skuIdx >= 0 && cols[skuIdx]) row.sku = cols[skuIdx];
      if (barcodeIdx >= 0 && cols[barcodeIdx]) row.barcode = cols[barcodeIdx];
      if (descIdx >= 0 && cols[descIdx]) row.description = cols[descIdx];
      if (priceIdx >= 0 && cols[priceIdx] !== "" && cols[priceIdx] !== undefined) row.sellingPrice = parseFloat(cols[priceIdx]) || 0;
      if (costIdx >= 0 && cols[costIdx] !== "" && cols[costIdx] !== undefined) row.costPrice = parseFloat(cols[costIdx]) || 0;
      if (catIdx >= 0 && cols[catIdx]) row.categoryName = cols[catIdx];
      if (stockIdx >= 0 && cols[stockIdx] !== "" && cols[stockIdx] !== undefined) row.stock = parseInt(cols[stockIdx], 10) || 0;
      if (trackIdx >= 0 && cols[trackIdx]) row.trackStock = cols[trackIdx].toLowerCase() === "yes" || cols[trackIdx] === "1";
      if (taxIdx >= 0 && cols[taxIdx]) row.isTaxable = cols[taxIdx].toLowerCase() !== "no" && cols[taxIdx] !== "0";
      rows.push(row);
    }

    return this.productsService.importRows(req.tenantId, rows, duplicateAction);
  }
}
