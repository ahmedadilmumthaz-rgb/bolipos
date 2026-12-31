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
  Res,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { extname, join, basename } from "path";
import { existsSync, mkdirSync } from "fs";
import { randomUUID } from "crypto";
import { AuthGuard } from "@nestjs/passport";
import { Response } from "express";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { PrismaService } from "../../common/prisma.service";
import { PurchasingService } from "./purchasing.service";
import { CreatePurchaseOrderDto } from "./dto/create-po.dto";
import { CreateGoodsReceiptDto } from "./dto/create-receipt.dto";
import { CreateDirectReceiptDto } from "./dto/create-direct-receipt.dto";
import { CreateReturnDto } from "./dto/create-return.dto";
import { CreateCreditNoteDto, ApplyCreditNoteDto } from "./dto/create-credit-note.dto";
import { RecordPaymentDto, ReviewInvoiceDto } from "./dto/payment.dto";
import { CreateShipmentDto, UpdateShipmentDto } from "./dto/shipment.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

const PUBLIC_PURCHASING_UPLOAD_DIR = join(__dirname, "..", "..", "..", "public", "uploads", "purchasing");
export const PRIVATE_PAYMENT_SLIP_DIR = join(__dirname, "..", "..", "..", "uploads-private", "payment-slips");

