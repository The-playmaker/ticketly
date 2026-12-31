import { prisma } from "@/lib/db";

/**
 * Create the TableAssignment table if it does not exist yet, so the seating
 * feature works right after deploy without a manual `prisma migrate deploy`.
 * Same DDL as migration 20261230210000_table_assignment (all idempotent).
 * Runs once per server instance; concurrent first calls are harmless.
 */
const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "TableAssignment" (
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
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "TableAssignment_orderId_key" ON "TableAssignment"("orderId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "TableAssignment_guestListEntryId_key" ON "TableAssignment"("guestListEntryId")`,
  `CREATE INDEX IF NOT EXISTS "TableAssignment_eventId_tableLabel_idx" ON "TableAssignment"("eventId", "tableLabel")`,
  `DO $$ BEGIN
    ALTER TABLE "TableAssignment" ADD CONSTRAINT "TableAssignment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  `DO $$ BEGIN
    ALTER TABLE "TableAssignment" ADD CONSTRAINT "TableAssignment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  `DO $$ BEGIN
    ALTER TABLE "TableAssignment" ADD CONSTRAINT "TableAssignment_guestListEntryId_fkey" FOREIGN KEY ("guestListEntryId") REFERENCES "GuestListEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
];

/** «Kommet til bordet» marked by bar / runner (separate from door check-in). */
const SEATED_COLUMNS = [
  `ALTER TABLE "TableAssignment" ADD COLUMN IF NOT EXISTS "seatedAt" TIMESTAMP(3)`,
  `ALTER TABLE "TableAssignment" ADD COLUMN IF NOT EXISTS "seatedById" TEXT`,
];

async function ensureSeatedColumns() {
  const cols = await prisma.$queryRaw<{ n: number }[]>`
    SELECT 1 AS n FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'TableAssignment' AND column_name = 'seatedById'
  `;
  if (cols.length) return;
  for (const sql of SEATED_COLUMNS) await prisma.$executeRawUnsafe(sql);
}

let ready: Promise<void> | null = null;

async function run() {
  const exists = await prisma.$queryRaw<{ t: string | null }[]>`
    SELECT to_regclass('public."TableAssignment"')::text AS t
  `;
  if (exists[0]?.t) {
    await ensureSeatedColumns();
    return;
  }
  for (const sql of [...STATEMENTS, ...SEATED_COLUMNS]) {
    try {
      await prisma.$executeRawUnsafe(sql);
    } catch (e) {
      // Another instance created it at the same moment — fine.
      const code = (e as { code?: string; meta?: { code?: string } })?.meta?.code ?? (e as { code?: string })?.code;
      const msg = String((e as Error)?.message ?? "");
      if (!/already exists|23505|42P07/.test(`${code} ${msg}`)) throw e;
    }
  }
}

export function ensureTableAssignmentTable(): Promise<void> {
  if (!ready) {
    ready = run().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}
