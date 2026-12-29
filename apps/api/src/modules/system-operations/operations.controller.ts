import { Controller, Get, Post, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions, RolesGuard } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { SystemOperationsService } from "./system-operations.service";

@Controller("platform/operations")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class OperationsController {
  constructor(private systemOperationsService: SystemOperationsService) {}

  @Get()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  overview() {
    return this.systemOperationsService.overview();
  }

  @Post("maintenance")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  runMaintenance() {
    return this.systemOperationsService.runMaintenance();
  }
}
