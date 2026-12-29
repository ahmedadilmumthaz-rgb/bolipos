import { Controller, Get, Post, Body, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions, RolesGuard } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { DemoTenantsService } from "./demo-tenants.service";

@Controller("platform/demo-tenants")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class DemoTenantsController {
  constructor(private demoTenantsService: DemoTenantsService) {}

  @Get()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  list() {
    return this.demoTenantsService.list();
  }

  @Post()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  create(@Body("businessType") businessType: string) {
    return this.demoTenantsService.create(businessType);
  }
}
