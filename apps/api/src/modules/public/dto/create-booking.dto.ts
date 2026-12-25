import { IsString, IsOptional, IsInt, Min } from "class-validator";

export class CreateBookingDto {
  @IsString()
  tenantSlug!: string;

  @IsString()
  outletId!: string;

  @IsString()
  tableId!: string;

  @IsString()
  customerName!: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsInt()
  @Min(1)
  guestCount!: number;

  @IsString()
  date!: string;

  @IsString()
  time!: string;

  @IsOptional()
  @IsString()
  note?: string;
}
