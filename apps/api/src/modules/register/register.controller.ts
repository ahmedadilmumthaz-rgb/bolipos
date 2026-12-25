import { Controller, Get, Post, Param, Body, UseGuards, Req } from "@nestjs/common";
import { AuthenticatedRequest } from "../../common/authenticated-request";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { RegisterService } from "./register.service";
import { OpenRegisterDto } from "./dto/open-register.dto";
import { CloseRegisterDto } from "./dto/close-register.dto";
import { CashEventDto } from "./dto/cash-event.dto";

@Permissions(PERMISSIONS.CAN_MANAGE_REGISTER)
@Controller("register")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class RegisterController {
  constructor(private registerService: RegisterService) {}

  @Get("status")
  getStatus(@Req() req: AuthenticatedRequest) {
    return this.registerService.getStatus(req.tenantId, req.outletId);
  }

  @Get("history")
  getHistory(@Req() req: AuthenticatedRequest) {
    return this.registerService.getHistory(req.tenantId, req.outletId);
  }

  @Get("denominations")
  getDenominations(@Req() req: AuthenticatedRequest) {
    return this.registerService.getDenominations(req.tenantId, req.outletId);
  }

  @Post("open")
  open(@Body() body: OpenRegisterDto, @Req() req: AuthenticatedRequest) {
    return this.registerService.open(
      req.tenantId,
      req.outletId,
      req.user.id,
      body.openingCash,
      body.openingDenominations
    );
  }

  @Post("close")
  close(@Body() body: CloseRegisterDto, @Req() req: AuthenticatedRequest) {
    return this.registerService.close(
      req.tenantId,
      req.outletId,
      req.user.id,
      body.closingDenominations,
      body.notes
    );
  }

  @Post(":sessionId/events")
  addEvent(
    @Param("sessionId") sessionId: string,
    @Body() body: CashEventDto,
    @Req() req: AuthenticatedRequest
  ) {
    return this.registerService.addEvent(req.tenantId, sessionId, body.type, body.amount, body.reason, req.user.id);
  }

  @Get(":sessionId")
  getSession(@Param("sessionId") sessionId: string, @Req() req: AuthenticatedRequest) {
    return this.registerService.getSession(req.tenantId, sessionId);
  }

  @Get(":sessionId/events")
  getEvents(@Param("sessionId") sessionId: string, @Req() req: AuthenticatedRequest) {
    return this.registerService.getEvents(req.tenantId, sessionId);
  }
}
