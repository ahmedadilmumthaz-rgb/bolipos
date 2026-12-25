import { Controller, Get, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { ExecutiveDashboardService } from "./executive-dashboard.service";

@Controller("dashboard/executive")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class ExecutiveDashboardController {
  constructor(private executiveDashboardService: ExecutiveDashboardService) {}

  @Get()
  get(@Req() req: AuthenticatedRequest) {
    return this.executiveDashboardService.getExecutive(req.tenantId);
  }
}
