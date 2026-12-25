import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { SupplierPortalAuthController } from "./supplier-portal-auth.controller";
import { SupplierPortalController } from "./supplier-portal.controller";
import { SupplierPortalService } from "./supplier-portal.service";
import { SupplierJwtStrategy } from "./supplier-jwt.strategy";
import { SupplierPortalGuard } from "./supplier-portal.guard";

@Module({
  imports: [
    PassportModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || "ewity-dev-secret-change-in-prod",
      signOptions: { expiresIn: "24h" },
    }),
  ],
  controllers: [SupplierPortalAuthController, SupplierPortalController],
  providers: [SupplierPortalService, SupplierJwtStrategy, SupplierPortalGuard],
  exports: [SupplierPortalService, SupplierJwtStrategy, SupplierPortalGuard],
})
export class SupplierPortalModule {}