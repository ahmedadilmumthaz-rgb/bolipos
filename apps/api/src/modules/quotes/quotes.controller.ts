import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { QuotesService } from "./quotes.service";
import { CreateQuoteDto, UpdateQuoteDto, UpdateQuoteStatusDto } from "./dto/quote.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Permissions(PERMISSIONS.CAN_MANAGE_FINANCE)
@Controller("quotes")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class QuotesController {
  constructor(private quotesService: QuotesService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest, @Query("status") status?: string) {
    return this.quotesService.findAll(req.tenantId, status);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.quotesService.findOne(id, req.tenantId);
  }

  @Post()
  create(@Body() body: CreateQuoteDto, @Req() req: AuthenticatedRequest) {
    return this.quotesService.create(req.tenantId, body, req.outletId);
  }

  @Put(":id")
  update(@Param("id") id: string, @Body() body: UpdateQuoteDto, @Req() req: AuthenticatedRequest) {
    return this.quotesService.update(id, req.tenantId, body, req.outletId);
  }

  @Put(":id/status")
  updateStatus(@Param("id") id: string, @Body() body: UpdateQuoteStatusDto, @Req() req: AuthenticatedRequest) {
    return this.quotesService.updateStatus(id, req.tenantId, body.status);
  }

  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.quotesService.remove(id, req.tenantId);
  }
}
