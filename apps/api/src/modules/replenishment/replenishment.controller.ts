import { Controller, Get, Post, Body, Query, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { ReplenishmentService } from "./replenishment.service";

@Permissions(PERMISSIONS.CAN_MANAGE_PURCHASING)
@Controller("replenishment")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class ReplenishmentController {
  constructor(private replenishmentService: ReplenishmentService) {}

  @Get("plan")
  plan(@Req() req: AuthenticatedRequest, @Query("outletId") outletId?: string) {
    return this.replenishmentService.getPlan(req.tenantId, outletId || req.outletId || null);
  }

  @Post("generate-pr")
  generatePR(
    @Body() body: { items: { productId: string; quantity: number; currentStock?: number }[] },
    @Req() req: AuthenticatedRequest
  ) {
    return this.replenishmentService.generatePR(req.tenantId, req.outletId || null, body.items);
  }

  @Post("generate-rfq")
  generateRFQ(
    @Body() body: { items: { productId: string; quantity: number }[]; title?: string },
    @Req() req: AuthenticatedRequest
  ) {
    return this.replenishmentService.generateRFQ(req.tenantId, req.outletId || null, body.items, body.title);
  }

  @Post("generate-po")
  generatePO(
    @Body() body: { items: { productId: string; quantity: number; unitCost?: number }[]; supplierId?: string },
    @Req() req: AuthenticatedRequest
  ) {
    return this.replenishmentService.generatePO(req.tenantId, req.outletId || null, body.items, body.supplierId);
  }

  @Post("transfer")
  generateTransfer(
    @Body() body: { fromOutletId: string; toOutletId: string; items: { productId: string; quantity: number }[]; notes?: string },
    @Req() req: AuthenticatedRequest
  ) {
    return this.replenishmentService.generateTransfer(req.tenantId, body);
  }
}