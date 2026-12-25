import { Module } from "@nestjs/common";
import { AiInsightsService } from "./ai-insights.service";
import { AiInsightsController } from "./ai-insights.controller";
import { PurchasingAdvisorProvider } from "./purchasing-advisor.provider";
import { LoyaltyAdvisorProvider } from "./loyalty-advisor.provider";
import { InventoryAdvisorProvider } from "./inventory-advisor.provider";
import { KitchenAdvisorProvider } from "./kitchen-advisor.provider";
import { QuoteAdvisorProvider } from "./quote-advisor.provider";
import { RfqModule } from "../rfq/rfq.module";
import { SupplierPortalModule } from "../supplier-portal/supplier-portal.module";

@Module({
  imports: [RfqModule, SupplierPortalModule],
  controllers: [AiInsightsController],
  providers: [AiInsightsService, PurchasingAdvisorProvider, LoyaltyAdvisorProvider, InventoryAdvisorProvider, KitchenAdvisorProvider, QuoteAdvisorProvider],
})
export class AiInsightsModule {}