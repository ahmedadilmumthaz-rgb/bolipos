import { IsString, IsOptional, IsNumber } from "class-validator";

export class UpdateKitchenStationDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsNumber()
  sortOrder?: number;
}
