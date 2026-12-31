import { Module } from "@nestjs/common";
import { PurchaseRequestsController } from "./purchase-requests.controller";
import { PurchaseRequestsService } from "./purchase-requests.service";
import { PurchasingModule } from "../purchasing/purchasing.module";

@Module({
  imports: [PurchasingModule],
  controllers: [PurchaseRequestsController],
  providers: [PurchaseRequestsService],
  exports: [PurchaseRequestsService],
})
export class PurchaseRequestsModule {}
