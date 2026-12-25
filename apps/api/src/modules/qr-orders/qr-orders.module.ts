import { Module } from "@nestjs/common";
import { QrOrdersService } from "./qr-orders.service";
import { QrOrdersController } from "./qr-orders.controller";

@Module({
  controllers: [QrOrdersController],
  providers: [QrOrdersService],
})
export class QrOrdersModule {}
