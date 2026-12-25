import { Controller, Get, Post, Body, Param, Query, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { SupplierPortalGuard } from "./supplier-portal.guard";
import { SupplierPortalService } from "./supplier-portal.service";

@Controller("portal")
@UseGuards(AuthGuard("supplier-jwt"), SupplierPortalGuard)
export class SupplierPortalController {
  constructor(private portalService: SupplierPortalService) {}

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
  confirmDelivery(@Req() req: any, @Body() body: { purchaseOrderId: string; deliveryDate?: string; note?: string }) {
    return this.portalService.confirmDelivery(req.tenantId, req.supplierId, body);
  }

  @Post("deliveries/:id/ship")
  ship(@Req() req: any, @Param("id") id: string) {
    return this.portalService.shipDelivery(req.tenantId, req.supplierId, id);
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
  submitInvoice(@Req() req: any, @Body() body: { purchaseOrderId: string; invoiceNumber: string; invoiceDate?: string; amount: number; notes?: string; fileUrl?: string }) {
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

  @Get("performance")
  performance(@Req() req: any) {
    return this.portalService.performance(req.tenantId, req.supplierId);
  }

  @Get("risk-notifications")
  riskNotifications(@Req() req: any) {
    return this.portalService.riskNotifications(req.tenantId, req.supplierId);
  }
}