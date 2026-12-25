import { IsString, IsOptional, IsArray, ValidateNested, IsNumber, Min } from "class-validator";
import { Type } from "class-transformer";

export class JournalLineDto {
  @IsString()
  accountId!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsNumber()
  debit!: number;

  @IsNumber()
  credit!: number;
}

export class CreateJournalEntryDto {
  @IsOptional()
  @IsString()
  date?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  reference?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JournalLineDto)
  lines!: JournalLineDto[];
}
