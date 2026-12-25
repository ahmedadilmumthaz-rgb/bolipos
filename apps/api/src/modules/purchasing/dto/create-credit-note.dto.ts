import { IsString, IsOptional, IsNumber, IsDateString, Min } from "class-validator";

export class CreateCreditNoteDto {
  @IsString()
  supplierReturnId!: string;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  amount?: number;

  @IsOptional()
  @IsDateString()
  issuedDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ApplyCreditNoteDto {
  @IsString()
  purchaseOrderId!: string;

  @IsNumber()
  @Min(0.01)
  amount!: number;
}