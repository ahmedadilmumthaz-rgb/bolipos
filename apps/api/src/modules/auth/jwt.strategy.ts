import { Injectable } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || "ewity-dev-secret-change-in-prod",
    });
  }

  async validate(payload: {
    sub: string;
    tenantId: string;
    outletId?: string;
    role?: string;
  }) {
    return {
      id: payload.sub,
      tenantId: payload.tenantId,
      outletId: payload.outletId,
      role: payload.role,
    };
  }
}
