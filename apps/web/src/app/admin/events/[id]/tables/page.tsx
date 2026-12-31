import { notFound } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { requireEventAccess } from "@/lib/admin/org-access";
import { effectivePermissions, loadUserOverrides } from "@/lib/auth/member-permissions";
import { loadTableBookings } from "@/lib/tables/table-bookings";
import { TableSeatingClient } from "@/components/admin/table-seating-client";
import { FloorPlanClient } from "@/components/admin/floor-plan-client";
import { listSavedLayouts, loadFloorPlanForEvent, planStats, venueKeyFor } from "@/lib/tables/floor-plan";
import { FloorPlanChoice } from "@/components/admin/floor-plan-choice";
import { Button } from "@/components/ui/button";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ vis?: string; visning?: string }>;
};

export const dynamic = "force-dynamic";

export default async function EventTablesPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { vis, visning } = await searchParams;
  const mapView = visning === "kart";
  await auth();
  let event;
  let user;
  try {
    ({ event, user } = await requireEventAccess(id));
  } catch {
    notFound();
  }
  const membership = user.memberships?.find((m) => m.organizationId === event.organizationId);
  const canSeat =
    user.globalRole === "SUPER_ADMIN" ||
    (!!membership &&
      effectivePermissions(membership.role, (await loadUserOverrides(user.id)).get(event.organizationId)).seat);
  const all = vis === "alle" && !mapView;
  const [rows, floor] = await Promise.all([
    loadTableBookings(event.id, { all }),
    mapView ? loadFloorPlanForEvent(event.id) : Promise.resolve(null),
  ]);
  const layouts = mapView ? await listSavedLayouts([event.organizationId]) : [];
  const layoutOptions = layouts
    .filter((l) => l.plan)
    .map((l) => ({ venueKey: l.venueKey, venueName: l.venueName, ...planStats(l.plan!) }))
    .sort((a, b) => a.venueName.localeCompare(b.venueName, "nb"));

  const assigned = rows.filter((r) => r.tableLabel);
  const tables = new Set(assigned.map((r) => r.tableLabel));
  const pax = rows.reduce((s, r) => s + r.pax, 0);
  const base = `/admin/events/${event.id}/tables`;

  const tab = (active: boolean) =>
    cn(
      "inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm transition-colors",
      active
        ? "border-[color:var(--accent)] bg-[color:var(--accent)]/15 font-medium text-foreground"
        : "border-[color:var(--outline)]/40 text-[color:var(--muted)] hover:text-foreground"
    );

  const viewSwitch = (
    <nav className="flex gap-1 rounded-lg border border-[color:var(--outline)]/35 p-1" aria-label="Visning">
      <Link href={base} className={cn("rounded-md px-3 py-1.5 text-sm", !mapView ? "bg-[color:var(--surface-high)] font-medium text-foreground" : "text-[color:var(--muted)] hover:text-foreground")} aria-current={!mapView ? "page" : undefined}>
        Liste
      </Link>
      <Link href={`${base}?visning=kart`} className={cn("rounded-md px-3 py-1.5 text-sm", mapView ? "bg-[color:var(--surface-high)] font-medium text-foreground" : "text-[color:var(--muted)] hover:text-foreground")} aria-current={mapView ? "page" : undefined}>
        Bordkart
      </Link>
    </nav>
  );

  if (mapView && floor) {
    return (
      <div className="space-y-4">
        {viewSwitch}
        <FloorPlanChoice
          eventId={event.id}
          choiceKey={floor.choiceKey}
          eventVenueName={floor.eventVenueName}
          autoSaved={layoutOptions.some((o) => o.venueKey === venueKeyFor(floor.eventVenueName))}
          options={layoutOptions}
        />
        <p className="text-xs text-[color:var(--muted)]">
          Viser: <span className="font-medium text-foreground">{floor.venueName || "Standard"}</span>
          {floor.saved ? "" : " (forslag – ikke lagret)"} · endringer i kartet gjelder alle arrangementer som bruker det.
        </p>
        <FloorPlanClient
          key={`${floor.venueKey}:${floor.updatedAt?.getTime() ?? 0}`}
          eventId={event.id}
          initialPlan={floor.plan}
          saved={floor.saved}
          rows={rows}
          canEdit
          canSeat={canSeat}
          venueName={floor.venueName}
          editorHref={`/admin/venues/edit?org=${encodeURIComponent(floor.organizationId)}&name=${encodeURIComponent(floor.venueName)}&back=${encodeURIComponent(`${base}?visning=kart`)}`}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {viewSwitch}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-2" aria-label="Filtrer">
          <Link href={base} className={tab(!all)} aria-current={!all ? "page" : undefined}>
            Bordbestillinger
          </Link>
          <Link href={`${base}?vis=alle`} className={tab(all)} aria-current={all ? "page" : undefined}>
            Alle betalte + gjesteliste
          </Link>
        </nav>
        <Button asChild>
          <a href={`/print/events/${event.id}/tables`} target="_blank" rel="noopener">
            Skriv ut bordliste
          </a>
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Bestillinger", rows.length],
          ["Personer", pax],
          ["Bord i bruk", tables.size],
          ["Mangler bord", rows.length - assigned.length],
        ].map(([label, value]) => (
          <div
            key={label}
            className="rounded-lg border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] px-3 py-2"
          >
            <div className="text-xs text-[color:var(--muted)]">{label}</div>
            <div className="text-xl font-semibold tabular-nums">{value}</div>
          </div>
        ))}
      </div>

      <TableSeatingClient eventId={event.id} rows={rows} />
    </div>
  );
}
