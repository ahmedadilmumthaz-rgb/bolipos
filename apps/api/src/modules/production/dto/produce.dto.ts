import { IsString, IsInt, IsOptional, Min } from "class-validator";

export class ProduceDto {
  @IsString()
  productId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  @IsOptional()
  @IsString()
  batchRef?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}