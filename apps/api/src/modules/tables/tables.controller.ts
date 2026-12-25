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
import { TablesService } from "./tables.service";
import { CreateTableDto } from "./dto/create-table.dto";
import { UpdateTableDto } from "./dto/update-table.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller("tables")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class TablesController {
  constructor(private tablesService: TablesService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest, @Query("outletId") outletId?: string, @Query("floorId") floorId?: string) {
    return this.tablesService.findAll(req.tenantId, outletId, floorId);
  }

  @Get("durations")
  getDurations(@Req() req: AuthenticatedRequest) {
    return this.tablesService.getDurations(req.tenantId);
  }

  @Get("occupancy")
  getOccupancy(@Req() req: AuthenticatedRequest, @Query("outletId") outletId?: string) {
    return this.tablesService.getOccupancy(req.tenantId, outletId);
  }

  @Get("floors")
  findAllFloors(@Req() req: AuthenticatedRequest, @Query("outletId") outletId?: string) {
    return this.tablesService.findAllFloors(req.tenantId, outletId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post("floors")
  createFloor(@Body() body: { name: string; width?: number; height?: number }, @Req() req: AuthenticatedRequest) {
    return this.tablesService.createFloor(req.tenantId, req.outletId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Put("floors/:id")
  updateFloor(@Param("id") id: string, @Body() body: { name?: string; width?: number; height?: number; sortOrder?: number }, @Req() req: AuthenticatedRequest) {
    return this.tablesService.updateFloor(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Delete("floors/:id")
  removeFloor(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.removeFloor(id, req.tenantId);
  }

  @Get("floors/:id/full")
  getFloorFull(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.getFloorFull(req.tenantId, id);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post("floors/:floorId/objects")
  createObject(
    @Param("floorId") floorId: string,
    @Body() body: { type: string; label?: string; color?: string; x?: number; y?: number; width?: number; height?: number; rotation?: number },
    @Req() req: AuthenticatedRequest
  ) {
    return this.tablesService.createObject(req.tenantId, floorId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Put("objects/:id")
  updateObject(
    @Param("id") id: string,
    @Body() body: { type?: string; label?: string; color?: string; x?: number; y?: number; width?: number; height?: number; rotation?: number },
    @Req() req: AuthenticatedRequest
  ) {
    return this.tablesService.updateObject(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Delete("objects/:id")
  removeObject(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.removeObject(id, req.tenantId);
  }

  @Get("sections")
  findAllSections(@Req() req: AuthenticatedRequest, @Query("outletId") outletId?: string, @Query("floorId") floorId?: string) {
    return this.tablesService.findAllSections(req.tenantId, outletId, floorId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post("sections")
  createSection(@Body() body: { name: string; color?: string; floorId?: string }, @Req() req: AuthenticatedRequest) {
    return this.tablesService.createSection(req.tenantId, req.outletId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Put("sections/:id")
  updateSection(@Param("id") id: string, @Body() body: { name?: string; color?: string; floorId?: string }, @Req() req: AuthenticatedRequest) {
    return this.tablesService.updateSection(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Delete("sections/:id")
  removeSection(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.removeSection(id, req.tenantId);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.findOne(id, req.tenantId);
  }

  @Get(":id/activities")
  getActivities(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.getActivities(id, req.tenantId);
  }

  @Get(":id/timeline")
  getTimeline(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.getTimeline(id, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post()
  create(@Body() body: CreateTableDto, @Req() req: AuthenticatedRequest) {
    return this.tablesService.create(req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Put(":id")
  update(@Param("id") id: string, @Body() body: UpdateTableDto, @Req() req: AuthenticatedRequest) {
    return this.tablesService.update(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Put(":id/status")
  updateStatus(
    @Param("id") id: string,
    @Body("status") status: string,
    @Req() req: AuthenticatedRequest
  ) {
    return this.tablesService.updateStatus(id, req.tenantId, status);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Put(":id/waiter")
  assignWaiter(
    @Param("id") id: string,
    @Body("waiterId") waiterId: string,
    @Req() req: AuthenticatedRequest
  ) {
    return this.tablesService.assignWaiter(id, req.tenantId, waiterId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post(":id/bill")
  requestBill(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.requestBill(id, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post(":id/cleaning")
  requestCleaning(@Param("id") id: string, @Req() req: AuthenticatedRequest, @Body("cleanerName") cleanerName?: string) {
    return this.tablesService.requestCleaning(id, req.tenantId, cleanerName);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Put(":id/cleaner")
  assignCleaner(@Param("id") id: string, @Body("cleanerName") cleanerName: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.assignCleaner(id, req.tenantId, cleanerName);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post(":id/cleaning/complete")
  completeCleaning(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.completeCleaning(id, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post(":id/generate-qr")
  generateQr(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.generateQr(id, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post(":id/merge")
  merge(@Param("id") id: string, @Body("targetId") targetId: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.merge(req.tenantId, id, targetId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post(":id/split")
  split(@Param("id") id: string, @Body("newTableName") newTableName: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.split(req.tenantId, id, newTableName);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post(":id/transfer")
  transfer(@Param("id") id: string, @Body("targetId") targetId: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.transfer(req.tenantId, id, targetId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.tablesService.remove(id, req.tenantId);
  }
}
