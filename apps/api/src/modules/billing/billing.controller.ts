import { Controller, Get, Post, Body, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { Permissions, RolesGuard } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { BillingService } from "./billing.service";
import { FEATURE_MATRIX } from "../../common/feature-matrix";

@Controller("billing")
@UseGuards(AuthGuard("jwt"), TenantGuard, RolesGuard)
export class BillingController {
  constructor(private billingService: BillingService) {}

  @Get()
  getBilling(@Req() req: AuthenticatedRequest) {
    return this.billingService.getBilling(req.tenantId);
  }

  @Get("plans")
  listPlans() {
    return this.billingService.listPlans();
  }

  @Get("features")
  features() {
    return { matrix: FEATURE_MATRIX };
  }

  @Post("activate")
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  activate(@Body() body: { planId: string; paymentReference?: string; paymentMethod?: string }, @Req() req: AuthenticatedRequest) {
    return this.billingService.activate(req.tenantId, body);
  }
}
