import { IsString, IsArray, IsOptional, IsNumber, ValidateNested, Min } from "class-validator";
import { Type } from "class-transformer";

export class CreatePoItemDto {
  @IsOptional() @IsString() productId?: string;
  @IsOptional() @IsString() productName?: string;
  @IsNumber() @Min(0.0001) quantity!: number;
  @IsNumber() @Min(0) unitCost!: number;
  @IsOptional() @IsString() unitName?: string;
  @IsOptional() @IsString() purchaseUnit?: string;
  @IsOptional() @IsNumber() @Min(0.0001) conversionFactor?: number;
  @IsOptional() @IsString() notes?: string;
}

export class CreatePurchaseOrderDto {
  @IsString()
  supplierId!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreatePoItemDto)
  items!: CreatePoItemDto[];

  @IsOptional() @IsNumber() tax?: number;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() deliveryAddress?: string;
  @IsOptional() @IsString() boatName?: string;
  @IsOptional() @IsString() island?: string;
  @IsOptional() @IsString() islandCode?: string;
  @IsOptional() @IsString() contactNumber?: string;
  @IsOptional() @IsString() packageLabel?: string;
  @IsOptional() @IsString() packageInstructions?: string;
}
