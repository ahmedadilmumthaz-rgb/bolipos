import { Controller, Get, Put, Param, Body, UseGuards, Req } from "@nestjs/common";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { QrOrdersService } from "./qr-orders.service";

@Controller("orders/qr")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class QrOrdersController {
  constructor(private qrOrdersService: QrOrdersService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.qrOrdersService.findAll(req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_KITCHEN)
  @Put(":id/status")
  updateStatus(@Param("id") id: string, @Body("status") status: string, @Req() req: AuthenticatedRequest) {
    return this.qrOrdersService.updateStatus(id, req.tenantId, status);
  }
}
