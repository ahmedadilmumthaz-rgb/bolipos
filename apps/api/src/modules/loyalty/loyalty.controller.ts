import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { LoyaltyService } from "./loyalty.service";
import { CreateTierDto } from "./dto/create-tier.dto";
import { UpdateTierDto } from "./dto/update-tier.dto";
import { RedeemPointsDto } from "./dto/redeem-points.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller("loyalty")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class LoyaltyController {
  constructor(private loyaltyService: LoyaltyService) {}

  @Get("tiers")
  findAllTiers(@Req() req: AuthenticatedRequest) {
    return this.loyaltyService.findAllTiers(req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_CUSTOMERS)
  @Post("tiers")
  createTier(@Body() body: CreateTierDto, @Req() req: AuthenticatedRequest) {
    return this.loyaltyService.createTier(req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_CUSTOMERS)
  @Put("tiers/:id")
  updateTier(@Param("id") id: string, @Body() body: UpdateTierDto, @Req() req: AuthenticatedRequest) {
    return this.loyaltyService.updateTier(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_CUSTOMERS)
  @Delete("tiers/:id")
  removeTier(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.loyaltyService.removeTier(id, req.tenantId);
  }

  @Get("customers/:customerId/transactions")
  findTransactions(
    @Param("customerId") customerId: string,
    @Req() req: AuthenticatedRequest
  ) {
    return this.loyaltyService.findTransactions(customerId, req.tenantId);
  }

  @Get("kpis")
  findKPIs(@Req() req: AuthenticatedRequest) {
    return this.loyaltyService.findKPIs(req.tenantId);
  }

  @Get("tier-history")
  findTierHistory(@Req() req: AuthenticatedRequest) {
    return this.loyaltyService.findTierHistory(req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_CUSTOMERS)
  @Post("recalculate")
  recalculate(@Req() req: AuthenticatedRequest) {
    return this.loyaltyService.recalculateAll(req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_CUSTOMERS)
  @Put("customers/:customerId/tier")
  setTier(
    @Param("customerId") customerId: string,
    @Body("tierId") tierId: string | null,
    @Req() req: AuthenticatedRequest
  ) {
    return this.loyaltyService.setTier(req.tenantId, customerId, tierId ?? null);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_CUSTOMERS)
  @Post("redeem")
  redeem(@Body() body: RedeemPointsDto, @Req() req: AuthenticatedRequest) {
    return this.loyaltyService.redeem(req.tenantId, body);
  }
}
