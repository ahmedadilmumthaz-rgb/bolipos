import { IsOptional, IsString, IsNumber } from "class-validator";

export class UpdateModifierDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsNumber()
  price?: number;
}
