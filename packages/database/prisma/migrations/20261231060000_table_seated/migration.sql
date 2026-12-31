-- «Kommet til bordet» marked by bar / runner. Idempotent: the app also adds these lazily.
ALTER TABLE "TableAssignment" ADD COLUMN IF NOT EXISTS "seatedAt" TIMESTAMP(3);
ALTER TABLE "TableAssignment" ADD COLUMN IF NOT EXISTS "seatedById" TEXT;
