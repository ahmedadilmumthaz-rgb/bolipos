import { IsString, IsNumber, IsOptional } from "class-validator";

export class CashEventDto {
  @IsString()
  type!: string;

  @IsNumber()
  amount!: number;

  @IsOptional()
  @IsString()
  reason?: string;
}
