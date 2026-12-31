-- DropForeignKey
ALTER TABLE "PurchaseOrderItem" DROP CONSTRAINT "PurchaseOrderItem_productId_fkey";

-- DropForeignKey
ALTER TABLE "PurchaseRequestItem" DROP CONSTRAINT "PurchaseRequestItem_productId_fkey";

-- DropForeignKey
ALTER TABLE "RfqItem" DROP CONSTRAINT "RfqItem_productId_fkey";

-- DropForeignKey
ALTER TABLE "SupplierQuoteItem" DROP CONSTRAINT "SupplierQuoteItem_productId_fkey";

-- AlterTable
ALTER TABLE "GoodsReceipt" ADD COLUMN     "allocationMethod" TEXT NOT NULL DEFAULT 'value',
ADD COLUMN     "confirmedAt" TIMESTAMP(3),
ADD COLUMN     "createdBy" TEXT,
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'MVR',
ADD COLUMN     "idempotencyKey" TEXT,
ADD COLUMN     "otherCosts" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "shipmentId" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'confirmed',
ADD COLUMN     "supplierId" TEXT,
ADD COLUMN     "supplierInvoiceId" TEXT,
ADD COLUMN     "taxRecoverable" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "GoodsReceiptItem" ADD COLUMN     "acceptedQuantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "allocatedExpenses" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "allocatedTax" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "baseUnitQuantity" DOUBLE PRECISION,
ADD COLUMN     "conversionFactor" DOUBLE PRECISION NOT NULL DEFAULT 1,
ADD COLUMN     "damagedQuantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "inspectionNotes" TEXT,
ADD COLUMN     "isNewProduct" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "landedUnitCost" DOUBLE PRECISION,
ADD COLUMN     "missingQuantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "newAvgCost" DOUBLE PRECISION,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "photoUrl" TEXT,
ADD COLUMN     "previousAvgCost" DOUBLE PRECISION,
ADD COLUMN     "productName" TEXT,
ADD COLUMN     "purchaseUnit" TEXT,
ADD COLUMN     "rejectedQuantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "sellingPriceAfter" DOUBLE PRECISION,
ADD COLUMN     "sellingPriceBefore" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "OutletSettings" ADD COLUMN     "gstRecoverable" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ProductUnit" ADD COLUMN     "isPurchaseUnit" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN     "boatName" TEXT,
ADD COLUMN     "contactNumber" TEXT,
ADD COLUMN     "deliveryAddress" TEXT,
ADD COLUMN     "island" TEXT,
ADD COLUMN     "islandCode" TEXT,
ADD COLUMN     "packageInstructions" TEXT,
ADD COLUMN     "packageLabel" TEXT,
ADD COLUMN     "receivingClosed" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "PurchaseOrderItem" ADD COLUMN     "conversionFactor" DOUBLE PRECISION NOT NULL DEFAULT 1,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "productName" TEXT,
ADD COLUMN     "purchaseUnit" TEXT,
ADD COLUMN     "unitName" TEXT,
ALTER COLUMN "productId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "PurchaseRequest" ADD COLUMN     "attachments" TEXT,
ADD COLUMN     "supplierIds" TEXT;

-- AlterTable
ALTER TABLE "PurchaseRequestItem" ADD COLUMN     "conversionFactor" DOUBLE PRECISION NOT NULL DEFAULT 1,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "purchaseUnit" TEXT,
ADD COLUMN     "unitName" TEXT,
ALTER COLUMN "productId" DROP NOT NULL,
ALTER COLUMN "currentStock" SET DEFAULT 0,
ALTER COLUMN "currentStock" SET DATA TYPE DOUBLE PRECISION,
ALTER COLUMN "reorderLevel" SET DATA TYPE DOUBLE PRECISION,
ALTER COLUMN "targetStock" SET DATA TYPE DOUBLE PRECISION,
ALTER COLUMN "suggestedQty" SET DEFAULT 1,
ALTER COLUMN "suggestedQty" SET DATA TYPE DOUBLE PRECISION,
ALTER COLUMN "orderedQty" SET DATA TYPE DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "RequestForQuote" ADD COLUMN     "boatName" TEXT,
ADD COLUMN     "contactNumber" TEXT,
ADD COLUMN     "deliveryAddress" TEXT,
ADD COLUMN     "island" TEXT,
ADD COLUMN     "islandCode" TEXT,
ADD COLUMN     "packageInstructions" TEXT,
ADD COLUMN     "packageLabel" TEXT,
ADD COLUMN     "purchaseRequestId" TEXT;

