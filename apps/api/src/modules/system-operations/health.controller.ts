import { Controller, Get } from "@nestjs/common";
import { SystemOperationsService } from "./system-operations.service";

@Controller("health")
export class HealthController {
  constructor(private systemOperationsService: SystemOperationsService) {}

  @Get()
  health() {
    return this.systemOperationsService.health();
  }
}
