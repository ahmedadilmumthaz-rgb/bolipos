import { IsString, IsInt, IsOptional, IsArray, ValidateNested, Min } from "class-validator";
import { Type } from "class-transformer";

export class OutletStockRequestItemDto {
  @IsString()
  productId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

export class CreateOutletStockRequestDto {
  @IsString()
  supplyingOutletId!: string;

  @IsOptional()
  @IsString()
  requestingOutletId?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OutletStockRequestItemDto)
  items!: OutletStockRequestItemDto[];

  @IsOptional()
  @IsString()
  notes?: string;
}
