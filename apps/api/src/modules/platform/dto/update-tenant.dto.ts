import { IsOptional, IsString, IsArray, IsNumber, IsBoolean, IsInt } from "class-validator";
import { PartialType } from "@nestjs/mapped-types";

export class UpdateTenantDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() status?: string;  // active, trial, suspended, expired, archived
  @IsOptional() @IsString() planId?: string;
  @IsOptional() @IsArray() modules?: string[];
  @IsOptional() @IsString() expiryDate?: string;
}

export class CreatePlanDto {
  @IsString() name!: string;
  @IsOptional() maxUsers?: number;
  @IsOptional() maxOutlets?: number;
  @IsOptional() @IsArray() modules?: string[];
  @IsOptional() monthlyPrice?: number;
}

export class CreateMasterProductDto {
  @IsString() barcode!: string;
  @IsString() name!: string;
  @IsOptional() @IsString() brand?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() sku?: string;
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsNumber() taxRate?: number;
  @IsOptional() @IsNumber() sellingPrice?: number;
  @IsOptional() @IsNumber() costPrice?: number;
  @IsOptional() @IsBoolean() trackStock?: boolean;
  @IsOptional() @IsBoolean() isTaxable?: boolean;
  @IsOptional() @IsInt() reorderLevel?: number;
  @IsOptional() @IsInt() targetStock?: number;
  @IsOptional() @IsInt() minimumOrderQty?: number;
  @IsOptional() @IsInt() orderMultiple?: number;
  @IsOptional() @IsString() tags?: string;
  @IsOptional() @IsString() fallbackColor?: string;
}

export class UpdateMasterProductDto extends PartialType(CreateMasterProductDto) {}
