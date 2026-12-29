import { Controller, Get, Post, Put, Body, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { Permissions, RolesGuard } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { OnboardingService } from "./onboarding.service";

@Controller("onboarding")
@UseGuards(AuthGuard("jwt"), TenantGuard, RolesGuard)
export class OnboardingController {
  constructor(private onboardingService: OnboardingService) {}

  @Get()
  getStatus(@Req() req: AuthenticatedRequest) {
    return this.onboardingService.getStatus(req.tenantId);
  }

  @Put("apply")
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  apply(@Body() body: { businessType: string; seedDemo?: boolean }, @Req() req: AuthenticatedRequest) {
    return this.onboardingService.apply(req.tenantId, body.businessType, !!body.seedDemo);
  }

  @Post("complete")
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  complete(@Req() req: AuthenticatedRequest) {
    return this.onboardingService.complete(req.tenantId);
  }
}
