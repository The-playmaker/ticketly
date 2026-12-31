-- Floor plan (bordkart) per organization + venue. Idempotent: the app also creates this lazily.
CREATE TABLE IF NOT EXISTS "VenueLayout" (
    "organizationId" TEXT NOT NULL,
    "venueKey" TEXT NOT NULL,
    "venueName" TEXT NOT NULL,
    "layout" JSONB NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VenueLayout_pkey" PRIMARY KEY ("organizationId", "venueKey")
);
DO $$ BEGIN
  ALTER TABLE "VenueLayout" ADD CONSTRAINT "VenueLayout_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Which saved floor plan an event uses (no row = the event's own venue).
CREATE TABLE IF NOT EXISTS "EventFloorPlanChoice" (
    "eventId" TEXT NOT NULL,
    "venueKey" TEXT NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventFloorPlanChoice_pkey" PRIMARY KEY ("eventId")
);
DO $$ BEGIN
  ALTER TABLE "EventFloorPlanChoice" ADD CONSTRAINT "EventFloorPlanChoice_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
