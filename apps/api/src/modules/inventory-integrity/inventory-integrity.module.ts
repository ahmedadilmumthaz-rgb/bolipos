import { Module } from "@nestjs/common";
import { InventoryIntegrityService } from "./inventory-integrity.service";
import { InventoryIntegrityController } from "./inventory-integrity.controller";

@Module({
  controllers: [InventoryIntegrityController],
  providers: [InventoryIntegrityService],
  exports: [InventoryIntegrityService],
})
export class InventoryIntegrityModule {}
