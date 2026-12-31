import { isBarStaffOnly, isDoorStaffOnly } from "@/lib/auth/event-access";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatInTimeZone } from "date-fns-tz";
import { nb } from "date-fns/locale";
import { listStaffEvents, requireStaffUser } from "@/lib/staff/staff-access";
import { StaffHeader } from "@/components/staff/staff-header";

export const dynamic = "force-dynamic";

export default async function StaffHomePage() {
  const user = await requireStaffUser("/staff");
  const events = await listStaffEvents(user);
  if (events.length === 1) redirect(`/staff/events/${events[0]!.id}`);

  return (
    <>
      <StaffHeader email={user.email} adminHref={isBarStaffOnly(user) ? undefined : isDoorStaffOnly(user) ? "/scan" : "/admin"} backLabel={isDoorStaffOnly(user) && !isBarStaffOnly(user) ? "← Skanner" : undefined} />
      <main className="mx-auto max-w-2xl space-y-3 p-4">
        <h1 className="font-display text-2xl font-semibold">Velg arrangement</h1>
        {events.length === 0 ? (
          <p className="text-[color:var(--muted)]">
            Ingen arrangementer akkurat nå. Be en administrator åpne Team, sjekke at du har rollen
            «Bar / runner» og at riktig arrangement er valgt, og at arrangementet er publisert. Logg ut og inn
            igjen etter endringer.
          </p>
        ) : (
          <ul className="space-y-2">
            {events.map((e) => (
              <li key={e.id}>
                <Link
                  href={`/staff/events/${e.id}`}
                  className="block rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] px-4 py-4 hover:border-[color:var(--accent)]"
                >
                  <div className="text-lg font-semibold">{e.name}</div>
                  <div className="text-sm text-[color:var(--muted)]">
                    {formatInTimeZone(e.startsAt, e.timezone || "Europe/Oslo", "EEEE d.M. 'kl.' HH:mm", { locale: nb })}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
