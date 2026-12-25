import { IsString, IsOptional, IsNumber, IsBoolean, IsArray, ValidateNested, Min } from "class-validator";
import { Type } from "class-transformer";

class DirectReceiptItemDto {
  @IsString()
  productId!: string;

  @IsNumber()
  @Min(1)
  quantityReceived!: number;

  @IsNumber()
  @Min(0)
  unitCost!: number;
}

export class CreateDirectReceiptDto {
  @IsString()
  invoiceNumber!: string;

  @IsOptional()
  @IsString()
  invoiceDate?: string;

  @IsOptional()
  @IsNumber()
  subtotalExclGst?: number;

  @IsOptional()
  @IsNumber()
  gstAmount?: number;

  @IsOptional()
  @IsNumber()
  freightCost?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  unitPriceIncludesTax?: boolean;

  @IsOptional()
  @IsBoolean()
  allocateCosts?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DirectReceiptItemDto)
  items!: DirectReceiptItemDto[];
}
