import {
  IsString, IsArray, IsOptional, IsNumber, ValidateNested, IsBoolean, IsIn, Min, IsDateString,
} from "class-validator";
import { Type } from "class-transformer";

export class NewReceiptProductDto {
  @IsString()
  name!: string;

  @IsOptional() @IsString() sku?: string;
  @IsOptional() @IsString() barcode?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() categoryId?: string;
  @IsOptional() @IsString() categoryName?: string;
  @IsOptional() @IsString() brandId?: string;
  @IsOptional() @IsString() brandName?: string;
  @IsOptional() @IsString() unitId?: string;
  @IsOptional() @IsString() unitName?: string;
  @IsOptional() @IsString() type?: string;
  @IsOptional() @IsString() tags?: string;
  @IsOptional() @IsString() image?: string;
  @IsOptional() @IsString() taxGroupId?: string;
  @IsOptional() @IsNumber() @Min(0) sellingPrice?: number;
  @IsOptional() @IsNumber() @Min(0) tax?: number;
  @IsOptional() @IsBoolean() isTaxable?: boolean;
  @IsOptional() @IsBoolean() isWeighted?: boolean;
  @IsOptional() @IsBoolean() trackStock?: boolean;
}

export class ReceiptExpenseDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  type?: string; // freight | handling | customs | other

  @IsNumber()
  @Min(0)
  amount!: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ReceiptLineDto {
  @IsOptional() @IsString() purchaseOrderItemId?: string;
  @IsOptional() @IsString() productId?: string;
  @IsOptional() @IsString() productName?: string;
  @IsOptional() @IsNumber() quantityReceived?: number;
  @IsOptional() @IsNumber() acceptedQuantity?: number;
  @IsOptional() @IsNumber() damagedQuantity?: number;
  @IsOptional() @IsNumber() missingQuantity?: number;
  @IsOptional() @IsNumber() rejectedQuantity?: number;
  @IsOptional() @IsString() purchaseUnit?: string;
  @IsOptional() @IsNumber() conversionFactor?: number;
  @IsNumber() unitCost!: number;
  @IsOptional() @IsString() inspectionNotes?: string;
  @IsOptional() @IsString() photoUrl?: string;
  @IsOptional() @IsString() batchNumber?: string;
  @IsOptional() @IsDateString() expiryDate?: string;
  @IsOptional() @IsNumber() manualExpenseAllocation?: number;
  @IsOptional() @IsNumber() newSellingPrice?: number;
  @IsOptional() @IsBoolean() updateSellingPrice?: boolean;
  @IsOptional() @ValidateNested() @Type(() => NewReceiptProductDto) newProduct?: NewReceiptProductDto;
  @IsOptional() @IsString() notes?: string;
}

export class CreateGoodsReceiptDto {
  @IsOptional() @IsString() purchaseOrderId?: string;
  @IsOptional() @IsString() supplierId?: string;
  @IsOptional() @IsString() supplierInvoiceId?: string;
  @IsOptional() @IsString() shipmentId?: string;
  @IsOptional() @IsString() outletId?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiptLineDto)
  items!: ReceiptLineDto[];

  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() invoiceNumber?: string;
  @IsOptional() @IsDateString() invoiceDate?: string;
  @IsOptional() @IsNumber() subtotalExclGst?: number;
  @IsOptional() @IsNumber() gstAmount?: number;
  @IsOptional() @IsNumber() freightCost?: number;
  @IsOptional() @IsNumber() otherCosts?: number;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsBoolean() unitPriceIncludesTax?: boolean;
  @IsOptional() @IsBoolean() allocateCosts?: boolean;
  @IsOptional() @IsBoolean() taxRecoverable?: boolean;
  @IsOptional() @IsIn(["value", "quantity", "manual"]) allocationMethod?: "value" | "quantity" | "manual";
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ReceiptExpenseDto) expenses?: ReceiptExpenseDto[];
  @IsOptional() @IsString() overrideReason?: string;
  @IsOptional() @IsString() idempotencyKey?: string;
}

// Backward-compatible alias used by earlier callers.
export class CreateReceiptItemDto extends ReceiptLineDto {
  @IsString() purchaseOrderItemId!: string;
  @IsString() productId!: string;
}
