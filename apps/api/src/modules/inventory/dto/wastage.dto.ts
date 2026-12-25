import { IsString, IsInt, IsOptional } from "class-validator";

export class WastageDto {
  @IsString()
  productId!: string;

  @IsInt()
  quantity!: number;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  outletId?: string;
}
