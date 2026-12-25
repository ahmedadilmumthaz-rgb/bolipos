import { Module } from "@nestjs/common";
import { ProductsService } from "./products.service";
import { ProductsController } from "./products.controller";
import { VariantsController } from "./variants.controller";

@Module({
  controllers: [ProductsController, VariantsController],
  providers: [ProductsService],
})
export class ProductsModule {}
