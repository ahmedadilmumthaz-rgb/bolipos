import { Controller, Get, Post, Put, Body, Param, Query, Req, UseGuards, BadRequestException } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { RfqService } from "./rfq.service";

@Permissions(PERMISSIONS.CAN_MANAGE_PURCHASING)
@Controller("rfqs")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class RfqController {
  constructor(private rfqService: RfqService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest, @Query("status") status?: string) {
    return this.rfqService.findAll(req.tenantId, status);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.rfqService.findOne(req.tenantId, id);
  }

  @Post()
  create(@Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.rfqService.create(req.tenantId, req.outletId, body);
  }

  @Post("from-pr/:prId")
  createFromPR(@Param("prId") prId: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.rfqService.createFromPurchaseRequest(req.tenantId, req.outletId, prId, body || {});
  }

  @Put(":id")
  update(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.rfqService.update(req.tenantId, id, body);
  }

  @Post(":id/send")
  send(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.rfqService.send(req.tenantId, id);
  }

  @Post(":id/close")
  close(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.rfqService.close(req.tenantId, id);
  }

  @Post(":id/cancel")
  cancel(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.rfqService.cancel(req.tenantId, id);
  }

  @Post(":id/award")
  award(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    if (!body?.rfqSupplierId) throw new BadRequestException("rfqSupplierId is required");
    return this.rfqService.award(req.tenantId, id, body.rfqSupplierId, req.outletId, {
      items: body.items,
      notes: body.notes,
      sendNow: !!body.sendNow,
      userId: req.user?.id,
    });
  }

  @Post(":id/next-round")
  nextRound(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.rfqService.startNextRound(req.tenantId, id);
  }
}