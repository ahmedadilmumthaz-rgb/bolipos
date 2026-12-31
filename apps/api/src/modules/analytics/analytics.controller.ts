import { Controller, Get, Param, Query, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { AnalyticsService } from "./analytics.service";

@Permissions(PERMISSIONS.CAN_VIEW_REPORTS)
@Controller("analytics")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class AnalyticsController {
  constructor(private analyticsService: AnalyticsService) {}

  @Get("dashboard")
  dashboard(
    @Req() req: AuthenticatedRequest,
    @Query("date") date?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.analyticsService.dashboard(req.tenantId, outletId || undefined, date);
  }

  @Get("summary")
  summary(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("date") date?: string,
    @Query("outletId") outletId?: string,
  ) {
    return this.analyticsService.summary(req.tenantId, outletId || undefined, startDate, endDate, date);
  }

  @Get("employees")
  employees(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.analyticsService.employees(req.tenantId, outletId || undefined, startDate, endDate);
  }

  @Get("kitchen")
  kitchen(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.analyticsService.kitchen(req.tenantId, outletId || undefined, startDate, endDate);
  }

  @Get("restaurant")
  restaurant(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.analyticsService.restaurant(req.tenantId, outletId || undefined, startDate, endDate);
  }

  @Get("sales")
  sales(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.analyticsService.sales(req.tenantId, outletId || undefined, startDate, endDate);
  }

  @Get("customers")
  customers(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.analyticsService.customers(req.tenantId, outletId || undefined, startDate, endDate);
  }

  @Get("inventory")
  inventory(
    @Req() req: AuthenticatedRequest,
    @Query("outletId") outletId?: string
  ) {
    return this.analyticsService.inventory(req.tenantId, outletId || undefined);
  }

  @Get("executive")
  executive(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.analyticsService.executive(req.tenantId, outletId || undefined, startDate, endDate);
  }

  @Get("timeline")
  timeline(
    @Req() req: AuthenticatedRequest,
    @Query("date") date?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.analyticsService.timeline(req.tenantId, outletId || undefined, date);
  }

  @Get("employees/:id")
  employeeDetail(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string,
    @Query("outletId") outletId?: string
  ) {
    return this.analyticsService.employeeDetail(req.tenantId, id, outletId || undefined, startDate, endDate);
  }
}
