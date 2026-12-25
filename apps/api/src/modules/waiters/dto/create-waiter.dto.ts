import { IsString, IsEmail, IsOptional } from "class-validator";

export class CreateWaiterDto {
  @IsString()
  name!: string;

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  phone?: string;
}
