import { IsString, IsOptional, IsNumber, IsArray, ValidateNested, IsDateString } from "class-validator";
import { Type } from "class-transformer";

export class ShipmentItemDto {
  @IsOptional() @IsString() purchaseOrderItemId?: string;
  @IsOptional() @IsString() productId?: string;
  @IsOptional() @IsString() productName?: string;
  @IsNumber() quantity!: number;
}

export class CreateShipmentDto {
  @IsString()
  purchaseOrderId!: string;

  @IsOptional() @IsString() shipmentRef?: string;
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() vesselName?: string;
  @IsOptional() @IsDateString() loadingDate?: string;
  @IsOptional() @IsDateString() expectedArrivalDate?: string;
  @IsOptional() @IsDateString() deliveryDate?: string;
  @IsOptional() @IsDateString() actualArrivalDate?: string;
  @IsOptional() @IsString() originPort?: string;
  @IsOptional() @IsString() destinationHarbour?: string;
  @IsOptional() @IsString() contactPerson?: string;
  @IsOptional() @IsString() contactNumber?: string;
  @IsOptional() @IsNumber() packageCount?: number;
  @IsOptional() @IsString() packageLabel?: string;
  @IsOptional() @IsString() loadingInstructions?: string;
  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsString() deliveryNotes?: string;
  @IsOptional() @IsString() attachmentUrl?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ShipmentItemDto) items?: ShipmentItemDto[];
}

export class UpdateShipmentDto {
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() vesselName?: string;
  @IsOptional() @IsDateString() loadingDate?: string;
  @IsOptional() @IsDateString() expectedArrivalDate?: string;
  @IsOptional() @IsDateString() deliveryDate?: string;
  @IsOptional() @IsDateString() actualArrivalDate?: string;
  @IsOptional() @IsDateString() arrivedAt?: string;
  @IsOptional() @IsDateString() collectedAt?: string;
  @IsOptional() @IsString() originPort?: string;
  @IsOptional() @IsString() destinationHarbour?: string;
  @IsOptional() @IsString() contactPerson?: string;
  @IsOptional() @IsString() contactNumber?: string;
  @IsOptional() @IsNumber() packageCount?: number;
  @IsOptional() @IsString() packageLabel?: string;
  @IsOptional() @IsString() loadingInstructions?: string;
  @IsOptional() @IsString() note?: string;
  @IsOptional() @IsString() deliveryNotes?: string;
  @IsOptional() @IsString() attachmentUrl?: string;
  @IsOptional() @IsString() inspectionNotes?: string;
  @IsOptional() @IsString() shipmentRef?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ShipmentItemDto) items?: ShipmentItemDto[];
}