@Permissions(PERMISSIONS.CAN_MANAGE_PURCHASING)
@Controller()
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class PurchasingController {
  constructor(
    private purchasingService: PurchasingService,
    private prisma: PrismaService,
  ) {}

  private makeUploadDir(dir: string) {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    return dir;
  }

  // ─── Purchase Orders ─────────────────────────────────────────────────────

  @Get("purchase-orders")
  findAllPO(@Req() req: AuthenticatedRequest, @Query("status") status?: string) {
    return this.purchasingService.findAllPO(req.tenantId, status);
  }

  @Get("purchase-orders/:id")
  findOnePO(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.findOnePO(id, req.tenantId);
  }

  @Get("purchase-orders/:id/reconciliation")
  reconcilePO(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.reconcilePO(id, req.tenantId);
  }

  @Get("purchase-orders/:id/payments")
  findPOMayments(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.findPayments(req.tenantId, id);
  }

  @Post("purchase-orders")
  createPO(@Body() body: CreatePurchaseOrderDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.createPO(req.tenantId, body, req.outletId, req.user?.id);
  }

  @Put("purchase-orders/:id")
  updatePO(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.updatePO(id, req.tenantId, body, req.user?.id);
  }

  @Put("purchase-orders/:id/status")
  updatePOStatus(@Param("id") id: string, @Body("status") status: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.updatePOStatus(id, req.tenantId, status, req.user?.id);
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
    return this.purchasingService.rejectPO(id, req.tenantId, reason, req.user?.id);
  }

  @Post("purchase-orders/:id/close")
  closePO(@Param("id") id: string, @Body("reason") reason: string | undefined, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.closePOWithOutstanding(id, req.tenantId, reason, req.user?.id);
  }

  @Post("purchase-orders/:id/return")
  returnPO(@Param("id") id: string, @Body() body: CreateReturnDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.returnPO(req.tenantId, id, body, req.user?.id, req.outletId);
  }

  @Post("purchase-orders/:id/payment")
  recordPayment(@Param("id") id: string, @Body() body: RecordPaymentDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.recordPayment(id, req.tenantId, body, req.user?.id, req.outletId);
  }

  // ─── Payments & uploads ──────────────────────────────────────────────────

  @Get("purchasing/payments")
  findPayments(@Req() req: AuthenticatedRequest, @Query("purchaseOrderId") purchaseOrderId?: string) {
    return this.purchasingService.findPayments(req.tenantId, purchaseOrderId);
  }

  @Post("purchasing/upload")
  @UseInterceptors(FileInterceptor("file", {
    storage: diskStorage({
      destination: (_req, _file, cb) => {
        const type = String((_req.query?.type || "purchasing")).toLowerCase();
        const dir = type === "payment-slip"
          ? PurchasingController.privateSlipDir()
          : PurchasingController.publicUploadDir();
        if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
        cb(null, dir);
      },
      filename: (_req, file, cb) => {
        const safeExt = extname(file.originalname || "").slice(0, 12).replace(/[^.a-zA-Z0-9]/g, "") || ".bin";
        cb(null, `purchase-${Date.now()}-${randomUUID().slice(0, 8)}${safeExt}`);
      },
    }),
    limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (!/^(image\/|application\/pdf|application\/octet-stream)/i.test(file.mimetype || "")) {
        cb(new BadRequestException("Only images or PDF files are allowed"), false);
        return;
      }
      cb(null, true);
    },
  }))
  uploadPurchasingFile(@UploadedFile() file: Express.Multer.File, @Query("type") type?: string, @Req() req?: AuthenticatedRequest) {
    if (!file) throw new BadRequestException("File is required");
    const isPrivate = (type || "").toLowerCase() === "payment-slip";
    return {
      url: isPrivate ? file.filename : `/uploads/purchasing/${file.filename}`,
      originalName: file.originalname,
      private: isPrivate,
    };
  }

  private static privateSlipDir() {
    return PRIVATE_PAYMENT_SLIP_DIR;
  }
  private static publicUploadDir() {
    return PUBLIC_PURCHASING_UPLOAD_DIR;
  }

  @Get("purchasing/payments/:id/slip")
  async downloadPaymentSlip(@Param("id") id: string, @Req() req: AuthenticatedRequest, @Res() res: Response) {
    const payment = await this.prisma.purchaseOrderPayment.findFirst({ where: { id, tenantId: req.tenantId } });
    if (!payment) throw new NotFoundException("Payment not found");
    if (!payment.slipUrl) throw new NotFoundException("No payment slip attached");
    const filePath = join(PurchasingController.privateSlipDir(), basename(payment.slipUrl));
    if (!existsSync(filePath)) throw new NotFoundException("Payment slip file not found");
    res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(payment.slipOriginalName || basename(filePath))}"`);
    return res.sendFile(filePath);
  }

  // ─── Supplier Returns / Credit Notes ─────────────────────────────────────

  @Get("supplier-returns")
  findAllReturns(@Req() req: AuthenticatedRequest) {
    return this.purchasingService.findAllReturns(req.tenantId);
  }

  @Get("supplier-returns/:id")
  findOneReturn(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.findOneReturn(id, req.tenantId);
  }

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
    return this.purchasingService.createCreditNote(req.tenantId, body, req.outletId, req.user?.id);
  }

  @Post("credit-notes/:id/apply")
  applyCreditNote(@Param("id") id: string, @Body() body: ApplyCreditNoteDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.applyCreditNote(id, req.tenantId, body);
  }

  @Post("credit-notes/:id/expire")
  expireCreditNote(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.expireCreditNote(id, req.tenantId);
  }

  // ─── Goods Receipts & Costing ────────────────────────────────────────────

  @Get("goods-receipts")
  findAllReceipts(@Req() req: AuthenticatedRequest) {
    return this.purchasingService.findAllReceipts(req.tenantId);
  }

  @Get("goods-receipts/:id")
  findOneReceipt(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.findOneReceipt(id, req.tenantId);
  }

  @Post("goods-receipts/preview")
  previewReceipt(@Body() body: CreateGoodsReceiptDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.previewReceipt(req.tenantId, body, req.outletId);
  }

  @Post("goods-receipts/confirm")
  confirmReceipt(@Body() body: CreateGoodsReceiptDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.confirmReceipt(req.tenantId, body, req.outletId, req.user?.id);
  }

  @Post("goods-receipts")
  createReceipt(@Body() body: CreateGoodsReceiptDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.createReceipt(req.tenantId, body, req.outletId, req.user?.id);
  }

  @Post("goods-receipts/direct")
  createDirectReceipt(@Body() body: CreateDirectReceiptDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.createDirectReceipt(req.tenantId, body, req.outletId, req.user?.id);
  }

  @Post("goods-receipts/:id/return")
  returnFromReceipt(@Param("id") id: string, @Body() body: CreateReturnDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.returnPO(req.tenantId, "", { ...body, goodsReceiptId: id }, req.user?.id, req.outletId);
  }

  // ─── Shipments ───────────────────────────────────────────────────────────

  @Get("purchasing/shipments")
  findShipments(@Req() req: AuthenticatedRequest, @Query("purchaseOrderId") purchaseOrderId?: string) {
    return this.purchasingService.findShipments(req.tenantId, purchaseOrderId);
  }

  @Post("purchasing/shipments")
  createShipment(@Body() body: CreateShipmentDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.createShipment(req.tenantId, body, req.outletId, req.user?.id);
  }

  @Put("purchasing/shipments/:id")
  updateShipment(@Param("id") id: string, @Body() body: UpdateShipmentDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.updateShipment(id, req.tenantId, body, req.user?.id);
  }

  @Post("purchasing/shipments/:id/arrived")
  markShipmentArrived(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.markShipmentArrivedHarbour(id, req.tenantId, req.user?.id);
  }

  @Post("purchasing/shipments/:id/collect")
  confirmShipmentCollection(@Param("id") id: string, @Body("notes") notes: string | undefined, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.confirmShipmentCollection(id, req.tenantId, req.user?.id, notes);
  }

  @Get("purchasing/expected-deliveries")
  async expectedDeliveries(@Req() req: AuthenticatedRequest) {
    const shipments = await this.purchasingService.findShipments(req.tenantId);
    return shipments.filter((s) => ["draft", "loading_arranged", "confirmed", "shipped", "arrived_harbour", "collected", "partially_received"].includes(s.status));
  }

  // ─── Supplier invoices (buyer review) ────────────────────────────────────

  @Get("purchasing/supplier-invoices")
  supplierInvoices(@Req() req: AuthenticatedRequest, @Query("status") status?: string) {
    return this.purchasingService.findAllSupplierInvoices(req.tenantId, status);
  }

  @Put("purchasing/supplier-invoices/:id/approve")
  approveSupplierInvoice(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.approveSupplierInvoice(id, req.tenantId, req.user?.id);
  }

  @Put("purchasing/supplier-invoices/:id/reject")
  rejectSupplierInvoice(@Param("id") id: string, @Body() body: ReviewInvoiceDto, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.rejectSupplierInvoice(id, req.tenantId, body?.reason, req.user?.id);
  }

  // ─── Discrepancies, Dashboard, Analytics ─────────────────────────────────

  @Get("purchasing/discrepancies")
  findDiscrepancies(@Req() req: AuthenticatedRequest, @Query("status") status?: string) {
    return this.purchasingService.findDiscrepancies(req.tenantId, status);
  }

  @Put("purchasing/discrepancies/:id")
  updateDiscrepancy(@Param("id") id: string, @Body() body: { status?: string; resolutionNotes?: string }, @Req() req: AuthenticatedRequest) {
    return this.purchasingService.updateDiscrepancy(id, req.tenantId, body);
  }

  @Get("purchasing/dashboard")
  dashboard(@Req() req: AuthenticatedRequest) {
    return this.purchasingService.dashboard(req.tenantId);
  }

  @Get("purchasing/analytics")
  supplierAnalytics(@Req() req: AuthenticatedRequest) {
    return this.purchasingService.supplierAnalytics(req.tenantId);
  }

  // ─── PO messages ─────────────────────────────────────────────────────────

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
