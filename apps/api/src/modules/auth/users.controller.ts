import { Controller, Get, Post, Put, Delete, Body, Param, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { RolesGuard, Roles } from "../../common/roles.guard";
import { AuthService } from "./auth.service";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller()
export class UsersController {
  constructor(private authService: AuthService) {}

  @Get("auth/me")
  @UseGuards(AuthGuard("jwt"), TenantGuard)
  getProfile(@Req() req: AuthenticatedRequest) {
    return this.authService.getProfile(req.user.id, req.tenantId);
  }

  @Get("users")
  @UseGuards(AuthGuard("jwt"), TenantGuard, RolesGuard)
  @Roles("administrator", "owner", "manager")
  findAll(@Req() req: AuthenticatedRequest) {
    return this.authService.findAllUsers(req.tenantId);
  }

  @Post("users")
  @UseGuards(AuthGuard("jwt"), TenantGuard, RolesGuard)
  @Roles("administrator", "owner")
  create(@Body() body: { name: string; email: string; password: string; role: string; outletId?: string }, @Req() req: AuthenticatedRequest) {
    return this.authService.createUser(req.tenantId, body, req.user.id);
  }

  @Put("users/:id")
  @UseGuards(AuthGuard("jwt"), TenantGuard, RolesGuard)
  @Roles("administrator", "owner")
  update(@Param("id") id: string, @Body() body: { name?: string; email?: string; role?: string; isActive?: boolean; outletId?: string }, @Req() req: AuthenticatedRequest) {
    return this.authService.updateUser(req.tenantId, id, body);
  }

  @Delete("users/:id")
  @UseGuards(AuthGuard("jwt"), TenantGuard, RolesGuard)
  @Roles("administrator", "owner")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.authService.removeUser(req.tenantId, id);
  }
}
