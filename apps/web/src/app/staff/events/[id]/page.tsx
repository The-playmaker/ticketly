import { isBarStaffOnly, isDoorStaffOnly } from "@/lib/auth/event-access";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { hasStaffPermission, requireStaffEvent, requireStaffUser } from "@/lib/staff/staff-access";
import { loadStaffAttendees, loadStaffTableRows } from "@/lib/staff/staff-data";
import { loadFloorPlanForEvent } from "@/lib/tables/floor-plan";
import { StaffHeader } from "@/components/staff/staff-header";
import { AutoRefresh, StaffAttendeeList, StaffTableList } from "@/components/staff/staff-lists";
import { FloorPlanClient } from "@/components/admin/floor-plan-client";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ v?: string }>;
};

const TABS = [
  { v: "bord", label: "Bord" },
  { v: "kart", label: "Bordkart" },
  { v: "deltakere", label: "Deltakere" },
] as const;

export default async function StaffEventPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { v } = await searchParams;
  const user = await requireStaffUser(`/staff/events/${id}`);
  const event = await requireStaffEvent(user, id);
  const tab = TABS.find((t) => t.v === v)?.v ?? "bord";
  const canSeat = hasStaffPermission(user, event.organizationId, "seat");

  const base = `/staff/events/${event.id}`;
  let body: React.ReactNode;
  if (tab === "deltakere") {
    body = <StaffAttendeeList attendees={await loadStaffAttendees(event.id)} />;
  } else if (tab === "kart") {
    const [rows, floor] = await Promise.all([loadStaffTableRows(event.id), loadFloorPlanForEvent(event.id)]);
    body = (
      <FloorPlanClient key={floor.venueKey} eventId={event.id} initialPlan={floor.plan} saved={floor.saved} rows={rows} canEdit={false} restricted canSeat={canSeat} />
    );
  } else {
    body = <StaffTableList eventId={event.id} canSeat={canSeat} rows={await loadStaffTableRows(event.id)} />;
  }

  return (
    <>
      <StaffHeader email={user.email} eventName={event.name} adminHref={isBarStaffOnly(user) ? undefined : isDoorStaffOnly(user) ? `/scan?event=${event.id}` : `/admin/events/${event.id}/tables?visning=kart`} backLabel={isDoorStaffOnly(user) && !isBarStaffOnly(user) ? "← Skanner" : undefined} />
      <main className="mx-auto max-w-5xl space-y-4 p-4">
        <nav className="grid grid-cols-3 gap-1 rounded-xl border border-[color:var(--outline)]/35 p-1" aria-label="Visning">
          {TABS.map((t) => (
            <Link
              key={t.v}
              href={t.v === "bord" ? base : `${base}?v=${t.v}`}
              aria-current={tab === t.v ? "page" : undefined}
              className={cn(
                "rounded-lg py-2.5 text-center text-base font-medium",
                tab === t.v ? "bg-[color:var(--accent)] text-[color:var(--background)]" : "text-[color:var(--muted)]"
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        {tab !== "kart" ? <AutoRefresh /> : null}
        {body}
      </main>
    </>
  );
}
