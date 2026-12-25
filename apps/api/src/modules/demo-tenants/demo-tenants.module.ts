import { Module } from "@nestjs/common";
import { DemoTenantsService } from "./demo-tenants.service";
import { DemoTenantsController } from "./demo-tenants.controller";
import { OnboardingModule } from "../onboarding/onboarding.module";

@Module({
  imports: [OnboardingModule],
  controllers: [DemoTenantsController],
  providers: [DemoTenantsService],
  exports: [DemoTenantsService],
})
export class DemoTenantsModule {}
