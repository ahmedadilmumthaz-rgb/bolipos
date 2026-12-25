import { Controller, Get, Post, Put, Delete, Param, Query, Body, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { DeliveryService } from "./delivery.service";

@Permissions(PERMISSIONS.CAN_MANAGE_DELIVERY)
@Controller("delivery")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class DeliveryController {
  constructor(private deliveryService: DeliveryService) {}

  // ── Drivers ──────────────────────────────────────────────
  @Get("drivers")
  listDrivers(@Req() req: AuthenticatedRequest) {
    return this.deliveryService.listDrivers(req.tenantId);
  }

  @Post("drivers")
  createDriver(@Body() body: { name: string; phone?: string; vehicle?: string; license?: string }, @Req() req: AuthenticatedRequest) {
    return this.deliveryService.createDriver(req.tenantId, body);
  }

  @Put("drivers/:id")
  updateDriver(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.deliveryService.updateDriver(req.tenantId, id, body);
  }

  @Delete("drivers/:id")
  deleteDriver(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.deliveryService.deleteDriver(req.tenantId, id);
  }

  // ── Orders ───────────────────────────────────────────────
  @Get("orders")
  listOrders(@Req() req: AuthenticatedRequest, @Query("status") status?: string) {
    return this.deliveryService.listOrders(req.tenantId, status);
  }

  @Get("dashboard")
  dashboard(@Req() req: AuthenticatedRequest) {
    return this.deliveryService.dashboard(req.tenantId);
  }

  @Post("orders")
  createFromSale(@Body() body: { saleId: string; address: string; contactPerson?: string; phone?: string; note?: string }, @Req() req: AuthenticatedRequest) {
    return this.deliveryService.createFromSale(req.tenantId, body);
  }

  @Get("orders/:id")
  findOrder(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.deliveryService.findOrder(req.tenantId, id);
  }

  @Put("orders/:id/assign")
  assign(@Param("id") id: string, @Body("driverId") driverId: string, @Req() req: AuthenticatedRequest) {
    return this.deliveryService.assign(req.tenantId, id, driverId);
  }

  @Put("orders/:id/status")
  updateStatus(@Param("id") id: string, @Body("status") status: string, @Req() req: AuthenticatedRequest) {
    return this.deliveryService.updateStatus(req.tenantId, id, status);
  }

  @Put("orders/:id/proof")
  addProof(@Param("id") id: string, @Body() body: { receiverName?: string; signature?: string; photo?: string; gpsLat?: number; gpsLng?: number }, @Req() req: AuthenticatedRequest) {
    return this.deliveryService.addProof(req.tenantId, id, body);
  }
}
