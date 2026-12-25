import { Module } from "@nestjs/common";
import { SystemOperationsService } from "./system-operations.service";
import { HealthController } from "./health.controller";
import { OperationsController } from "./operations.controller";
import { PlatformMailController } from "./platform-mail.controller";

@Module({
  controllers: [HealthController, OperationsController, PlatformMailController],
  providers: [SystemOperationsService],
  exports: [SystemOperationsService],
})
export class SystemOperationsModule {}
