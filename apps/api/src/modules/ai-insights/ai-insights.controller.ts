import { Controller, Get, Query, Param, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { AiInsightsService } from "./ai-insights.service";
import { PurchasingAdvisorProvider } from "./purchasing-advisor.provider";
import { LoyaltyAdvisorProvider } from "./loyalty-advisor.provider";
import { InventoryAdvisorProvider } from "./inventory-advisor.provider";
import { KitchenAdvisorProvider } from "./kitchen-advisor.provider";
import { QuoteAdvisorProvider } from "./quote-advisor.provider";

@Permissions(PERMISSIONS.CAN_VIEW_REPORTS)
@Controller("ai-insights")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class AiInsightsController {
  constructor(
    private aiInsightsService: AiInsightsService,
    private purchasingAdvisor: PurchasingAdvisorProvider,
    private loyaltyAdvisor: LoyaltyAdvisorProvider,
    private inventoryAdvisor: InventoryAdvisorProvider,
    private kitchenAdvisor: KitchenAdvisorProvider,
    private quoteAdvisor: QuoteAdvisorProvider
  ) {}

  @Get()
  insights(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.aiInsightsService.generate(
      req.tenantId,
      outletId || undefined,
      startDate || undefined,
      endDate || undefined
    );
  }

  @Get("employees")
  employeeInsights(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.aiInsightsService.generateEmployeeInsights(
      req.tenantId,
      outletId || undefined,
      startDate || undefined,
      endDate || undefined
    );
  }

  @Get("purchasing")
  purchasingInsights(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.purchasingAdvisor.generate(
      req.tenantId,
      outletId || undefined,
      startDate || undefined,
      endDate || undefined
    );
  }

  @Get("loyalty")
  loyaltyInsights(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string
  ) {
    return this.loyaltyAdvisor.generate(
      req.tenantId,
      startDate || undefined,
      endDate || undefined
    );
  }

  @Get("inventory")
  inventoryInsights(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.inventoryAdvisor.generate(
      req.tenantId,
      outletId || undefined,
      startDate || undefined,
      endDate || undefined
    );
  }

  @Get("kitchen")
  kitchenInsights(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.kitchenAdvisor.generate(
      req.tenantId,
      outletId || undefined,
      startDate || undefined,
      endDate || undefined
    );
  }

  @Get("quote/:rfqId")
  quoteInsights(@Param("rfqId") rfqId: string, @Req() req: AuthenticatedRequest) {
    return this.quoteAdvisor.generate(req.tenantId, rfqId);
  }
}