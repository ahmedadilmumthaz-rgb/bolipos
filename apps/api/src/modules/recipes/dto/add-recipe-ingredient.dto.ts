import { IsString, IsNumber } from "class-validator";

export class AddRecipeIngredientDto {
  @IsString()
  ingredientId!: string;

  @IsNumber()
  quantity!: number;
}
