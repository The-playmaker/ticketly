import { prisma } from "@/lib/db";
import { listSavedLayouts, planStats, venueKeyFor } from "@/lib/tables/floor-plan";

export type VenueRow = {
  organizationId: string;
  organizationName: string;
  venueName: string;
  venueKey: string;
  events: number;
  upcoming: number;
  saved: boolean;
  tables: number;
  seats: number;
  floors: number;
  updatedAt: Date | null;
};

/**
 * All venues ("salgssteder") for the given organizations, merged by name so
 * duplicate Venue rows created per event show up as one place.
 */
export async function listVenueRows(organizationIds: string[] | null): Promise<VenueRow[]> {
  const where = organizationIds ? { organizationId: { in: organizationIds } } : {};
  const [venues, orgs, layouts] = await Promise.all([
    prisma.venue.findMany({
      where,
      select: {
        organizationId: true,
        name: true,
        events: { select: { startsAt: true } },
      },
    }),
    prisma.organization.findMany({
      where: organizationIds ? { id: { in: organizationIds } } : {},
      select: { id: true, name: true },
    }),
    listSavedLayouts(organizationIds),
  ]);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const now = Date.now();
  const rows = new Map<string, VenueRow>();
  const keyOf = (orgId: string, vk: string) => `${orgId}::${vk}`;

  for (const v of venues) {
    const vk = venueKeyFor(v.name);
    if (!vk) continue;
    const k = keyOf(v.organizationId, vk);
    const row =
      rows.get(k) ??
      ({
        organizationId: v.organizationId,
        organizationName: orgName.get(v.organizationId) ?? "",
        venueName: v.name.trim(),
        venueKey: vk,
        events: 0,
        upcoming: 0,
        saved: false,
        tables: 0,
        seats: 0,
        floors: 0,
        updatedAt: null,
      } satisfies VenueRow);
    row.events += v.events.length;
    row.upcoming += v.events.filter((e) => e.startsAt.getTime() >= now).length;
    rows.set(k, row);
  }

  for (const l of layouts) {
    const k = keyOf(l.organizationId, l.venueKey);
    const stats = l.plan ? planStats(l.plan) : { tables: 0, seats: 0, floors: 0 };
    const row =
      rows.get(k) ??
      ({
        organizationId: l.organizationId,
        organizationName: orgName.get(l.organizationId) ?? "",
        venueName: l.venueName,
        venueKey: l.venueKey,
        events: 0,
        upcoming: 0,
        saved: false,
        tables: 0,
        seats: 0,
        floors: 0,
        updatedAt: null,
      } satisfies VenueRow);
    Object.assign(row, { saved: true, ...stats, updatedAt: l.updatedAt });
    if (l.venueName) row.venueName = l.venueName;
    rows.set(k, row);
  }

  return [...rows.values()].sort(
    (a, b) =>
      a.organizationName.localeCompare(b.organizationName, "nb") ||
      b.upcoming - a.upcoming ||
      a.venueName.localeCompare(b.venueName, "nb")
  );
}
