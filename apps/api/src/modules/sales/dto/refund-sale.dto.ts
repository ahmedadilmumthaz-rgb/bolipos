import { IsOptional, IsString, IsArray, ValidateNested, IsNumber, Min } from "class-validator";
import { Type } from "class-transformer";

class RefundItemDto {
  @IsString()
  saleItemId!: string;

  @IsNumber()
  @Min(0.001)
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
