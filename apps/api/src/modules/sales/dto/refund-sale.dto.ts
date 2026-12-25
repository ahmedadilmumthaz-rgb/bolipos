import { IsOptional, IsString, IsArray, ValidateNested, IsInt, Min } from "class-validator";
import { Type } from "class-transformer";

class RefundItemDto {
  @IsString()
  saleItemId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

export class RefundSaleDto {
  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RefundItemDto)
  items?: RefundItemDto[];
}
