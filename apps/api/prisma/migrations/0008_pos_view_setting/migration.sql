-- POS view preference: default remains the existing product-grid view
ALTER TABLE "TenantSettings" ADD COLUMN IF NOT EXISTS "posView" TEXT NOT NULL DEFAULT 'grid';
ALTER TABLE "OutletSettings" ADD COLUMN IF NOT EXISTS "posView" TEXT NOT NULL DEFAULT 'grid';
