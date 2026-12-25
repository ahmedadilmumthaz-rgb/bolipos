import { Controller, Get, Query, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { AuditLogsService } from "./audit-logs.service";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Permissions(PERMISSIONS.CAN_MANAGE_SETTINGS)
@Controller("audit-logs")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class AuditLogsController {
  constructor(private auditLogsService: AuditLogsService) {}

  @Get()
  findAll(
    @Req() req: AuthenticatedRequest,
    @Query("entity") entity?: string,
    @Query("action") action?: string,
    @Query("userId") userId?: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("skip") skip?: string,
    @Query("take") take?: string
  ) {
    return this.auditLogsService.findAll(req.tenantId, {
      entity,
      action,
      userId,
      startDate,
      endDate,
      skip: skip ? parseInt(skip, 10) : 0,
      take: take ? parseInt(take, 10) : 100,
    });
  }
}
