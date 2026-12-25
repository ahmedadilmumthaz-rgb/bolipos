import { Controller, Get, Post, Put, Delete, Body, Param, UseGuards, Req } from "@nestjs/common";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { OutletsService } from "./outlets.service";

@Controller("outlets")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class OutletsController {
  constructor(private outletsService: OutletsService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.outletsService.findAll(req.tenantId);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.outletsService.findOne(id, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  @Post()
  create(@Body() body: { name: string; type?: string; address?: string; phone?: string }, @Req() req: AuthenticatedRequest) {
    return this.outletsService.create(req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  @Put(":id")
  update(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.outletsService.update(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.outletsService.remove(id, req.tenantId);
  }
}
