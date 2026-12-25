import { Controller, Get, Post, Put, Delete, Param, Body, Query, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { InvoicesService } from "./invoices.service";
import { CreateInvoiceDto, CreateInvoiceFromSalesDto, UpdateInvoiceStatusDto } from "./dto/invoice.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Permissions(PERMISSIONS.CAN_MANAGE_FINANCE)
@Controller("invoices")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class InvoicesController {
  constructor(private invoicesService: InvoicesService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest, @Query("status") status?: string) {
    return this.invoicesService.findAll(req.tenantId, status);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.invoicesService.findOne(id, req.tenantId);
  }

  @Post()
  create(@Body() body: CreateInvoiceDto, @Req() req: AuthenticatedRequest) {
    return this.invoicesService.create(req.tenantId, req.user.id, body, req.outletId);
  }

  @Post("from-quote/:quoteId")
  createFromQuote(@Param("quoteId") quoteId: string, @Req() req: AuthenticatedRequest) {
    return this.invoicesService.createFromQuote(req.tenantId, quoteId, req.outletId);
  }

  @Post("from-sales")
  createFromSales(@Body() body: CreateInvoiceFromSalesDto, @Req() req: AuthenticatedRequest) {
    return this.invoicesService.createFromSales(req.tenantId, req.user.id, body, req.outletId);
  }

  @Put(":id/status")
  updateStatus(@Param("id") id: string, @Body() body: UpdateInvoiceStatusDto, @Req() req: AuthenticatedRequest) {
    return this.invoicesService.updateStatus(id, req.tenantId, body.status);
  }

  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.invoicesService.remove(id, req.tenantId);
  }
}
