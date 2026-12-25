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
import { WaitlistService } from "./waitlist.service";
import { CreateWaitlistEntryDto } from "./dto/create-waitlist-entry.dto";
import { UpdateWaitlistEntryDto } from "./dto/update-waitlist-entry.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller("waitlist")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class WaitlistController {
  constructor(private waitlistService: WaitlistService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest, @Query("status") status?: string) {
    return this.waitlistService.findAll(req.tenantId, status, req.outletId);
  }

  @Get("promotions")
  getPromotions(@Req() req: AuthenticatedRequest) {
    return this.waitlistService.getPromotions(req.tenantId, req.outletId);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.waitlistService.findOne(id, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post()
  create(@Body() body: CreateWaitlistEntryDto, @Req() req: AuthenticatedRequest) {
    return this.waitlistService.create(req.tenantId, req.outletId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Put(":id")
  update(@Param("id") id: string, @Body() body: UpdateWaitlistEntryDto, @Req() req: AuthenticatedRequest) {
    return this.waitlistService.update(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Put(":id/status")
  updateStatus(
    @Param("id") id: string,
    @Body() body: { status: string; tableId?: string },
    @Req() req: AuthenticatedRequest
  ) {
    return this.waitlistService.updateStatus(id, req.tenantId, body.status, body.tableId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Post(":id/promote")
  promote(
    @Param("id") id: string,
    @Body() body: { action: string; tableId?: string },
    @Req() req: AuthenticatedRequest
  ) {
    return this.waitlistService.promote(id, req.tenantId, body.action, body.tableId, req.user?.id);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_RESERVATIONS)
  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.waitlistService.remove(id, req.tenantId);
  }
}
