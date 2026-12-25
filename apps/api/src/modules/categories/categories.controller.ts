import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  Req,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Permissions } from "../../common/roles.guard";
import { PERMISSIONS } from "../../common/permissions";
import { TenantGuard } from "../../common/tenant.guard";
import { CategoriesService } from "./categories.service";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Controller("categories")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class CategoriesController {
  constructor(private categoriesService: CategoriesService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.categoriesService.findAll(req.tenantId);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Post()
  create(@Body() body: { name: string; sortOrder?: number }, @Req() req: AuthenticatedRequest) {
    return this.categoriesService.create(req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Put(":id")
  update(@Param("id") id: string, @Body() body: { name?: string; sortOrder?: number }, @Req() req: AuthenticatedRequest) {
    return this.categoriesService.update(id, req.tenantId, body);
  }

  @Permissions(PERMISSIONS.CAN_MANAGE_INVENTORY)
  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.categoriesService.remove(id, req.tenantId);
  }
}
