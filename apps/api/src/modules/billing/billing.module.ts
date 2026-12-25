import { Module } from "@nestjs/common";
import { BillingService } from "./billing.service";
import { BillingController } from "./billing.controller";
import { SubscriptionsController } from "./subscriptions.controller";

@Module({
  controllers: [BillingController, SubscriptionsController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
