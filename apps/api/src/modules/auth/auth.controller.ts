import { Controller, Get, Post, Put, Body, Param, Query, Req, NotFoundException } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { RegisterDto } from "./dto/register.dto";
import { LoginDto } from "./dto/login.dto";
import { PrismaService } from "../../common/prisma.service";
import { AuthGuard } from "@nestjs/passport";
import { UseGuards } from "@nestjs/common";
import { TenantGuard } from "../../common/tenant.guard";
import { RolesGuard, Roles } from "../../common/roles.guard";

@Controller("auth")
export class AuthController {
  constructor(
    private authService: AuthService,
    private prisma: PrismaService,
  ) {}

  @Post("register")
  register(@Body() body: RegisterDto) {
    return this.authService.registerTenant(body);
  }

  @Post("login")
  login(@Body() body: LoginDto) {
    return this.authService.login(body.email, body.password, body.storeId, body.outletCode);
  }

  @Get("check-store/:id")
  async checkStore(@Param("id") id: string) {
    // Accept either 6-digit storeId or legacy slug
    const tenant = await this.prisma.tenant.findFirst({
      where: { OR: [{ storeId: id }, { slug: id }] },
      select: { name: true, slug: true, storeId: true },
    });
    if (!tenant) throw new NotFoundException("Store not found");
    return tenant;
  }

  @Get("verify-email")
  async verifyEmail(@Query("token") token: string) {
    return this.authService.verifyEmail(token);
  }

  @Post("resend-verification")
  @UseGuards(AuthGuard("jwt"))
  async resendVerification(@Req() req: any) {
    return this.authService.resendVerification(req.user.id);
  }

  @Get("my-tenants")
  @UseGuards(AuthGuard("jwt"), TenantGuard)
  myTenants(@Req() req: any) {
    return this.authService.myTenants(req.user.id);
  }

  @Post("switch-tenant")
  @UseGuards(AuthGuard("jwt"), TenantGuard)
  switchTenant(@Body() body: { tenantId: string }, @Req() req: any) {
    return this.authService.switchTenant(req.user.id, body.tenantId);
  }

  @Post("link-user")
  @UseGuards(AuthGuard("jwt"), TenantGuard, RolesGuard)
  @Roles("administrator", "owner")
  linkUser(@Body() body: { email: string; role?: string }, @Req() req: any) {
    return this.authService.linkUser(req.tenantId, req.user.id, body);
  }

  @Post("change-password")
  @UseGuards(AuthGuard("jwt"))
  changePassword(@Body() body: { currentPassword: string; newPassword: string }, @Req() req: any) {
    return this.authService.changePassword(req.user.id, body.currentPassword, body.newPassword);
  }

  @Put("profile")
  @UseGuards(AuthGuard("jwt"))
  updateProfile(@Body() body: { name?: string }, @Req() req: any) {
    return this.authService.updateOwnProfile(req.user.id, body);
  }
}
