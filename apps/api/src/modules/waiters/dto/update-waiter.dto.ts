import { PartialType } from "@nestjs/mapped-types";
import { IsOptional, IsBoolean } from "class-validator";
import { CreateWaiterDto } from "./create-waiter.dto";

export class UpdateWaiterDto extends PartialType(CreateWaiterDto) {
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
