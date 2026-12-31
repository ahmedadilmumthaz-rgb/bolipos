import { Controller, Get, Post, Body, Param, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { SupplierPortalGuard } from "../supplier-portal/supplier-portal.guard";
import { RfqService } from "./rfq.service";

@Controller("portal/rfqs")
@UseGuards(AuthGuard("supplier-jwt"), SupplierPortalGuard)
export class PortalRfqController {
  constructor(private rfqService: RfqService) {}

  @Get()
  list(@Req() req: any) {
    return this.rfqService.portalList(req.tenantId, req.supplierId);
  }

  @Get(":id")
  detail(@Param("id") id: string, @Req() req: any) {
    return this.rfqService.portalDetail(req.tenantId, req.supplierId, id);
  }

  @Post(":id/accept")
  accept(@Param("id") id: string, @Req() req: any) {
    return this.rfqService.portalAccept(req.tenantId, req.supplierId, id);
  }

  @Post(":id/decline")
  decline(@Param("id") id: string, @Req() req: any) {
    return this.rfqService.portalDecline(req.tenantId, req.supplierId, id);
  }

  @Post(":id/quote")
  submitQuote(
    @Param("id") id: string,
    @Body() body: {
      items: { productId?: string; productName?: string; quantity?: number; unitCost: number; leadTimeDays?: number; availability?: string; notes?: string }[];
      notes?: string;
      alternatives?: string;
      attachmentUrl?: string;
      leadTimeDays?: number;
    },
    @Req() req: any,
  ) {
    return this.rfqService.portalSubmitQuote(req.tenantId, req.supplierId, id, body);
  }
}