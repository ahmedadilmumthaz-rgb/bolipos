-- Internal payment reference (e.g. walk-in identifier / bank transfer reference)
ALTER TABLE "Sale" ADD COLUMN IF NOT EXISTS "paymentReference" TEXT;
