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
import { ModifiersService } from "./modifiers.service";
import { CreateModifierGroupDto } from "./dto/create-group.dto";
import { UpdateModifierGroupDto } from "./dto/update-group.dto";
import { AddModifierDto } from "./dto/add-modifier.dto";
import { UpdateModifierDto } from "./dto/update-modifier.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller("modifiers")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class ModifiersController {
  constructor(private modifiersService: ModifiersService) {}

  @Get("groups")
  getGroups(@Req() req: AuthenticatedRequest, @Query("productId") productId?: string) {
    return this.modifiersService.getGroups(req.tenantId, productId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post("groups")
  createGroup(@Body() body: CreateModifierGroupDto, @Req() req: AuthenticatedRequest) {
    return this.modifiersService.createGroup(req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Put("groups/:id")
  updateGroup(
    @Param("id") id: string,
    @Body() body: UpdateModifierGroupDto,
    @Req() req: AuthenticatedRequest
  ) {
    return this.modifiersService.updateGroup(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Delete("groups/:id")
  removeGroup(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.modifiersService.removeGroup(id, req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post("modifier")
  addModifier(@Body() body: AddModifierDto, @Req() req: AuthenticatedRequest) {
    return this.modifiersService.addModifier(
      body.groupId,
      req.tenantId,
      body
    );
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Put("modifier/:id")
  updateModifier(
    @Param("id") id: string,
    @Body() body: UpdateModifierDto,
    @Req() req: AuthenticatedRequest
  ) {
    return this.modifiersService.updateModifier(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Delete("modifier/:id")
  removeModifier(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.modifiersService.removeModifier(id, req.tenantId);
  }
}
