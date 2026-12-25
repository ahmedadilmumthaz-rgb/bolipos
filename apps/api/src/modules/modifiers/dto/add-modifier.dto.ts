import { IsString, IsOptional, IsNumber } from "class-validator";

export class AddModifierDto {
  @IsString()
  groupId!: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsNumber()
  price?: number;
}
