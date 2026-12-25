import { Controller, Get, Post, Param, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { SystemBackupService } from "./system-backup.service";

@Controller("system/backups")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class SystemBackupController {
  constructor(private systemBackupService: SystemBackupService) {}

  @Post("create")
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  create(@Req() req: AuthenticatedRequest) {
    return this.systemBackupService.create(req.tenantId);
  }

  @Get()
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  list(@Req() req: AuthenticatedRequest) {
    return this.systemBackupService.list(req.tenantId);
  }

  @Post(":id/validate")
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  validate(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.systemBackupService.validate(req.tenantId, id);
  }

  @Get("status")
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  status(@Req() req: AuthenticatedRequest) {
    return this.systemBackupService.status(req.tenantId);
  }
}
