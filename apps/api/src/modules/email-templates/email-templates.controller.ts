import { Controller, Get, Put, Delete, Param, Body, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { MailService } from "../../common/mail.service";

@Controller("settings/email-templates")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class EmailTemplatesController {
  constructor(private mailService: MailService) {}

  @Get()
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  list(@Req() req: AuthenticatedRequest) {
    return this.mailService.listTemplates(req.tenantId);
  }

  @Put(":key")
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  save(@Param("key") key: string, @Body() body: { subject: string; html: string }, @Req() req: AuthenticatedRequest) {
    return this.mailService.saveTemplate(req.tenantId, key, body.subject, body.html);
  }

  @Delete(":key")
  @Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
  reset(@Param("key") key: string, @Req() req: AuthenticatedRequest) {
    return this.mailService.resetTemplate(req.tenantId, key);
  }
}
