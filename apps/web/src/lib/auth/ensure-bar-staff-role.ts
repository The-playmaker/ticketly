import { prisma } from "@/lib/db";

let ready: Promise<void> | null = null;

/**
 * Add BAR_STAFF to the OrgRole enum in the database if it is missing, so the
 * role can be assigned right after deploy without a manual migration.
 * Same as migration 20261231040000_bar_staff_role (idempotent).
 */
export function ensureBarStaffRole(): Promise<void> {
  if (!ready) {
    ready = prisma
      .$executeRawUnsafe(`ALTER TYPE "OrgRole" ADD VALUE IF NOT EXISTS 'BAR_STAFF'`)
      .then(() => undefined)
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}
