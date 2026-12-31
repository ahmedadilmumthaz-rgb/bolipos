import { IsArray, IsString, Min, ValidateNested, IsOptional, IsNumber } from "class-validator";
import { Type } from "class-transformer";

class ReturnItemDto {
  @IsOptional() @IsString() purchaseOrderItemId?: string;
  @IsOptional() @IsString() goodsReceiptItemId?: string;
  @IsNumber() @Min(0.0001) quantity!: number;
}

export class CreateReturnDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReturnItemDto)
  items!: ReturnItemDto[];

  @IsString()
  reason!: string;

  @IsOptional() @IsString() goodsReceiptId?: string;
  @IsOptional() @IsString() authorizationRef?: string;
}
