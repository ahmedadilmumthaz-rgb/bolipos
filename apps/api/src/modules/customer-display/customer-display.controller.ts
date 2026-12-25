import { Controller, Get, Post, Query, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { CustomerDisplayService } from "./customer-display.service";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller()
export class CustomerDisplayController {
  constructor(private displayService: CustomerDisplayService) {}

  @Post("customer-display/token")
  @UseGuards(AuthGuard("jwt"), TenantGuard)
  generateToken(@Req() req: AuthenticatedRequest) {
    return this.displayService.generateToken(req.tenantId);
  }

  @Get("customer-display/settings")
  @UseGuards(AuthGuard("jwt"), TenantGuard)
  getSettings(@Req() req: AuthenticatedRequest) {
    return this.displayService.getSettings(req.tenantId);
  }

  @Get("public/customer-display/verify")
  verifyToken(@Query("token") token: string) {
    return this.displayService.verifyToken(token);
  }
}
