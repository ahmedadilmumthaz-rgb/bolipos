import { Controller, Post, Body, UseGuards, BadRequestException } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions, RolesGuard } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { MailService } from "../../common/mail.service";
import { MailConfigError } from "../../common/mail.resolution";

@Controller("platform")
@UseGuards(AuthGuard("jwt"), RolesGuard)
export class PlatformMailController {
  constructor(private mailService: MailService) {}

  @Post("mail-test")
  @Permissions(PERMISSIONS.CAN_MANAGE_PLATFORM)
  async mailTest(@Body() body: { to: string }) {
    if (!body.to) throw new BadRequestException("Recipient is required");
    try {
      await this.mailService.testPlatformMail(body.to);
    } catch (err) {
      if (err instanceof MailConfigError) throw new BadRequestException(err.message);
      throw err;
    }
    return { message: "Platform test email sent!" };
  }
}
