import { IsString, IsInt, Min, IsOptional } from "class-validator";

export class RedeemPointsDto {
  @IsString()
  customerId!: string;

  @IsInt()
  @Min(1)
  points!: number;

  @IsOptional()
  @IsString()
  saleId?: string;
}
