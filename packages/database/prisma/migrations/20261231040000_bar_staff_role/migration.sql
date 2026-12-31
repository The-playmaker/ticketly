-- Bar / runner role: read-only attendees + tables. Idempotent (also applied lazily by the app).
ALTER TYPE "OrgRole" ADD VALUE IF NOT EXISTS 'BAR_STAFF';
