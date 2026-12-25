import { IsString, IsOptional, IsInt, Min, IsNumber, IsBoolean } from "class-validator";

export class CreateTierDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  minPoints?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minSpend?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  multiplier?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
