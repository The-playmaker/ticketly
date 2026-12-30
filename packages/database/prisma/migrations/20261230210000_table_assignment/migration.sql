-- Table seating (bordplassering). Idempotent: the app also creates this lazily.
CREATE TABLE IF NOT EXISTS "TableAssignment" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "orderId" TEXT,
    "guestListEntryId" TEXT,
    "tableLabel" TEXT NOT NULL,
    "note" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TableAssignment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TableAssignment_orderId_key" ON "TableAssignment"("orderId");
CREATE UNIQUE INDEX IF NOT EXISTS "TableAssignment_guestListEntryId_key" ON "TableAssignment"("guestListEntryId");
CREATE INDEX IF NOT EXISTS "TableAssignment_eventId_tableLabel_idx" ON "TableAssignment"("eventId", "tableLabel");
DO $$ BEGIN
  ALTER TABLE "TableAssignment" ADD CONSTRAINT "TableAssignment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "TableAssignment" ADD CONSTRAINT "TableAssignment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "TableAssignment" ADD CONSTRAINT "TableAssignment_guestListEntryId_fkey" FOREIGN KEY ("guestListEntryId") REFERENCES "GuestListEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
