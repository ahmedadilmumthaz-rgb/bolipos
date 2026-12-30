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
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsString() tags?: string;
}

export class UpdateMasterProductDto extends PartialType(CreateMasterProductDto) {}
