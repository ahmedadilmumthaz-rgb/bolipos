import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { ExpensesService } from "./expenses.service";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Permissions(PERMISSIONS.CAN_MANAGE_FINANCE)
@Controller("expenses")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class ExpensesController {
  constructor(private expensesService: ExpensesService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest, @Query("category") category?: string, @Query("from") from?: string, @Query("to") to?: string) {
    return this.expensesService.findAll(req.tenantId, req.outletId, category, from, to);
  }

  @Get("summary")
  getSummary(@Req() req: AuthenticatedRequest, @Query("from") from?: string, @Query("to") to?: string) {
    return this.expensesService.getSummary(req.tenantId, req.outletId, from, to);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.expensesService.findOne(id, req.tenantId);
  }

  @Post()
  create(@Body() body: { category: string; amount: number; date?: string; description?: string; notes?: string }, @Req() req: AuthenticatedRequest) {
    const { category, amount, date, description, notes } = body;
    return this.expensesService.create(req.tenantId, { category, amount, date, description, notes, outletId: req.outletId });
  }

  @Put(":id")
  update(@Param("id") id: string, @Body() body: any, @Req() req: AuthenticatedRequest) {
    return this.expensesService.update(id, req.tenantId, body);
  }

  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.expensesService.remove(id, req.tenantId);
  }
}
