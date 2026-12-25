import { IsString, IsArray, IsOptional, IsNumber, ValidateNested } from "class-validator";
import { Type } from "class-transformer";

export class CreateReceiptItemDto {
  @IsString()
  purchaseOrderItemId!: string;

  @IsString()
  productId!: string;

  @IsNumber()
  quantityReceived!: number;

  @IsNumber()
  unitCost!: number;
}

export class CreateGoodsReceiptDto {
  @IsString()
  purchaseOrderId!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateReceiptItemDto)
  items!: CreateReceiptItemDto[];

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  invoiceNumber?: string;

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
}
