-- AlterTable
ALTER TABLE "MasterProduct"
  ADD COLUMN "sku" TEXT,
  ADD COLUMN "type" TEXT NOT NULL DEFAULT 'standard',
  ADD COLUMN "unit" TEXT,
  ADD COLUMN "taxRate" DOUBLE PRECISION,
  ADD COLUMN "sellingPrice" DOUBLE PRECISION,
  ADD COLUMN "costPrice" DOUBLE PRECISION,
  ADD COLUMN "trackStock" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "isTaxable" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "reorderLevel" INTEGER,
  ADD COLUMN "targetStock" INTEGER,
  ADD COLUMN "minimumOrderQty" INTEGER,
  ADD COLUMN "orderMultiple" INTEGER,
  ADD COLUMN "tags" TEXT,
  ADD COLUMN "fallbackColor" TEXT;
