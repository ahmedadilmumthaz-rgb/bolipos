import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { TenantsController } from "./tenants.controller";
import { MasterCatalogController } from "./master-catalog.controller";
import { PlansController } from "./plans.controller";
import { AuditLogController } from "./audit-log.controller";
import { TenantStatsService } from "./tenant-stats.service";

@Module({
  imports: [
    JwtModule.register({
      secret: process.env.JWT_SECRET || "ewity-dev-secret-change-in-prod",
      signOptions: { expiresIn: "30m" },
    }),
  ],
  controllers: [TenantsController, MasterCatalogController, PlansController, AuditLogController],
  providers: [TenantStatsService],
})
export class PlatformModule {}
