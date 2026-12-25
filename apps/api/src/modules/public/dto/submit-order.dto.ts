import { IsString, IsArray, ValidateNested, IsOptional, IsInt, Min } from "class-validator";
import { Type } from "class-transformer";

class OrderItemDto {
  @IsString()
  productId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  @IsOptional()
  @IsString()
  modifiers?: string;
}

export class SubmitOrderDto {
  @IsString()
  tenantSlug!: string;

  @IsString()
  tableHash!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items!: OrderItemDto[];

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
