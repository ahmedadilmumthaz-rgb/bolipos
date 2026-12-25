import { IsString, IsOptional, IsNumber } from "class-validator";

export class CreateKitchenStationDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsNumber()
  sortOrder?: number;
}
