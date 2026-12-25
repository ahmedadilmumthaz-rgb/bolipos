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
import { IngredientsService } from "./ingredients.service";
import { CreateIngredientDto } from "./dto/create-ingredient.dto";
import { UpdateIngredientDto } from "./dto/update-ingredient.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Permissions(PERMISSIONS.CAN_MANAGE_PRODUCTION)
@Controller("ingredients")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class IngredientsController {
  constructor(private ingredientsService: IngredientsService) {}

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.ingredientsService.findAll(req.tenantId);
  }

  @Get(":id")
  findOne(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.ingredientsService.findOne(id, req.tenantId);
  }

  @Post()
  create(@Body() body: CreateIngredientDto, @Req() req: AuthenticatedRequest) {
    return this.ingredientsService.create(req.tenantId, body);
  }

  @Put(":id")
  update(@Param("id") id: string, @Body() body: UpdateIngredientDto, @Req() req: AuthenticatedRequest) {
    return this.ingredientsService.update(id, req.tenantId, body);
  }

  @Delete(":id")
  remove(@Param("id") id: string, @Req() req: AuthenticatedRequest) {
    return this.ingredientsService.remove(id, req.tenantId);
  }
}
