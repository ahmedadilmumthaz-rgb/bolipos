import {
  Controller,
  Get,
  Put,
  Post,
  Body,
  UseGuards,
  UseInterceptors,
  Req,
  UploadedFile,
  BadRequestException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS, ROLE_PERMISSIONS } from "../../common/permissions";
import { SettingsService } from "./settings.service";
import { UpdateSettingsDto } from "./dto/update-settings.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { MailService } from "../../common/mail.service";
import { MailConfigError } from "../../common/mail.resolution";

@Controller("settings")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class SettingsController {
  constructor(
    private settingsService: SettingsService,
    private mailService: MailService,
  ) {}

  @Get()
  findOne(@Req() req: AuthenticatedRequest) {
    return this.settingsService.findOne(req.tenantId, req.outletId);
  }

  @Put()
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  update(@Body() body: UpdateSettingsDto, @Req() req: AuthenticatedRequest) {
    return this.settingsService.update(req.tenantId, req.outletId, body);
  }

  @Post("logo")
  @UseInterceptors(FileInterceptor("file"))
  async uploadLogo(@Req() req: AuthenticatedRequest, @UploadedFile() file: Express.Multer.File) {
    const logoUrl = `/uploads/logos/${file.filename}`;
    await this.settingsService.update(req.tenantId, req.outletId, { receiptLogo: logoUrl } as any);
    return { logoUrl };
  }

  @Get("export")
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  async exportData(@Req() req: AuthenticatedRequest) {
    return this.settingsService.exportData(req.tenantId);
  }

  @Get("roles")
  getRoles() {
    // platform_admin is a platform-level role — never assignable inside a tenant.
    const { platform_admin, ...tenantRoles } = ROLE_PERMISSIONS;
    return tenantRoles;
  }

  @Post("test-email")
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  async testEmail(
    @Body() body: {
      to: string; provider?: string;
      host?: string; port?: number; user?: string; pass?: string; from?: string;
      domain?: string; apiKey?: string;
    },
    @Req() req: AuthenticatedRequest,
  ) {
    if (!body.to) throw new BadRequestException("Recipient is required");
    const provider = body.provider === "mailgun" ? "mailgun" : "smtp";
    try {
      await this.mailService.testTenantMail(req.tenantId, body.to, {
        provider,
        host: body.host,
        port: body.port,
        user: body.user,
        pass: body.pass,
        from: body.from,
        domain: body.domain,
        apiKey: body.apiKey,
      });
    } catch (err) {
      if (err instanceof MailConfigError) throw new BadRequestException(err.message);
      throw err;
    }
    return { message: "Test email sent!" };
  }
}
