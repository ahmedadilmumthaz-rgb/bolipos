import { Controller, Get, Query, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { EmployeesService } from "./employees.service";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Permissions(PERMISSIONS.CAN_MANAGE_EMPLOYEES)
@Controller("employees")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class EmployeesController {
  constructor(private employeesService: EmployeesService) {}

  @Get("kpi")
  getKpi(
    @Req() req: AuthenticatedRequest,
    @Query("role") role?: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.employeesService.getKpi(
      req.tenantId,
      outletId || req.outletId || undefined,
      role,
      { startDate, endDate }
    );
  }
}
