import { Controller, Get, Post, Body, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { InventoryIntegrityService } from "./inventory-integrity.service";

@Controller("inventory/integrity")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class InventoryIntegrityController {
  constructor(private integrityService: InventoryIntegrityService) {}

  @Get()
  overview(@Req() req: AuthenticatedRequest) {
    return this.integrityService.overview(req.tenantId);
  }

  @Post("rebuild")
  @Permissions(PERMISSIONS.CAN_ADJUST_INVENTORY)
  rebuild(@Body() body: { productId?: string; outletId?: string; rebuildAll?: boolean }, @Req() req: AuthenticatedRequest) {
    return this.integrityService.rebuild(req.tenantId, body);
  }
}
