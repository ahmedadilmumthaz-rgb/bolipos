import { IsString, IsOptional, IsNumber, IsIn } from "class-validator";

export class CreateKitchenOrderDto {
  @IsOptional()
  @IsString()
  saleId?: string;

  @IsOptional()
  @IsString()
  tableName?: string;

  @IsString()
  items!: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  stationId?: string;

  @IsOptional()
  @IsString()
  outletId?: string;

  @IsOptional()
  @IsString()
  @IsIn(["low", "normal", "high", "urgent"])
  priority?: string;

  @IsOptional()
  @IsNumber()
  estimatedPrepMinutes?: number;
}
