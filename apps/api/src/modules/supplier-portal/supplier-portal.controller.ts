import {
  Controller, Get, Post, Put, Body, Param, Query, Req, UseGuards, Res, UploadedFile, UseInterceptors, BadRequestException, NotFoundException,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { FileInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { extname, join, basename } from "path";
import { existsSync, mkdirSync } from "fs";
import { randomUUID } from "crypto";
import { Response } from "express";
import { SupplierPortalGuard } from "./supplier-portal.guard";
import { SupplierPortalService } from "./supplier-portal.service";
import { PrismaService } from "../../common/prisma.service";

const PRIVATE_PAYMENT_SLIP_DIR = join(__dirname, "..", "..", "..", "uploads-private", "payment-slips");
const PORTAL_UPLOAD_DIR = join(__dirname, "..", "..", "..", "public", "uploads", "supplier-portal");

@Controller("portal")
@UseGuards(AuthGuard("supplier-jwt"), SupplierPortalGuard)
export class SupplierPortalController {
  constructor(
    private portalService: SupplierPortalService,
    private prisma: PrismaService,
  ) {}

  @Get("me")
  me(@Req() req: any) {
    return this.portalService.me(req.tenantId, req.supplierId, req.supplierUserId);
  }

  @Get("dashboard")
  dashboard(@Req() req: any) {
    return this.portalService.dashboard(req.tenantId, req.supplierId);
  }

  @Get("orders")
  orders(@Req() req: any, @Query("status") status?: string) {
    return this.portalService.orders(req.tenantId, req.supplierId, status);
  }

  @Get("orders/:id")
  orderDetail(@Req() req: any, @Param("id") id: string) {
    return this.portalService.orderDetail(req.tenantId, req.supplierId, id);
  }

  @Post("orders/:id/acknowledge")
  acknowledge(@Req() req: any, @Param("id") id: string) {
    return this.portalService.acknowledgePO(req.tenantId, req.supplierId, id);
  }

  @Post("orders/:id/accept")
  accept(@Req() req: any, @Param("id") id: string, @Body() body: { note?: string }) {
    return this.portalService.acceptPO(req.tenantId, req.supplierId, id, body?.note);
  }

  @Post("orders/:id/reject")
  reject(@Req() req: any, @Param("id") id: string, @Body() body: { reason?: string }) {
    return this.portalService.rejectPO(req.tenantId, req.supplierId, id, body?.reason);
  }

  @Post("orders/:id/request-changes")
  requestChanges(@Req() req: any, @Param("id") id: string, @Body() body: { note?: string }) {
    return this.portalService.requestChangesPO(req.tenantId, req.supplierId, id, body?.note);
  }

  @Get("deliveries")
  deliveries(@Req() req: any) {
    return this.portalService.deliveries(req.tenantId, req.supplierId);
  }

  @Post("deliveries")
  confirmDelivery(@Req() req: any, @Body() body: any) {
    return this.portalService.confirmDelivery(req.tenantId, req.supplierId, body);
  }

  @Put("deliveries/:id")
  updateDelivery(@Req() req: any, @Param("id") id: string, @Body() body: any) {
    return this.portalService.updateDelivery(req.tenantId, req.supplierId, id, body);
  }

  @Post("deliveries/:id/ship")
  ship(@Req() req: any, @Param("id") id: string, @Body() body: any) {
    return this.portalService.shipDelivery(req.tenantId, req.supplierId, id, body);
  }

  @Post("deliveries/:id/delivered")
  delivered(@Req() req: any, @Param("id") id: string) {
    return this.portalService.markDelivered(req.tenantId, req.supplierId, id);
  }

  @Get("invoices")
  invoices(@Req() req: any) {
    return this.portalService.invoices(req.tenantId, req.supplierId);
  }

  @Post("invoices")
  submitInvoice(@Req() req: any, @Body() body: any) {
    return this.portalService.submitInvoice(req.tenantId, req.supplierId, body);
  }

  @Get("messages")
  messages(@Req() req: any, @Query("purchaseOrderId") poId?: string) {
    return this.portalService.messages(req.tenantId, req.supplierId, poId);
  }

  @Post("messages")
  postMessage(@Req() req: any, @Body() body: { purchaseOrderId: string; body: string; attachments?: { filename: string; fileUrl: string }[] }) {
    return this.portalService.postMessage(req.tenantId, req.supplierId, req.supplierUserId, body);
  }

  @Post("upload")
  @UseInterceptors(FileInterceptor("file", {
    storage: diskStorage({
      destination: (_req, _file, cb) => {
        if (!existsSync(PORTAL_UPLOAD_DIR)) mkdirSync(PORTAL_UPLOAD_DIR, { recursive: true });
        cb(null, PORTAL_UPLOAD_DIR);
      },
      filename: (_req, file, cb) => {
        const safeExt = extname(file.originalname || "").slice(0, 12).replace(/[^.a-zA-Z0-9]/g, "") || ".bin";
        cb(null, `supplier-${Date.now()}-${randomUUID().slice(0, 8)}${safeExt}`);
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
  upload(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException("File is required");
    return { fileUrl: `/uploads/supplier-portal/${file.filename}`, originalName: file.originalname };
  }

  /** Supplier can download slips only for their own purchase orders. */
  @Get("payments/:id/slip")
  async paymentSlip(@Req() req: any, @Param("id") id: string, @Res() res: Response) {
    const payment = await this.prisma.purchaseOrderPayment.findFirst({
      where: { id, tenantId: req.tenantId, purchaseOrder: { supplierId: req.supplierId } },
    });
    if (!payment) throw new NotFoundException("Payment not found");
    if (!payment.slipUrl) throw new NotFoundException("No payment slip attached");
    const filePath = join(PRIVATE_PAYMENT_SLIP_DIR, basename(payment.slipUrl));
    if (!existsSync(filePath)) throw new NotFoundException("Payment slip file not found");
    res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(payment.slipOriginalName || basename(filePath))}"`);
    return res.sendFile(filePath);
  }

  @Get("performance")
  performance(@Req() req: any) {
    return this.portalService.performance(req.tenantId, req.supplierId);
  }

  @Get("risk-notifications")
  riskNotifications(@Req() req: any) {
    return this.portalService.riskNotifications(req.tenantId, req.supplierId);
  }
}
