import { Controller, Get, Put, Param, UseGuards, Req } from "@nestjs/common";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { NotificationsService } from "./notifications.service";

@Controller("notifications")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class NotificationsController {
  constructor(private notificationsService: NotificationsService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.notificationsService.findAll(req.tenantId);
  }

  @Get("unread-count")
  unreadCount(@Req() req: AuthenticatedRequest) {
    return this.notificationsService.unreadCount(req.tenantId);
  }

  @Put("read-all")
  markAllRead(@Req() req: AuthenticatedRequest) {
    return this.notificationsService.markAllRead(req.tenantId);
  }

  @Put(":id/read")
  markRead(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.notificationsService.markRead(id, req.tenantId);
  }
}
