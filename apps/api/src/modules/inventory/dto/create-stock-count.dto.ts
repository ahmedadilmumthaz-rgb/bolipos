import { IsString, IsOptional, IsArray, ValidateNested, IsInt } from "class-validator";
import { Type } from "class-transformer";

export class StockCountItemDto {
  @IsString()
  productId!: string;

  @IsInt()
  countedQty!: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateStockCountDto {
  @IsOptional()
  @IsString()
  outletId?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StockCountItemDto)
  items?: StockCountItemDto[];
}
