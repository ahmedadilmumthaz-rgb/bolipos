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
import { ReservationsService } from "./reservations.service";
import { CreateReservationDto } from "./dto/create-reservation.dto";
import { UpdateReservationDto } from "./dto/update-reservation.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller("reservations")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class ReservationsController {
  constructor(private reservationsService: ReservationsService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest, @Query("date") date?: string) {
    return this.reservationsService.findAll(req.tenantId, date);
  }

  @Get("conflicts")
  conflicts(@Req() req: AuthenticatedRequest, @Query("date") date?: string) {
    return this.reservationsService.getConflicts(req.tenantId, date);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post("reconcile-no-shows")
  reconcileNoShows(@Req() req: AuthenticatedRequest) {
    return this.reservationsService.reconcileNoShows(req.tenantId);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.reservationsService.findOne(id, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post()
  create(@Body() body: CreateReservationDto, @Req() req: AuthenticatedRequest) {
    return this.reservationsService.create(req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Put(":id")
  update(
    @Param("id") id: string,
    @Body() body: UpdateReservationDto,
    @Req() req: AuthenticatedRequest
  ) {
    return this.reservationsService.update(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Put(":id/status")
  updateStatus(
    @Param("id") id: string,
    @Body("status") status: string,
    @Req() req: AuthenticatedRequest
  ) {
    return this.reservationsService.updateStatus(id, req.tenantId, status);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.reservationsService.remove(id, req.tenantId);
  }
}
