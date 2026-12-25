import { IsObject, IsOptional, IsString } from "class-validator";

export class CloseRegisterDto {
  @IsObject()
  closingDenominations!: Record<string, number>;

  @IsOptional()
  @IsString()
  notes?: string;
}
