-- Per-ticket attendee names at checkout
ALTER TABLE "Event" ADD COLUMN IF NOT EXISTS "requireAttendeeNames" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "holderNames" TEXT[] DEFAULT ARRAY[]::TEXT[];
