import { Controller, Get, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { Permissions, RolesGuard } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { ExecutiveDashboardService } from "./executive-dashboard.service";

@Controller("dashboard/executive")
@UseGuards(AuthGuard("jwt"), TenantGuard, RolesGuard)
export class ExecutiveDashboardController {
  constructor(private executiveDashboardService: ExecutiveDashboardService) {}

  @Get()
  @Permissions(PERMISSIONS.CAN_VIEW_REPORTS)
  get(@Req() req: AuthenticatedRequest) {
    return this.executiveDashboardService.getExecutive(req.tenantId, req.user?.id, req.outletId || req.user?.outletId);
  }
}
