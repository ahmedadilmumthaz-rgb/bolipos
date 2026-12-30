import { IsString, IsNumber } from "class-validator";

export class AdjustStockDto {
  @IsString()
  productId!: string;

  @IsNumber()
  quantity!: number;

  @IsString()
  type!: string;
}
