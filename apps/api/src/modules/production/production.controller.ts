import { Controller, Get, Post, Body, Param, Query, UseGuards, Req } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { TenantGuard } from "../../common/tenant.guard";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { ProductionService } from "./production.service";
import { ProduceDto } from "./dto/produce.dto";

@Controller("production")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class ProductionController {
  constructor(private productionService: ProductionService) {}

  @Get("products")
  productsWithRecipes(@Req() req: AuthenticatedRequest) {
    return this.productionService.productsWithRecipes(req.tenantId);
  }

  @Get(":id")
  getRun(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.productionService.findOne(id, req.tenantId);
  }

  @Get()
  getRuns(
    @Req() req: AuthenticatedRequest,
    @Query("skip") skip?: string,
    @Query("take") take?: string
  ) {
    return this.productionService.findAll(
      req.tenantId,
      req.outletId,
      skip ? parseInt(skip, 10) : 0,
      take ? parseInt(take, 10) : 50
    );
  }

  @Post()
  @Permissions(PERMISSIONS.CAN_ADJUST_INVENTORY)
  produce(@Body() body: ProduceDto, @Req() req: AuthenticatedRequest) {
    return this.productionService.produce(req.tenantId, body, req.outletId, req.user.id);
  }
}