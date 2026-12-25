import { Controller, Get, Post, Put, Param, Body, UseGuards, Req } from "@nestjs/common";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { WaitersService } from "./waiters.service";
import { CreateWaiterDto } from "./dto/create-waiter.dto";
import { UpdateWaiterDto } from "./dto/update-waiter.dto";

@Permissions(PERMISSIONS.CAN_MANAGE_EMPLOYEES)
@Controller("waiters")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class WaitersController {
  constructor(private waitersService: WaitersService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.waitersService.findAll(req.tenantId);
  }

  @Post()
  create(@Body() body: CreateWaiterDto, @Req() req: AuthenticatedRequest) {
    return this.waitersService.create(req.tenantId, body);
  }

  @Put(":id")
  update(@Param("id") id: string, @Body() body: UpdateWaiterDto, @Req() req: AuthenticatedRequest) {
    return this.waitersService.update(id, req.tenantId, body);
  }
}
