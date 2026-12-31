import { prisma } from "@/lib/db";

/**
 * Per-person permissions on top of the role. Each permission has a default
 * from the role; an organizer admin can switch it on or off for one member
 * in Team. Stored as overrides only (missing = role default) in
 * "MemberPermission", created lazily so no manual migration is needed.
 */
import {
  PERMISSION_KEYS,
  cleanOverrides,
  type PermissionKey,
  type PermissionOverrides,
} from "@/lib/auth/permission-defs";

export * from "@/lib/auth/permission-defs";

const DDL = [
  `CREATE TABLE IF NOT EXISTS "MemberPermission" (
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "permissions" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MemberPermission_pkey" PRIMARY KEY ("organizationId", "userId")
  )`,
  `DO $$ BEGIN
    ALTER TABLE "MemberPermission" ADD CONSTRAINT "MemberPermission_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  `DO $$ BEGIN
    ALTER TABLE "MemberPermission" ADD CONSTRAINT "MemberPermission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
];

let ready: Promise<void> | null = null;

export function ensureMemberPermissionTable(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const exists = await prisma.$queryRaw<{ t: string | null }[]>`
        SELECT to_regclass('public."MemberPermission"')::text AS t
      `;
      if (exists[0]?.t) return;
      for (const sql of DDL) {
        try {
          await prisma.$executeRawUnsafe(sql);
        } catch (e) {
          if (!/already exists|42P07|23505/.test(String((e as Error)?.message ?? e))) throw e;
        }
      }
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

/** Overrides for one user, per organization. */
export async function loadUserOverrides(userId: string): Promise<Map<string, PermissionOverrides>> {
  await ensureMemberPermissionTable();
  const rows = await prisma.$queryRaw<{ organizationId: string; permissions: unknown }[]>`
    SELECT "organizationId", "permissions" FROM "MemberPermission" WHERE "userId" = ${userId}
  `;
  return new Map(rows.map((r) => [r.organizationId, cleanOverrides(r.permissions)]));
}

/** Overrides for all members of one organization (Team page). */
export async function loadOrgOverrides(organizationId: string): Promise<Map<string, PermissionOverrides>> {
  await ensureMemberPermissionTable();
  const rows = await prisma.$queryRaw<{ userId: string; permissions: unknown }[]>`
    SELECT "userId", "permissions" FROM "MemberPermission" WHERE "organizationId" = ${organizationId}
  `;
  return new Map(rows.map((r) => [r.userId, cleanOverrides(r.permissions)]));
}

/**
 * Set (true/false) or reset (null = role default) permissions for a member.
 * Returns the stored overrides.
 */
export async function updateMemberOverrides(
  organizationId: string,
  userId: string,
  changes: Partial<Record<PermissionKey, boolean | null>>,
  actorId: string
): Promise<PermissionOverrides> {
  await ensureMemberPermissionTable();
  const current = (await loadOrgOverrides(organizationId)).get(userId) ?? {};
  const next: PermissionOverrides = { ...current };
  for (const k of PERMISSION_KEYS) {
    if (!(k in changes)) continue;
    const v = changes[k];
    if (v === null || v === undefined) delete next[k];
    else next[k] = v;
  }
  const json = JSON.stringify(next);
  await prisma.$executeRaw`
    INSERT INTO "MemberPermission" ("organizationId", "userId", "permissions", "updatedById", "updatedAt")
    VALUES (${organizationId}, ${userId}, ${json}::jsonb, ${actorId}, NOW())
    ON CONFLICT ("organizationId", "userId")
    DO UPDATE SET "permissions" = EXCLUDED."permissions", "updatedById" = EXCLUDED."updatedById", "updatedAt" = NOW()
  `;
  return next;
}
