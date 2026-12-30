-- Master catalogue stores descriptive product information only (no prices/stock/tax)
ALTER TABLE "MasterProduct"
  DROP COLUMN IF EXISTS "sku",
  DROP COLUMN IF EXISTS "taxRate",
  DROP COLUMN IF EXISTS "sellingPrice",
  DROP COLUMN IF EXISTS "costPrice",
  DROP COLUMN IF EXISTS "trackStock",
  DROP COLUMN IF EXISTS "isTaxable",
  DROP COLUMN IF EXISTS "reorderLevel",
  DROP COLUMN IF EXISTS "targetStock",
  DROP COLUMN IF EXISTS "minimumOrderQty",
  DROP COLUMN IF EXISTS "orderMultiple",
  DROP COLUMN IF EXISTS "fallbackColor";

-- Tenant-submitted products awaiting platform admin review
CREATE TABLE "MasterProductSubmission" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "productId" TEXT,
    "barcode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT,
    "category" TEXT,
    "unit" TEXT,
    "type" TEXT NOT NULL DEFAULT 'standard',
    "imageUrl" TEXT,
    "description" TEXT,
    "tags" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "masterProductId" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MasterProductSubmission_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MasterProductSubmission_tenantId_idx" ON "MasterProductSubmission"("tenantId");
CREATE INDEX "MasterProductSubmission_barcode_idx" ON "MasterProductSubmission"("barcode");
CREATE INDEX "MasterProductSubmission_status_idx" ON "MasterProductSubmission"("status");
CREATE INDEX "MasterProductSubmission_createdAt_idx" ON "MasterProductSubmission"("createdAt");
