import { z } from "zod";
import { prisma } from "@/lib/db";

/**
 * Venue floor plan (bordkart), one per organization + venue (salgssted) — the
 * room is the same for every event held there. Stored as JSON in
 * "VenueLayout", created lazily like TableAssignment so no manual migration
 * is needed.
 *
 * Coordinates are in floor units (each floor has its own width × height);
 * the SVG scales to the screen / paper.
 */

export const TABLE_SHAPES = ["rect", "round", "booth"] as const;
export const DECOR_KINDS = ["bar", "scene", "dj", "trapp", "inngang", "dansegulv", "vegg", "annet"] as const;

const num = (min: number, max: number) => z.number().finite().min(min).max(max);

export const floorItemSchema = z.object({
  id: z.string().min(1).max(40),
  type: z.enum(["table", "decor"]),
  /** Table label — must match what is typed in the Bord field ("12", "VIP 3"). */
  label: z.string().max(40),
  shape: z.enum(TABLE_SHAPES).default("rect"),
  decor: z.enum(DECOR_KINDS).optional(),
  seats: z.number().int().min(0).max(100).optional(),
  x: num(0, 5000),
  y: num(0, 5000),
  w: num(20, 2000),
  h: num(20, 2000),
  rotation: num(-180, 180).default(0),
});

export const floorSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().min(1).max(60),
  width: num(200, 5000),
  height: num(200, 5000),
  items: z.array(floorItemSchema).max(300),
});

export const floorPlanSchema = z.object({
  version: z.literal(1),
  floors: z.array(floorSchema).min(1).max(8),
});

export type FloorItem = z.infer<typeof floorItemSchema>;
export type Floor = z.infer<typeof floorSchema>;
export type FloorPlan = z.infer<typeof floorPlanSchema>;

const t = (
  id: string,
  label: string,
  x: number,
  y: number,
  w: number,
  h: number,
  shape: FloorItem["shape"] = "booth",
  seats = 6
): FloorItem => ({ id, type: "table", label, shape, seats, x, y, w, h, rotation: 0 });

const d = (
  id: string,
  label: string,
  decor: NonNullable<FloorItem["decor"]>,
  x: number,
  y: number,
  w: number,
  h: number
): FloorItem => ({ id, type: "decor", label, decor, shape: "rect", x, y, w, h, rotation: 0 });

/**
 * Starting layout from XO Drammen's sketch: Lounge 3. etg with 3 booths;
 * 2. etg with booths along the top, tables 3 and 4 stacked by the dance floor,
 * 6–8 along the right wall and the big table 5 at the bottom. 1. etg: DJ with
 * table 15 (left) and 16 (right) at ~20 seats each, dance floor, bar, the
 * long row 14 on the right (~15–20) and booths 10–13 down the left wall
 * (10 = ~15 seats, 11–13 = 10).
 * Organizers adjust it in "Rediger kart".
 */
export const DEFAULT_FLOOR_PLAN: FloorPlan = {
  version: 1,
  floors: [
    {
      id: "lounge",
      name: "Lounge – 3. etg",
      width: 1000,
      height: 260,
      items: [
        t("l1", "Lounge 1", 320, 40, 190, 150),
        t("l2", "Lounge 2", 540, 40, 170, 160),
        t("l3", "Lounge 3", 760, 40, 180, 170),
      ],
    },
    {
      id: "2etg",
      name: "2. etg",
      width: 1000,
      height: 1500,
      items: [
        t("t1", "1", 190, 30, 170, 190),
        t("t2", "2", 410, 40, 190, 210),
        t("t9", "9", 650, 20, 180, 170),
        d("trapp", "Trapp", "trapp", 860, 90, 120, 140),
        t("t3", "3", 190, 600, 230, 150, "rect", 6),
        t("t4", "4", 190, 800, 230, 160, "rect", 6),
        d("dans", "Dansegulv", "dansegulv", 460, 560, 280, 460),
        t("t6", "6", 790, 520, 170, 140, "rect", 4),
        t("t7", "7", 790, 720, 170, 140, "rect", 4),
        t("t8", "8", 790, 920, 170, 140, "rect", 4),
        t("t5", "5", 190, 1130, 260, 330, "booth", 10),
      ],
    },
    {
      id: "1etg",
      name: "1. etg",
      width: 1000,
      height: 1000,
      items: [
        t("t15", "15", 340, 15, 185, 185, "booth", 20),
        d("dj", "DJ", "dj", 545, 5, 175, 100),
        t("t16", "16", 730, 10, 250, 180, "booth", 20),
        d("dans1", "Dansegulv", "dansegulv", 400, 260, 340, 260),
        d("bar1", "Bar", "bar", 835, 465, 140, 225),
        t("t14", "14", 770, 740, 160, 250, "booth", 18),
        t("t10", "10", 85, 460, 270, 120, "booth", 15),
        t("t11", "11", 80, 600, 160, 85, "booth", 10),
        t("t12", "12", 55, 705, 180, 120, "booth", 10),
        t("t13", "13", 35, 845, 200, 145, "booth", 10),
      ],
    },
  ],
};

