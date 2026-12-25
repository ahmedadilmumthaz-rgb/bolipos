import { Controller, Get, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { SecurityAuditService } from "./security-audit.service";

@Controller("system")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class SecurityAuditController {
  constructor(private securityAuditService: SecurityAuditService) {}

  @Get("security-audit")
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  overview(@Req() req: AuthenticatedRequest) {
    return this.securityAuditService.overview(req.tenantId);
  }

  @Get("permissions-audit")
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  permissions(@Req() req: AuthenticatedRequest) {
    return this.securityAuditService.permissionsAudit(req.tenantId, req.user.id);
  }
}
