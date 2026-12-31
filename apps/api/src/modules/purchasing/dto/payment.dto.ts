import { IsString, IsOptional, IsNumber, Min, IsDateString } from "class-validator";

export class RecordPaymentDto {
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsOptional() @IsString() method?: string;
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsDateString() paymentDate?: string;
  @IsOptional() @IsString() supplierInvoiceId?: string;
  @IsOptional() @IsString() slipUrl?: string;
  @IsOptional() @IsString() slipOriginalName?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ReviewInvoiceDto {
  @IsOptional() @IsString() reason?: string;
}
