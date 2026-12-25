import { Controller, Get, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { ReconciliationService } from "./reconciliation.service";

@Permissions(PERMISSIONS.CAN_MANAGE_FINANCE)
@Controller("reconciliation")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class ReconciliationController {
  constructor(private reconciliationService: ReconciliationService) {}

  @Get()
  overview(@Req() req: AuthenticatedRequest) {
    return this.reconciliationService.overview(req.tenantId);
  }
}
