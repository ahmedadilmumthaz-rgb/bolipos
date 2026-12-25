import { IsString, IsEmail, MinLength, IsOptional } from "class-validator";

export class RegisterDto {
  @IsString()
  tenantName!: string;

  @IsString()
  name!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(6)
  password!: string;

  @IsOptional()
  @IsString()
  businessType?: string;
}
