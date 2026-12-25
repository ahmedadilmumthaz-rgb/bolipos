import { IsArray, IsString, IsInt, Min, ValidateNested } from "class-validator";
import { Type } from "class-transformer";

class ReturnItemDto {
  @IsString()
  purchaseOrderItemId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

export class CreateReturnDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReturnItemDto)
  items!: ReturnItemDto[];

  @IsString()
  reason!: string;
}
