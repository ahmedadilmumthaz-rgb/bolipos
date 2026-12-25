import { Global, Module } from "@nestjs/common";
import { EventsGateway } from "./events.gateway";
import { CartBroadcastService } from "./cart-broadcast.service";
import { ExcelExportService } from "./excel-export.service";

@Global()
@Module({
  providers: [EventsGateway, CartBroadcastService, ExcelExportService],
  exports: [EventsGateway, CartBroadcastService, ExcelExportService],
})
export class RealtimeModule {}
