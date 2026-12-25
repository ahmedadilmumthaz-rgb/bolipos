import { Module } from "@nestjs/common";
import { ReplenishmentService } from "./replenishment.service";
import { ReplenishmentController } from "./replenishment.controller";
import { PurchasingModule } from "../purchasing/purchasing.module";
import { RfqModule } from "../rfq/rfq.module";
import { PurchaseRequestsModule } from "../purchase-requests/purchase-requests.module";
import { InventoryModule } from "../inventory/inventory.module";

@Module({
  imports: [PurchasingModule, RfqModule, PurchaseRequestsModule, InventoryModule],
  controllers: [ReplenishmentController],
  providers: [ReplenishmentService],
  exports: [ReplenishmentService],
})
export class ReplenishmentModule {}