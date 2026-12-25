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
  async import(@Req() req: AuthenticatedRequest, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException("CSV file is required");
    const content = file.buffer.toString("utf-8");
    const lines = content.split("\n").map((l) => l.trim()).filter((l) => l);
    if (lines.length < 2) throw new BadRequestException("CSV must have a header row and at least one data row");

    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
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

    let created = 0;
    const errors: { row: number; message: string }[] = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",").map((c) => c.trim());
      const name = cols[nameIdx] || "";
      if (!name) { errors.push({ row: i + 1, message: "Name is required" }); continue; }
      try {
        const dto: any = { name };
        if (skuIdx >= 0 && cols[skuIdx]) dto.sku = cols[skuIdx];
        if (barcodeIdx >= 0 && cols[barcodeIdx]) dto.barcode = cols[barcodeIdx];
        if (descIdx >= 0 && cols[descIdx]) dto.description = cols[descIdx];
        if (priceIdx >= 0 && cols[priceIdx]) dto.sellingPrice = parseFloat(cols[priceIdx]) || 0;
        if (costIdx >= 0 && cols[costIdx]) dto.costPrice = parseFloat(cols[costIdx]) || 0;
        if (catIdx >= 0 && cols[catIdx]) dto.categoryName = cols[catIdx];
        if (stockIdx >= 0 && cols[stockIdx]) dto.stock = parseInt(cols[stockIdx]) || 0;
        if (trackIdx >= 0 && cols[trackIdx]) dto.trackStock = cols[trackIdx].toLowerCase() === "yes" || cols[trackIdx] === "1";
        if (taxIdx >= 0 && cols[taxIdx]) dto.isTaxable = cols[taxIdx].toLowerCase() !== "no" && cols[taxIdx] !== "0";
        await this.productsService.create(req.tenantId, dto);
        created++;
      } catch (err: any) {
        errors.push({ row: i + 1, message: err.message || "Failed to create product" });
      }
    }

    return { created, errors, total: lines.length - 1 };
  }
}
