import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  UseGuards,
  Req,
  Res,
  Query,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { extname, join } from "path";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { SalesService } from "./sales.service";
import { CreateSaleDto } from "./dto/create-sale.dto";
import { RefundSaleDto } from "./dto/refund-sale.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller("sales")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class SalesController {
  constructor(private salesService: SalesService) {}

  @Get()
  findAll(
    @Req() req: AuthenticatedRequest,
    @Query("status") status?: string,
    @Query("from") from?: string,
    @Query("to") to?: string
  ) {
    return this.salesService.findAll(req.tenantId, req.outletId, status, from, to);
  }

  @Get("paginated")
  findAllPaginated(
    @Req() req: AuthenticatedRequest,
    @Query("status") status?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("skip") skip?: string,
    @Query("take") take?: string,
  ) {
    return this.salesService.findAllPaginated(req.tenantId, req.outletId, status, from, to, skip ? parseInt(skip, 10) : undefined, take ? parseInt(take, 10) : undefined);
  }

  @Get("dashboard")
  getDashboard(@Req() req: AuthenticatedRequest) {
    return this.salesService.getDashboardStats(req.tenantId, req.outletId);
  }

  @Get("by-user")
  getSalesByUser(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string
  ) {
    return this.salesService.getSalesByUser(req.tenantId, req.outletId, startDate, endDate);
  }

  @Get("top-products")
  getTopProducts(@Req() req: AuthenticatedRequest) {
    return this.salesService.getTopProducts(req.tenantId, req.outletId);
  }

  @Get("report")
  getSalesReport(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string
  ) {
    return this.salesService.getSalesReport(req.tenantId, req.outletId, startDate, endDate);
  }

  @Get("floor-seat-report")
  getFloorSeatReport(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string
  ) {
    return this.salesService.getFloorSeatReport(req.tenantId, req.outletId, startDate, endDate);
  }

  @Get("gst-report")
  getGSTReport(
    @Req() req: AuthenticatedRequest,
    @Query("from") from?: string,
    @Query("to") to?: string
  ) {
    return this.salesService.getGSTReport(req.tenantId, req.outletId, from, to);
  }

  @Get("gst-report/export/xlsx")
  async exportGSTReportXlsx(
    @Req() req: AuthenticatedRequest,
    @Res() res: any,
    @Query("from") from?: string,
    @Query("to") to?: string
  ) {
    const buffer = await this.salesService.exportGSTReportXlsx(req.tenantId, req.outletId, from, to);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="gst-report-${from || "start"}-${to || "end"}.xlsx"`);
    res.send(buffer);
  }

  @Get("report/export/xlsx")
  async exportSalesReportXlsx(
    @Req() req: AuthenticatedRequest,
    @Res() res: any,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string
  ) {
    const buffer = await this.salesService.exportSalesReportXlsx(req.tenantId, req.outletId, startDate, endDate);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="sales-report-${startDate || "start"}-${endDate || "end"}.xlsx"`);
    res.send(buffer);
  }

  @Get("tax-summary")
  getTaxSummary(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string
  ) {
    return this.salesService.getTaxSummary(req.tenantId, req.outletId, startDate, endDate);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.salesService.findOne(id, req.tenantId);
  }

  @Post()
  create(@Body() body: CreateSaleDto, @Req() req: AuthenticatedRequest) {
    return this.salesService.create(req.tenantId, req.user.id, body, req.outletId);
  }

  @Post(":id/refund")
  @Permissions(PERMISSIONS.CAN_REFUND)
  refund(
    @Param("id") id: string,
    @Body() body: RefundSaleDto,
    @Req() req: AuthenticatedRequest
  ) {
    return this.salesService.refund(req.tenantId, id, body);
  }

  @Post(":id/void")
  @Permissions(PERMISSIONS.CAN_VOID)
  voidSale(
    @Param("id") id: string,
    @Body() body: RefundSaleDto,
    @Req() req: AuthenticatedRequest
  ) {
    return this.salesService.voidSale(req.tenantId, id, body.reason);
  }

  @Put(":id/complete")
  completeHeldSale(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.salesService.completeHeldSale(id, req.tenantId, body);
  }

  @Put(":id/held")
  updateHeldSale(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.salesService.updateHeldSale(id, req.tenantId, body);
  }

  @Delete(":id")
  deleteHeldSale(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.salesService.deleteHeldSale(id, req.tenantId);
  }

  @Post(":id/upload-proof")
  @UseInterceptors(FileInterceptor("file", {
    storage: diskStorage({
      destination: join(__dirname, "..", "..", "..", "public", "uploads", "payments"),
      filename: (_req, file, cb) => {
        const name = `payment-${Date.now()}${extname(file.originalname)}`;
        cb(null, name);
      },
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
  }))
  async uploadProof(@Param("id") id: string, @Req() req: AuthenticatedRequest, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException("File is required");
    const proofUrl = `/uploads/payments/${file.filename}`;
    return this.salesService.updateVerification(req.tenantId, id, { proofImage: proofUrl });
  }

  @Post(":id/verify")
  @Permissions(PERMISSIONS.CAN_VERIFY_PAYMENTS)
  verify(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.salesService.updateVerification(req.tenantId, id, {
      verificationStatus: "verified",
      verifiedBy: req.user.id,
      verifiedAt: new Date(),
    });
  }

  @Post(":id/reject")
  @Permissions(PERMISSIONS.CAN_VERIFY_PAYMENTS)
  reject(@Param("id") id: string, @Body("reason") reason: string, @Req() req: AuthenticatedRequest) {
    return this.salesService.updateVerification(req.tenantId, id, {
      verificationStatus: "rejected",
      verifiedBy: req.user.id,
      verifiedAt: new Date(),
      note: reason ? `Rejected: ${reason}` : undefined,
    });
  }
}