/** Empty starting point for a venue without a saved layout. */
export const EMPTY_FLOOR_PLAN: FloorPlan = {
  version: 1,
  floors: [{ id: "hoved", name: "Hovedetasje", width: 1000, height: 700, items: [] }],
};

/**
 * Layouts are stored per organization + venue ("salgssted"). The venue is
 * matched by name (case/space-insensitive) so every event at "XO Drammen" —
 * existing and future, even if each event got its own Venue row — shares one
 * layout. Events without a venue use the organization's default ("").
 */
export function venueKeyFor(name: string | null | undefined): string {
  return (name ?? "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 200);
}

/** Key used for the org-wide map saved before layouts were per venue. */
export const LEGACY_KEY = "tidligere lagret kart";

const DDL = [
  `CREATE TABLE IF NOT EXISTS "VenueLayout" (
    "organizationId" TEXT NOT NULL,
    "venueKey" TEXT NOT NULL,
    "venueName" TEXT NOT NULL,
    "layout" JSONB NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VenueLayout_pkey" PRIMARY KEY ("organizationId", "venueKey")
  )`,
  `DO $$ BEGIN
    ALTER TABLE "VenueLayout" ADD CONSTRAINT "VenueLayout_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  `CREATE TABLE IF NOT EXISTS "EventFloorPlanChoice" (
    "eventId" TEXT NOT NULL,
    "venueKey" TEXT NOT NULL,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventFloorPlanChoice_pkey" PRIMARY KEY ("eventId")
  )`,
  `DO $$ BEGIN
    ALTER TABLE "EventFloorPlanChoice" ADD CONSTRAINT "EventFloorPlanChoice_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  // Org-wide map saved by the first version (one per organization) → keep it as its own choice
  `DO $$ BEGIN
    IF to_regclass('public."VenueFloorPlan"') IS NOT NULL THEN
      INSERT INTO "VenueLayout" ("organizationId", "venueKey", "venueName", "layout", "updatedById", "updatedAt")
      SELECT "organizationId", '${LEGACY_KEY}', 'Tidligere lagret kart', "layout", "updatedById", "updatedAt" FROM "VenueFloorPlan"
      ON CONFLICT ("organizationId", "venueKey") DO NOTHING;
    END IF;
  END $$`,
];

let ready: Promise<void> | null = null;

export function ensureFloorPlanTable(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const exists = await prisma.$queryRaw<{ t: string | null }[]>`
        SELECT to_regclass('public."EventFloorPlanChoice"')::text AS t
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

export type VenueLayoutResult = {
  plan: FloorPlan;
  saved: boolean;
  organizationId: string;
  venueKey: string;
  venueName: string;
  updatedAt: Date | null;
};

/** Starting template when nothing is saved: XO sketch for XO, otherwise empty. */
function templateFor(venueName: string, orgName: string | null | undefined): FloorPlan {
  return /\bxo\b/i.test(`${venueName} ${orgName ?? ""}`) ? DEFAULT_FLOOR_PLAN : EMPTY_FLOOR_PLAN;
}

export async function loadVenueLayout(
  organizationId: string,
  venueName: string | null | undefined,
  orgName?: string | null
): Promise<VenueLayoutResult> {
  await ensureFloorPlanTable();
  const venueKey = venueKeyFor(venueName);
  const rows = await prisma.$queryRaw<{ layout: unknown; venueName: string; updatedAt: Date }[]>`
    SELECT "layout", "venueName", "updatedAt" FROM "VenueLayout"
    WHERE "organizationId" = ${organizationId} AND "venueKey" = ${venueKey}
  `;
  const parsed = rows[0] ? floorPlanSchema.safeParse(rows[0].layout) : null;
  const name = rows[0]?.venueName ?? (venueName?.trim() || "");
  if (parsed?.success) {
    return { plan: parsed.data, saved: true, organizationId, venueKey, venueName: name, updatedAt: rows[0]!.updatedAt };
  }
  return { plan: templateFor(name, orgName), saved: false, organizationId, venueKey, venueName: name, updatedAt: null };
}

export type EventFloorPlan = VenueLayoutResult & {
  /** Venue key the event picked explicitly, or null = automatic (its own venue). */
  choiceKey: string | null;
  /** The event's own venue name ("" when none). */
  eventVenueName: string;
};

/**
 * Layout for an event: the one picked for this event, otherwise the layout of
 * the venue the event is held at.
 */
export async function loadFloorPlanForEvent(eventId: string): Promise<EventFloorPlan> {
  await ensureFloorPlanTable();
  const [event, choice] = await Promise.all([
    prisma.event.findUniqueOrThrow({
      where: { id: eventId },
      select: { organizationId: true, venue: { select: { name: true } }, organization: { select: { name: true } } },
    }),
    prisma.$queryRaw<{ venueKey: string }[]>`
      SELECT "venueKey" FROM "EventFloorPlanChoice" WHERE "eventId" = ${eventId}
    `,
  ]);
  const eventVenueName = event.venue?.name?.trim() ?? "";
  const choiceKey = choice[0]?.venueKey ?? null;
  if (choiceKey !== null) {
    const picked = await prisma.$queryRaw<{ venueName: string }[]>`
      SELECT "venueName" FROM "VenueLayout"
      WHERE "organizationId" = ${event.organizationId} AND "venueKey" = ${choiceKey}
    `;
    if (picked[0]) {
      const r = await loadVenueLayout(event.organizationId, picked[0].venueName, event.organization.name);
      return { ...r, choiceKey, eventVenueName };
    }
  }
  const r = await loadVenueLayout(event.organizationId, eventVenueName, event.organization.name);
  return { ...r, choiceKey: null, eventVenueName };
}

/** Pick which saved layout an event uses (null = automatic: the event's venue). */
export async function setEventFloorPlanChoice(eventId: string, venueKey: string | null, userId: string) {
  await ensureFloorPlanTable();
  if (venueKey === null) {
    await prisma.$executeRaw`DELETE FROM "EventFloorPlanChoice" WHERE "eventId" = ${eventId}`;
    return;
  }
  await prisma.$executeRaw`
    INSERT INTO "EventFloorPlanChoice" ("eventId", "venueKey", "updatedById", "updatedAt")
    VALUES (${eventId}, ${venueKey}, ${userId}, NOW())
    ON CONFLICT ("eventId") DO UPDATE SET "venueKey" = EXCLUDED."venueKey",
      "updatedById" = EXCLUDED."updatedById", "updatedAt" = NOW()
  `;
}

export async function saveVenueLayout(
  organizationId: string,
  venueName: string | null | undefined,
  plan: FloorPlan,
  userId: string
): Promise<void> {
  await ensureFloorPlanTable();
  const venueKey = venueKeyFor(venueName);
  const name = venueName?.replace(/\s+/g, " ").trim().slice(0, 200) || "";
  const json = JSON.stringify(plan);
  await prisma.$executeRaw`
    INSERT INTO "VenueLayout" ("organizationId", "venueKey", "venueName", "layout", "updatedById", "updatedAt")
    VALUES (${organizationId}, ${venueKey}, ${name}, ${json}::jsonb, ${userId}, NOW())
    ON CONFLICT ("organizationId", "venueKey")
    DO UPDATE SET "layout" = EXCLUDED."layout", "venueName" = EXCLUDED."venueName",
                  "updatedById" = EXCLUDED."updatedById", "updatedAt" = NOW()
  `;
}

/** Saved layouts for the given organizations (for the venues overview). */
export async function listSavedLayouts(organizationIds: string[] | null) {
  await ensureFloorPlanTable();
  const rows = organizationIds
    ? await prisma.$queryRaw<{ organizationId: string; venueKey: string; venueName: string; layout: unknown; updatedAt: Date }[]>`
        SELECT "organizationId", "venueKey", "venueName", "layout", "updatedAt" FROM "VenueLayout"
        WHERE "organizationId" = ANY(${organizationIds})
      `
    : await prisma.$queryRaw<{ organizationId: string; venueKey: string; venueName: string; layout: unknown; updatedAt: Date }[]>`
        SELECT "organizationId", "venueKey", "venueName", "layout", "updatedAt" FROM "VenueLayout"
      `;
  return rows.map((r) => {
    const parsed = floorPlanSchema.safeParse(r.layout);
    return { ...r, plan: parsed.success ? parsed.data : null };
  });
}

export function planStats(plan: FloorPlan) {
  const tables = plan.floors.flatMap((f) => f.items.filter((i) => i.type === "table"));
  return {
    floors: plan.floors.length,
    tables: tables.length,
    seats: tables.reduce((s, t) => s + (t.seats ?? 0), 0),
  };
}

/** Labels are matched case/space-insensitively ("vip 1" = "VIP 1"). */
export function normalizeLabel(label: string | null | undefined): string {
  return (label ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

/** First problem with a plan, or null (empty / duplicate table names). */
export function planProblem(plan: FloorPlan): string | null {
  const labels = plan.floors.flatMap((f) =>
    f.items.filter((i) => i.type === "table").map((i) => normalizeLabel(i.label))
  );
  if (labels.some((l) => !l)) return "Alle bord må ha et navn/nummer";
  const dupe = labels.find((l, i) => labels.indexOf(l) !== i);
  if (dupe) return `Bordnavnet «${dupe}» er brukt to ganger`;
  return null;
}

export type TableStatus = "free" | "booked" | "partial" | "arrived";

export function tableStatus(pax: number, checkedIn: number, bookings: number): TableStatus {
  if (bookings === 0) return "free";
  if (pax > 0 && checkedIn >= pax) return "arrived";
  if (checkedIn > 0) return "partial";
  return "booked";
}
