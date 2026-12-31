-- Venue floor plan (bordkart) per organization. Idempotent: the app also creates this lazily.
CREATE TABLE IF NOT EXISTS "VenueFloorPlan" (
    "organizationId" TEXT NOT NULL,
    "layout" JSONB NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VenueFloorPlan_pkey" PRIMARY KEY ("organizationId")
);
DO $$ BEGIN
  ALTER TABLE "VenueFloorPlan" ADD CONSTRAINT "VenueFloorPlan_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
