import { Module } from "@nestjs/common";
import { OutletRequestsService } from "./outlet-requests.service";
import { OutletRequestsController } from "./outlet-requests.controller";
import { InventoryModule } from "../inventory/inventory.module";
import { ReplenishmentModule } from "../replenishment/replenishment.module";

@Module({
  imports: [InventoryModule, ReplenishmentModule],
  controllers: [OutletRequestsController],
  providers: [OutletRequestsService],
  exports: [OutletRequestsService],
})
export class OutletRequestsModule {}