-- AlterTable
ALTER TABLE "RfqItem" ADD COLUMN     "conversionFactor" DOUBLE PRECISION NOT NULL DEFAULT 1,
ADD COLUMN     "productName" TEXT,
ADD COLUMN     "purchaseUnit" TEXT,
ADD COLUMN     "unitName" TEXT,
ALTER COLUMN "productId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SupplierDelivery" ADD COLUMN     "actualArrivalDate" TIMESTAMP(3),
ADD COLUMN     "arrivedAt" TIMESTAMP(3),
ADD COLUMN     "collectedAt" TIMESTAMP(3),
ADD COLUMN     "collectedBy" TEXT,
ADD COLUMN     "contactNumber" TEXT,
ADD COLUMN     "contactPerson" TEXT,
ADD COLUMN     "deliveryNotes" TEXT,
ADD COLUMN     "destinationHarbour" TEXT,
ADD COLUMN     "inspectionNotes" TEXT,
ADD COLUMN     "loadingDate" TIMESTAMP(3),
ADD COLUMN     "loadingInstructions" TEXT,
ADD COLUMN     "originPort" TEXT,
ADD COLUMN     "packageCount" INTEGER,
ADD COLUMN     "packageLabel" TEXT,
ADD COLUMN     "shipmentRef" TEXT,
ADD COLUMN     "vesselName" TEXT;

-- AlterTable
ALTER TABLE "SupplierInvoice" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedBy" TEXT,
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'MVR',
ADD COLUMN     "gstAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "rejectionReason" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedBy" TEXT,
ADD COLUMN     "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "SupplierQuote" ADD COLUMN     "attachmentUrl" TEXT;

-- AlterTable
ALTER TABLE "SupplierQuoteItem" ADD COLUMN     "availability" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "productName" TEXT,
ADD COLUMN     "unitName" TEXT,
ALTER COLUMN "productId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SupplierReturn" ADD COLUMN     "authorizationRef" TEXT,
ADD COLUMN     "dispatchedAt" TIMESTAMP(3),
ADD COLUMN     "goodsReceiptId" TEXT,
ADD COLUMN     "resolution" TEXT,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'pending';

-- AlterTable
ALTER TABLE "SupplierReturnItem" ADD COLUMN     "goodsReceiptItemId" TEXT;

