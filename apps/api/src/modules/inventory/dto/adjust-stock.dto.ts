import { IsString, IsInt } from "class-validator";

export class AdjustStockDto {
  @IsString()
  productId!: string;

  @IsInt()
  quantity!: number;

  @IsString()
  type!: string;
}
