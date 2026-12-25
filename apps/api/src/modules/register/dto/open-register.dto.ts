import { IsOptional, IsNumber, IsObject } from "class-validator";

export class OpenRegisterDto {
  @IsOptional()
  @IsNumber()
  openingCash?: number;

  @IsOptional()
  @IsObject()
  openingDenominations?: Record<string, number>;
}
