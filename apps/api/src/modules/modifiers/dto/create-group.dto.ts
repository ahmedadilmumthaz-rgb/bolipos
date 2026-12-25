import { IsString, IsOptional, IsBoolean, IsInt } from "class-validator";

export class CreateModifierGroupDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  productId?: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  @IsInt()
  maxSelect?: number;

  @IsOptional()
  @IsInt()
  sortOrder?: number;
}
