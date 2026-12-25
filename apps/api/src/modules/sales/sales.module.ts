import { Module } from "@nestjs/common";
import { SalesService } from "./sales.service";
import { SalesController } from "./sales.controller";
import { LoyaltyModule } from "../loyalty/loyalty.module";
import { AccountingModule } from "../accounting/accounting.module";
import { RecipesModule } from "../recipes/recipes.module";
import { RegisterModule } from "../register/register.module";

@Module({
  imports: [LoyaltyModule, AccountingModule, RecipesModule, RegisterModule],
  controllers: [SalesController],
  providers: [SalesService],
})
export class SalesModule {}
