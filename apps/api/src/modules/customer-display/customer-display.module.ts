import { Module } from "@nestjs/common";
import { CustomerDisplayController } from "./customer-display.controller";
import { CustomerDisplayService } from "./customer-display.service";
import { CustomerDisplayGateway } from "./customer-display.gateway";

@Module({
  controllers: [CustomerDisplayController],
  providers: [CustomerDisplayService, CustomerDisplayGateway],
})
export class CustomerDisplayModule {}