-- AlterTable
ALTER TABLE "TenantSettings" ADD COLUMN     "gstRecoverable" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "PurchaseOrderPayment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "outletId" TEXT,
    "purchaseOrderId" TEXT NOT NULL,
    "supplierInvoiceId" TEXT,
    "paymentNumber" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'MVR',
    "method" TEXT NOT NULL DEFAULT 'bank_transfer',
    "reference" TEXT,
    "paymentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "slipUrl" TEXT,
    "slipOriginalName" TEXT,
    "notes" TEXT,
    "recordedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseOrderPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupplierDeliveryItem" (
    "id" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "purchaseOrderItemId" TEXT,
    "productId" TEXT,
    "productName" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupplierDeliveryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoodsReceiptExpense" (
    "id" TEXT NOT NULL,
    "goodsReceiptId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'other',
    "amount" DOUBLE PRECISION NOT NULL,
    "notes" TEXT,

    CONSTRAINT "GoodsReceiptExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseDiscrepancy" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "purchaseOrderId" TEXT,
    "supplierInvoiceId" TEXT,
    "goodsReceiptId" TEXT,
    "goodsReceiptItemId" TEXT,
    "type" TEXT NOT NULL,
    "description" TEXT,
    "expectedValue" DOUBLE PRECISION,
    "actualValue" DOUBLE PRECISION,
    "quantity" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'open',
    "resolutionNotes" TEXT,
    "evidenceUrl" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseDiscrepancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseAuditLog" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "purchaseOrderId" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "action" TEXT NOT NULL,
    "before" TEXT,
    "after" TEXT,
    "reason" TEXT,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentSequence" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "outletId" TEXT NOT NULL DEFAULT '',
    "key" TEXT NOT NULL,
    "nextValue" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "DocumentSequence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseOrderPayment_paymentNumber_key" ON "PurchaseOrderPayment"("paymentNumber");

-- CreateIndex
CREATE INDEX "PurchaseOrderPayment_tenantId_idx" ON "PurchaseOrderPayment"("tenantId");

-- CreateIndex
CREATE INDEX "PurchaseOrderPayment_purchaseOrderId_idx" ON "PurchaseOrderPayment"("purchaseOrderId");

-- CreateIndex
CREATE INDEX "PurchaseOrderPayment_supplierInvoiceId_idx" ON "PurchaseOrderPayment"("supplierInvoiceId");

-- CreateIndex
CREATE INDEX "SupplierDeliveryItem_deliveryId_idx" ON "SupplierDeliveryItem"("deliveryId");

-- CreateIndex
CREATE INDEX "SupplierDeliveryItem_purchaseOrderItemId_idx" ON "SupplierDeliveryItem"("purchaseOrderItemId");

-- CreateIndex
CREATE INDEX "SupplierDeliveryItem_productId_idx" ON "SupplierDeliveryItem"("productId");

-- CreateIndex
CREATE INDEX "GoodsReceiptExpense_goodsReceiptId_idx" ON "GoodsReceiptExpense"("goodsReceiptId");

-- CreateIndex
CREATE INDEX "GoodsReceiptExpense_tenantId_idx" ON "GoodsReceiptExpense"("tenantId");

-- CreateIndex
CREATE INDEX "PurchaseDiscrepancy_tenantId_idx" ON "PurchaseDiscrepancy"("tenantId");

-- CreateIndex
CREATE INDEX "PurchaseDiscrepancy_purchaseOrderId_idx" ON "PurchaseDiscrepancy"("purchaseOrderId");

-- CreateIndex
CREATE INDEX "PurchaseDiscrepancy_supplierInvoiceId_idx" ON "PurchaseDiscrepancy"("supplierInvoiceId");

-- CreateIndex
CREATE INDEX "PurchaseDiscrepancy_goodsReceiptId_idx" ON "PurchaseDiscrepancy"("goodsReceiptId");

-- CreateIndex
CREATE INDEX "PurchaseDiscrepancy_status_idx" ON "PurchaseDiscrepancy"("status");

-- CreateIndex
CREATE INDEX "PurchaseAuditLog_tenantId_idx" ON "PurchaseAuditLog"("tenantId");

-- CreateIndex
CREATE INDEX "PurchaseAuditLog_purchaseOrderId_idx" ON "PurchaseAuditLog"("purchaseOrderId");

-- CreateIndex
CREATE INDEX "PurchaseAuditLog_entityType_entityId_idx" ON "PurchaseAuditLog"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentSequence_tenantId_outletId_key_key" ON "DocumentSequence"("tenantId", "outletId", "key");

-- CreateIndex
CREATE INDEX "GoodsReceipt_supplierId_idx" ON "GoodsReceipt"("supplierId");

-- CreateIndex
CREATE INDEX "GoodsReceipt_tenantId_idempotencyKey_idx" ON "GoodsReceipt"("tenantId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "RequestForQuote_purchaseRequestId_idx" ON "RequestForQuote"("purchaseRequestId");

-- AddForeignKey
ALTER TABLE "RequestForQuote" ADD CONSTRAINT "RequestForQuote_purchaseRequestId_fkey" FOREIGN KEY ("purchaseRequestId") REFERENCES "PurchaseRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RfqItem" ADD CONSTRAINT "RfqItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierQuoteItem" ADD CONSTRAINT "SupplierQuoteItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderItem" ADD CONSTRAINT "PurchaseOrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseRequestItem" ADD CONSTRAINT "PurchaseRequestItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_supplierInvoiceId_fkey" FOREIGN KEY ("supplierInvoiceId") REFERENCES "SupplierInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "SupplierDelivery"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderPayment" ADD CONSTRAINT "PurchaseOrderPayment_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseOrderPayment" ADD CONSTRAINT "PurchaseOrderPayment_supplierInvoiceId_fkey" FOREIGN KEY ("supplierInvoiceId") REFERENCES "SupplierInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierDeliveryItem" ADD CONSTRAINT "SupplierDeliveryItem_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "SupplierDelivery"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierDeliveryItem" ADD CONSTRAINT "SupplierDeliveryItem_purchaseOrderItemId_fkey" FOREIGN KEY ("purchaseOrderItemId") REFERENCES "PurchaseOrderItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupplierDeliveryItem" ADD CONSTRAINT "SupplierDeliveryItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoodsReceiptExpense" ADD CONSTRAINT "GoodsReceiptExpense_goodsReceiptId_fkey" FOREIGN KEY ("goodsReceiptId") REFERENCES "GoodsReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseDiscrepancy" ADD CONSTRAINT "PurchaseDiscrepancy_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseDiscrepancy" ADD CONSTRAINT "PurchaseDiscrepancy_supplierInvoiceId_fkey" FOREIGN KEY ("supplierInvoiceId") REFERENCES "SupplierInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseAuditLog" ADD CONSTRAINT "PurchaseAuditLog_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Backfill historical receipt lines: previously all received quantity was accepted
UPDATE "GoodsReceiptItem" SET "acceptedQuantity" = "quantityReceived", "baseUnitQuantity" = "quantityReceived" WHERE "acceptedQuantity" = 0 AND "quantityReceived" > 0;
UPDATE "SupplierInvoice" SET "subtotal" = "amount" WHERE "subtotal" = 0;

