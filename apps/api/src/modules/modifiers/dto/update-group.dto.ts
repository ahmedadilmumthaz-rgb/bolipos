import { PartialType } from "@nestjs/mapped-types";
import { CreateModifierGroupDto } from "./create-group.dto";

export class UpdateModifierGroupDto extends PartialType(CreateModifierGroupDto) {}
