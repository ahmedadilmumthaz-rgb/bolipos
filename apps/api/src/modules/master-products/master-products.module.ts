import { Module } from "@nestjs/common";
import { MasterProductsController } from "./master-products.controller";

@Module({
  controllers: [MasterProductsController],
})
export class MasterProductsModule {}
