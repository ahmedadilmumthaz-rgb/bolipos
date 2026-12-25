import { IsString, IsInt, IsOptional, IsArray, ValidateNested, Min } from "class-validator";
import { Type } from "class-transformer";

export class TransferItemDto {
  @IsString()
  productId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

export class CreateTransferDto {
  @IsOptional()
  @IsString()
  sourceOutletId?: string;

  @IsOptional()
  @IsString()
  destOutletId?: string;

  @IsOptional()
  @IsString()
  productId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TransferItemDto)
  items?: TransferItemDto[];

  @IsOptional()
  @IsString()
  notes?: string;
}