import { Controller, Get, Post, Param, Body, Query, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions, RolesGuard } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { BillingService } from "./billing.service";

@Controller("platform/subscriptions")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class SubscriptionsController {
  constructor(private billingService: BillingService) {}

  @Get()
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  list(@Query("status") status?: string) {
    return this.billingService.listSubscriptions(status);
  }

  @Get("stats")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  stats() {
    return this.billingService.stats();
  }

  @Post(":id/approve")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  approve(@Param("id") id: string, @Req() req: any) {
    return this.billingService.approve(id, req.user?.id);
  }

  @Post(":id/reject")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  reject(@Param("id") id: string, @Body("reason") reason: string, @Req() req: any) {
    return this.billingService.reject(id, req.user?.id, reason);
  }
}
