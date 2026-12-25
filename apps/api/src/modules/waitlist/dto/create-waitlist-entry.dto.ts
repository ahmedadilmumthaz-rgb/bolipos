import { IsString, IsOptional, IsInt, Min } from "class-validator";

export class CreateWaitlistEntryDto {
  @IsString()
  partyName!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  partySize?: number;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
