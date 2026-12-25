import { Controller, Get, Post, Put, Param, Query, Body, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { OutletRequestsService } from "./outlet-requests.service";
import { CreateOutletStockRequestDto } from "./dto/create-outlet-request.dto";

@Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
@Controller("outlet-requests")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class OutletRequestsController {
  constructor(private outletRequestsService: OutletRequestsService) {}

  @Get()
  list(@Req() req: AuthenticatedRequest, @Query("status") status?: string) {
    return this.outletRequestsService.list(req.tenantId, status);
  }

  @Get("suggestions")
  suggestions(@Req() req: AuthenticatedRequest) {
    return this.outletRequestsService.suggestions(req.tenantId);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.outletRequestsService.findOne(req.tenantId, id);
  }

  @Post()
  create(@Body() body: CreateOutletStockRequestDto, @Req() req: AuthenticatedRequest) {
    return this.outletRequestsService.create(req.tenantId, body, req.user.id, req.outletId);
  }

  @Put(":id")
  update(@Param("id") id: string, @Body() body: CreateOutletStockRequestDto, @Req() req: AuthenticatedRequest) {
    return this.outletRequestsService.update(req.tenantId, id, body);
  }

  @Post(":id/submit")
  submit(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.outletRequestsService.submit(req.tenantId, id);
  }

  @Post(":id/approve")
  approve(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.outletRequestsService.approve(req.tenantId, id, req.user.id);
  }

  @Post(":id/reject")
  reject(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.outletRequestsService.reject(req.tenantId, id, req.user.id);
  }

  @Post(":id/fulfill")
  fulfill(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.outletRequestsService.fulfill(req.tenantId, id);
  }

  @Post(":id/cancel")
  cancel(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.outletRequestsService.cancel(req.tenantId, id);
  }
}
