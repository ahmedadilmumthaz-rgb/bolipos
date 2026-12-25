import { Module } from "@nestjs/common";
import { ExecutiveDashboardService } from "./executive-dashboard.service";
import { ExecutiveDashboardController } from "./executive-dashboard.controller";
import { AccountsReceivableModule } from "../accounts-receivable/accounts-receivable.module";
import { ReplenishmentModule } from "../replenishment/replenishment.module";
import { DeliveryModule } from "../delivery/delivery.module";

@Module({
  imports: [AccountsReceivableModule, ReplenishmentModule, DeliveryModule],
  controllers: [ExecutiveDashboardController],
  providers: [ExecutiveDashboardService],
  exports: [ExecutiveDashboardService],
})
export class ExecutiveDashboardModule {}
