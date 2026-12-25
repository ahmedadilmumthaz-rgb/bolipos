import { Injectable } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

@Injectable()
export class SupplierJwtStrategy extends PassportStrategy(Strategy, "supplier-jwt") {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || "ewity-dev-secret-change-in-prod",
    });
  }

  async validate(payload: {
    sub: string;
    supplierId: string;
    tenantId: string;
    portal: string;
  }) {
    if (payload.portal !== "supplier") return null;
    return {
      id: payload.sub,
      supplierId: payload.supplierId,
      tenantId: payload.tenantId,
    };
  }
}