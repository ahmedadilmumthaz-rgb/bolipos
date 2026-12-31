-- Customer profile additions for the enhanced customer view
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "dateOfBirth" TIMESTAMP(3);
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "creditTermDays" INTEGER NOT NULL DEFAULT 30;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "tags" TEXT;
