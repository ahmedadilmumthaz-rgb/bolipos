import { Module } from "@nestjs/common";
import { RfqService } from "./rfq.service";
import { RfqController } from "./rfq.controller";
import { PortalRfqController } from "./portal-rfq.controller";
import { PurchasingModule } from "../purchasing/purchasing.module";
import { SupplierPortalModule } from "../supplier-portal/supplier-portal.module";

@Module({
  imports: [PurchasingModule, SupplierPortalModule],
  controllers: [RfqController, PortalRfqController],
  providers: [RfqService],
  exports: [RfqService],
})
export class RfqModule {}