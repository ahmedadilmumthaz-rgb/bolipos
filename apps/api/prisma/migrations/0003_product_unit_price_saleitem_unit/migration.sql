-- AlterTable
ALTER TABLE "ProductUnit" ADD COLUMN "price" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "SaleItem"
  ADD COLUMN "unitName" TEXT,
  ADD COLUMN "unitScale" DOUBLE PRECISION;
