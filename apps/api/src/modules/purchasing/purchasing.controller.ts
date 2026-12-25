import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { PrismaService } from "../../common/prisma.service";
import { PurchasingService } from "./purchasing.service";
import { SupplierPortalService } from "../supplier-portal/supplier-portal.service";
import { CreatePurchaseOrderDto } from "./dto/create-po.dto";
import { CreateGoodsReceiptDto } from "./dto/create-receipt.dto";
import { CreateDirectReceiptDto } from "./dto/create-direct-receipt.dto";
import { CreateReturnDto } from "./dto/create-return.dto";
import { CreateCreditNoteDto, ApplyCreditNoteDto } from "./dto/create-credit-note.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Permissions(PERMISSIONS.CAN_MANAGE_PURCHASING)
@Controller()
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class PurchasingController {
  constructor(
    private purchasingService: PurchasingService,
    private portalService: SupplierPortalService,
    private prisma: PrismaService,
  ) {}

  // ─── Purchase Orders ──────────────────────────────────────

  @Get("purchase-orders")
  findAllPO(@Req() req: AuthenticatedRequest, @Query("status") status?: string) {
    return this.purchasingService.findAllPO(req.tenantId, status);
  }

  @Get("purchase-orders/:id")
  findOnePO(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.findOnePO(id, req.tenantId);
  }

  @Post("purchase-orders")
  createPO(@Body() body: CreatePurchaseOrderDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.createPO(req.tenantId, body, req.outletId);
  }

  @Put("purchase-orders/:id/status")
  updatePOStatus(
    @Param("id") id: string,
    @Body("status") status: string,
    @Req() req: AuthenticatedRequest
  ) {
    return this.purchasingService.updatePOStatus(id, req.tenantId, status);
  }

  @Post("purchase-orders/:id/submit")
  submitPO(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.submitPO(id, req.tenantId, req.outletId, req.user?.id);
  }

  @Post("purchase-orders/:id/approve")
  approvePO(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.approvePO(id, req.tenantId, req.user?.id);
  }

  @Post("purchase-orders/:id/reject")
  rejectPO(@Param("id") id: string, @Body("reason") reason: string | undefined, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.rejectPO(id, req.tenantId, reason);
  }

  @Post("purchase-orders/:id/return")
  returnPO(
    @Param("id") id: string,
    @Body() body: CreateReturnDto,
    @Req() req: AuthenticatedRequest
  ) {
    return this.purchasingService.returnPO(req.tenantId, id, body);
  }

  @Post("purchase-orders/:id/payment")
  recordPayment(
    @Param("id") id: string,
    @Body() body: { amount: number; method?: string; reference?: string },
    @Req() req: AuthenticatedRequest
  ) {
    return this.purchasingService.recordPayment(id, req.tenantId, body);
  }

  // ─── Supplier Returns ─────────────────────────────────────

  @Get("supplier-returns")
  findAllReturns(@Req() req: AuthenticatedRequest) {
    return this.purchasingService.findAllReturns(req.tenantId);
  }

  @Get("supplier-returns/:id")
  findOneReturn(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.findOneReturn(id, req.tenantId);
  }

  // ─── Goods Receipts ───────────────────────────────────────

  @Get("goods-receipts")
  findAllReceipts(@Req() req: AuthenticatedRequest) {
    return this.purchasingService.findAllReceipts(req.tenantId);
  }

  @Get("goods-receipts/:id")
  findOneReceipt(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.findOneReceipt(id, req.tenantId);
  }

  @Post("goods-receipts")
  createReceipt(@Body() body: CreateGoodsReceiptDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.createReceipt(req.tenantId, body, req.outletId);
  }

  @Post("goods-receipts/direct")
  createDirectReceipt(@Body() body: CreateDirectReceiptDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.createDirectReceipt(req.tenantId, body, req.outletId);
  }

  // ─── Credit Notes ─────────────────────────────────────────

  @Get("credit-notes")
  findAllCreditNotes(@Req() req: AuthenticatedRequest) {
    return this.purchasingService.findAllCreditNotes(req.tenantId);
  }

  @Get("credit-notes/:id")
  findOneCreditNote(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.findOneCreditNote(id, req.tenantId);
  }

  @Post("credit-notes")
  createCreditNote(@Body() body: CreateCreditNoteDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.createCreditNote(req.tenantId, body, req.outletId);
  }

  @Post("credit-notes/:id/apply")
  applyCreditNote(@Param("id") id: string, @Body() body: ApplyCreditNoteDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.applyCreditNote(id, req.tenantId, body);
  }

  @Post("credit-notes/:id/expire")
  expireCreditNote(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.expireCreditNote(id, req.tenantId);
  }

  // ─── Analytics ────────────────────────────────────────────

  @Get("purchasing/analytics")
  supplierAnalytics(@Req() req: AuthenticatedRequest) {
    return this.purchasingService.supplierAnalytics(req.tenantId);
  }

  // ─── Supplier Portal visibility (buyer side) ──────────────

  @Get("purchasing/expected-deliveries")
  expectedDeliveries(@Req() req: AuthenticatedRequest) {
    return this.prisma.supplierDelivery.findMany({
      where: { tenantId: req.tenantId, status: { in: ["confirmed", "shipped"] } },
      include: { supplier: { select: { id: true, name: true } }, purchaseOrder: { select: { poNumber: true } } },
      orderBy: { deliveryDate: "asc" },
    });
  }

  @Get("purchasing/supplier-invoices")
  supplierInvoices(@Req() req: AuthenticatedRequest) {
    return this.prisma.supplierInvoice.findMany({
      where: { tenantId: req.tenantId, status: "submitted" },
      include: { supplier: { select: { id: true, name: true } }, purchaseOrder: { select: { poNumber: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  @Get("purchase-orders/:id/messages")
  poMessages(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.prisma.supplierMessage.findMany({
      where: { tenantId: req.tenantId, purchaseOrderId: id },
      include: { attachments: true },
      orderBy: { createdAt: "asc" },
    });
  }

  @Post("purchase-orders/:id/messages")
  poReply(@Param("id") id: string, @Body() body: { body: string }, @Req() req: AuthenticatedRequest) {
    return this.prisma.supplierMessage.create({
      data: {
        tenantId: req.tenantId,
        purchaseOrderId: id,
        senderRole: "buyer",
        senderName: "Buyer",
        body: body.body,
      },
      include: { attachments: true },
    });
  }
}
