import { Module } from "@nestjs/common";
import { PurchasingService } from "./purchasing.service";
import { PurchasingController } from "./purchasing.controller";
import { SupplierPortalModule } from "../supplier-portal/supplier-portal.module";

@Module({
  imports: [SupplierPortalModule],
  controllers: [PurchasingController],
  providers: [PurchasingService],
  exports: [PurchasingService],
})
export class PurchasingModule {}
