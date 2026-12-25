import {
  Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, Req, Res,
  UseInterceptors, UploadedFile, BadRequestException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { extname, join } from "path";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { FixedAssetsService } from "./fixed-assets.service";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Permissions(PERMISSIONS.CAN_MANAGE_ASSETS)
@Controller()
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class FixedAssetsController {
  constructor(private assetsService: FixedAssetsService) {}

  // ── Categories ──────────────────────────────────────────
  @Get("asset-categories")
  findAllCategories(@Req() req: AuthenticatedRequest) {
    return this.assetsService.findAllCategories(req.tenantId);
  }

  @Post("asset-categories")
  createCategory(@Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.assetsService.createCategory(req.tenantId, body);
  }

  @Put("asset-categories/:id")
  updateCategory(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.assetsService.updateCategory(id, req.tenantId, body);
  }

  @Delete("asset-categories/:id")
  deleteCategory(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.assetsService.deleteCategory(id, req.tenantId);
  }

  // ── Fixed Assets ────────────────────────────────────────
  @Get("fixed-assets")
  findAll(
    @Req() req: AuthenticatedRequest,
    @Query("search") search?: string,
    @Query("status") status?: string,
    @Query("categoryId") categoryId?: string,
  ) {
    return this.assetsService.findAll(req.tenantId, search, status, categoryId);
  }

  @Get("fixed-assets/dashboard")
  dashboard(@Req() req: AuthenticatedRequest) {
    return this.assetsService.dashboard(req.tenantId);
  }

  @Get("fixed-assets/:id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.assetsService.findOne(id, req.tenantId);
  }

  @Post("fixed-assets")
  create(@Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.assetsService.create(req.tenantId, body, req.outletId);
  }

  @Put("fixed-assets/:id")
  update(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.assetsService.update(id, req.tenantId, body);
  }

  @Delete("fixed-assets/:id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.assetsService.remove(id, req.tenantId);
  }

  // ── Documents ───────────────────────────────────────────
  @Post("fixed-assets/:id/documents")
  @UseInterceptors(FileInterceptor("file", {
    storage: diskStorage({
      destination: join(__dirname, "..", "..", "..", "public", "uploads", "asset-documents"),
      filename: (_req, file, cb) => {
        const name = `asset-${Date.now()}${extname(file.originalname)}`;
        cb(null, name);
      },
    }),
    limits: { fileSize: 10 * 1024 * 1024 },
  }))
  async uploadDocument(
    @Param("id") id: string,
    @Req() req: AuthenticatedRequest,
    @UploadedFile() file: Express.Multer.File,
    @Query("type") documentType?: string,
  ) {
    if (!file) throw new BadRequestException("File is required");
    const fileUrl = `/uploads/asset-documents/${file.filename}`;
    return this.assetsService.addDocument(id, req.tenantId, {
      fileName: file.originalname,
      fileUrl,
      documentType: documentType || "photo",
    });
  }

  @Delete("fixed-assets/:assetId/documents/:id")
  removeDocument(@Param("assetId") assetId: string, @Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.assetsService.removeDocument(id, assetId, req.tenantId);
  }

  // ── Depreciation ────────────────────────────────────────
  @Post("fixed-assets/:id/depreciate")
  depreciate(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.assetsService.depreciate(id, req.tenantId);
  }

  @Post("fixed-assets/batch-depreciate")
  batchDepreciate(@Req() req: AuthenticatedRequest) {
    return this.assetsService.batchDepreciate(req.tenantId);
  }

  // ── Capital Allowance ───────────────────────────────────
  @Post("fixed-assets/:id/allowance")
  generateAllowance(@Param("id") id: string, @Body("taxYear") taxYear: number, @Req() req: AuthenticatedRequest) {
    return this.assetsService.generateCapitalAllowance(id, req.tenantId, taxYear || new Date().getFullYear());
  }

  @Post("fixed-assets/batch-allowance")
  batchGenerateAllowance(@Body("taxYear") taxYear: number, @Req() req: AuthenticatedRequest) {
    return this.assetsService.batchGenerateAllowance(req.tenantId, taxYear || new Date().getFullYear());
  }

  @Get("fixed-assets/next-tax-year")
  getNextTaxYear(@Req() req: AuthenticatedRequest) {
    return this.assetsService.getNextTaxYear(req.tenantId);
  }

  // ── Disposal ────────────────────────────────────────────
  @Post("fixed-assets/:id/dispose")
  dispose(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.assetsService.dispose(id, req.tenantId, body);
  }

  // ── Transfers ───────────────────────────────────────────
  @Post("fixed-assets/:id/transfers")
  addTransfer(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.assetsService.addTransfer(id, req.tenantId, body);
  }

  // ── Maintenance ─────────────────────────────────────────
  @Post("fixed-assets/:id/maintenance")
  addMaintenance(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.assetsService.addMaintenance(id, req.tenantId, body);
  }

  // ── Export ─────────────────────────────────────────────
  @Get("fixed-assets/export/csv")
  async exportCSV(@Req() req: AuthenticatedRequest, @Query("status") status?: string, @Res() res?: any) {
    const csv = await this.assetsService.exportCSV(req.tenantId, status);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="asset-register-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csv);
  }

  @Get("fixed-assets/export/xlsx")
  async exportXlsx(@Req() req: AuthenticatedRequest, @Query("status") status?: string, @Res() res?: any) {
    const buffer = await this.assetsService.exportXlsx(req.tenantId, status);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="asset-register-${new Date().toISOString().slice(0, 10)}.xlsx"`);
    res.send(buffer);
  }
}
