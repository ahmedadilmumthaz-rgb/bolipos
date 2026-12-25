import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { KitchenService } from "./kitchen.service";
import { CreateKitchenOrderDto } from "./dto/create-kitchen-order.dto";
import { CreateKitchenStationDto } from "./dto/create-kitchen-station.dto";
import { UpdateKitchenStationDto } from "./dto/update-kitchen-station.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Permissions(PERMISSIONS.CAN_MANAGE_KITCHEN)
@Controller("kitchen")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class KitchenController {
  constructor(private kitchenService: KitchenService) {}

  // ── Stations (must be before :id routes) ───────────────

  @Get("stations/all")
  findAllStations(@Req() req: AuthenticatedRequest) {
    return this.kitchenService.findAllStations(req.tenantId);
  }

  @Post("stations")
  createStation(@Body() body: CreateKitchenStationDto, @Req() req: AuthenticatedRequest) {
    return this.kitchenService.createStation(req.tenantId, body);
  }

  @Put("stations/:id")
  updateStation(
    @Param("id") id: string,
    @Body() body: UpdateKitchenStationDto,
    @Req() req: AuthenticatedRequest
  ) {
    return this.kitchenService.updateStation(req.tenantId, id, body);
  }

  @Delete("stations/:id")
  deleteStation(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.kitchenService.deleteStation(req.tenantId, id);
  }

  // ── Orders ─────────────────────────────────────────────

  @Get()
  findAll(
    @Req() req: AuthenticatedRequest,
    @Query("status") status?: string,
    @Query("stationId") stationId?: string
  ) {
    return this.kitchenService.findAll(req.tenantId, status, stationId);
  }

  @Get("throughput-report")
  getThroughputReport(
    @Req() req: AuthenticatedRequest,
    @Query("startDate") startDate?: string,
    @Query("endDate") endDate?: string
  ) {
    return this.kitchenService.getThroughputReport(req.tenantId, req.outletId, startDate, endDate);
  }

  @Post()
  create(@Body() body: CreateKitchenOrderDto, @Req() req: AuthenticatedRequest) {
    return this.kitchenService.create(req.tenantId, body);
  }

  @Post("auto-route")
  autoRoute(
    @Body() body: { outletId?: string; items: { productId?: string; productName: string; quantity: number; modifiers?: string }[] },
    @Req() req: AuthenticatedRequest
  ) {
    return this.kitchenService.autoRoute(req.tenantId, body.outletId, body.items);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.kitchenService.findOne(id, req.tenantId);
  }

  @Put(":id/status")
  updateStatus(
    @Param("id") id: string,
    @Body("status") status: string,
    @Req() req: AuthenticatedRequest
  ) {
    return this.kitchenService.updateStatus(id, req.tenantId, status);
  }

  @Put(":id/item-status")
  updateItemStatus(
    @Param("id") id: string,
    @Body("itemIndex") itemIndex: number,
    @Body("status") status: string,
    @Req() req: AuthenticatedRequest
  ) {
    return this.kitchenService.updateItemStatus(id, req.tenantId, itemIndex, status);
  }

  @Put(":id/assign")
  assign(
    @Param("id") id: string,
    @Body("userId") userId: string,
    @Req() req: AuthenticatedRequest
  ) {
    return this.kitchenService.assign(id, req.tenantId, userId);
  }

  @Put(":id/priority")
  updatePriority(
    @Param("id") id: string,
    @Body("priority") priority: string,
    @Req() req: AuthenticatedRequest
  ) {
    return this.kitchenService.updatePriority(id, req.tenantId, priority);
  }

  @Put(":id/cancel")
  cancel(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.kitchenService.updateStatus(id, req.tenantId, "cancelled");
  }

  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.kitchenService.remove(id, req.tenantId);
  }
}
