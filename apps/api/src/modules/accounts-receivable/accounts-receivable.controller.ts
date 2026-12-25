import { Controller, Get, Param, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { AccountsReceivableService } from "./accounts-receivable.service";

@Permissions(PERMISSIONS.CAN_MANAGE_FINANCE)
@Controller("accounts-receivable")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class AccountsReceivableController {
  constructor(private accountsReceivableService: AccountsReceivableService) {}

  @Get()
  overview(@Req() req: AuthenticatedRequest) {
    return this.accountsReceivableService.overview(req.tenantId);
  }

  @Get("customers/:id")
  customerDetail(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.accountsReceivableService.customerDetail(req.tenantId, id);
  }
}
