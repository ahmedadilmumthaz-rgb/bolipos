import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { PurchaseRequestsService } from "./purchase-requests.service";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Permissions(PERMISSIONS.CAN_MANAGE_PURCHASING)
@Controller("purchase-requests")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class PurchaseRequestsController {
  constructor(private prService: PurchaseRequestsService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest, @Query("status") status?: string) {
    return this.prService.findAll(req.tenantId, status);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.prService.findOne(id, req.tenantId);
  }

  @Post()
  create(@Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.prService.create(req.tenantId, req.outletId, body);
  }

  @Post("auto-generate")
  autoGenerate(@Req() req: AuthenticatedRequest) {
    return this.prService.autoGenerate(req.tenantId, req.outletId);
  }

  @Put(":id")
  update(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.prService.update(id, req.tenantId, body);
  }

  @Post(":id/mark-sent")
  markSent(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.prService.markSent(id, req.tenantId);
  }

  @Post(":id/revert-draft")
  revertToDraft(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.prService.revertToDraft(id, req.tenantId);
  }

  @Post(":id/convert-to-po")
  convertToPO(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.prService.convertToPO(id, req.tenantId, body, req.outletId, req.user?.id);
  }

  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.prService.remove(id, req.tenantId);
  }
}
