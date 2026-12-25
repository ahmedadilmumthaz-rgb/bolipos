import {
  Controller,
  Get,
  Post,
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
import { RecipesService } from "./recipes.service";
import { AddRecipeIngredientDto } from "./dto/add-recipe-ingredient.dto";
import { AuthenticatedRequest } from "../../common/authenticated-request";

@Permissions(PERMISSIONS.CAN_MANAGE_PRODUCTION)
@Controller("products/:productId/recipe")
@UseGuards(AuthGuard("jwt"), TenantGuard)
export class RecipesController {
  constructor(private recipesService: RecipesService) {}

  @Get()
  findByProduct(@Param("productId") productId: string, @Req() req: AuthenticatedRequest) {
    return this.recipesService.findByProduct(productId, req.tenantId);
  }

  @Post()
  addIngredient(
    @Param("productId") productId: string,
    @Body() body: AddRecipeIngredientDto,
    @Req() req: AuthenticatedRequest
  ) {
    return this.recipesService.addIngredient(
      productId,
      req.tenantId,
      body.ingredientId,
      body.quantity
    );
  }

  @Delete(":ingredientId")
  removeIngredient(
    @Param("productId") productId: string,
    @Param("ingredientId") ingredientId: string,
    @Req() req: AuthenticatedRequest
  ) {
    return this.recipesService.removeIngredient(
      productId,
      req.tenantId,
      ingredientId
    );
  }
}
