import { notFound } from "next/navigation";
import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import type { Prisma, TicketStatus } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { cn } from "@/lib/utils";
import { requireEventAccess } from "@/lib/admin/org-access";
import { StatusPill, statusTone } from "@/components/ui/status-pill";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string; q?: string }>;
};

const FILTERS = ["ALL", "VALID", "CHECKED_IN", "REFUNDED", "TRANSFERRED", "GUEST_LIST"] as const;
type Filter = (typeof FILTERS)[number];

const FILTER_LABELS: Record<Filter, string> = {
  ALL: "Alle",
  VALID: "Gyldige",
  CHECKED_IN: "Sjekket inn",
  REFUNDED: "Refundert",
  TRANSFERRED: "Overført",
  GUEST_LIST: "Gjesteliste",
};

const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  VALID: "Gyldig",
  CHECKED_IN: "Sjekket inn",
  CANCELLED: "Kansellert",
  REFUNDED: "Refundert",
  TRANSFERRED: "Overført",
  RESERVED: "Reservert",
};

export default async function EventAttendeesPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  await auth();
  let event;
  try {
    ({ event } = await requireEventAccess(id));
  } catch {
    notFound();
  }

  const raw = (sp.status ?? "ALL").toUpperCase();
  const active: Filter = (FILTERS as readonly string[]).includes(raw) ? (raw as Filter) : "ALL";
  const q = sp.q?.trim() ?? "";
  const tz = event.timezone || "Europe/Oslo";
  const when = (d: Date) => formatInTimeZone(d, tz, "d.M. HH:mm");

  const ticketSearch: Prisma.TicketWhereInput = q
    ? {
        OR: [
          { holderName: { contains: q, mode: "insensitive" } },
          { holderEmail: { contains: q, mode: "insensitive" } },
          { publicId: { contains: q, mode: "insensitive" } },
          { order: { orderNumber: { contains: q, mode: "insensitive" } } },
          { order: { customerEmail: { contains: q, mode: "insensitive" } } },
        ],
      }
    : {};
  const guestSearch: Prisma.GuestListEntryWhereInput = q
    ? {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
          { phone: { contains: q, mode: "insensitive" } },
        ],
      }
    : {};
  const ticketBase: Prisma.TicketWhereInput = {
    eventId: event.id,
    event: { organizationId: event.organizationId },
    ...ticketSearch,
  };

  const [groups, guestCount] = await Promise.all([
    prisma.ticket.groupBy({ by: ["status"], where: ticketBase, _count: { _all: true } }),
    prisma.guestListEntry.count({ where: { eventId: event.id, ...guestSearch } }),
  ]);
  const counts: Record<Filter, number> = {
    ALL: 0,
    VALID: 0,
    CHECKED_IN: 0,
    REFUNDED: 0,
    TRANSFERRED: 0,
    GUEST_LIST: guestCount,
  };
  for (const g of groups) {
    counts.ALL += g._count._all;
    if (g.status in counts) counts[g.status as Filter] += g._count._all;
  }

  const basePath = `/admin/events/${event.id}/attendees`;
  const hrefFor = (f: Filter) => {
    const p = new URLSearchParams();
    if (f !== "ALL") p.set("status", f);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `${basePath}?${s}` : basePath;
  };

  const shell = (children: React.ReactNode) => (
    <div className="space-y-4">
      <form className="flex gap-2" method="get">
        {active !== "ALL" ? <input type="hidden" name="status" value={active} /> : null}
        <label className="sr-only" htmlFor="q">
          Søk
        </label>
        <Input
          id="q"
          name="q"
          defaultValue={q}
          placeholder="Navn, e-post, billett-ID, ordrenr"
          className="min-w-0 flex-1"
        />
        <Button type="submit">Søk</Button>
        {q ? (
          <Button asChild variant="outline">
            <Link href={hrefFor(active)}>Nullstill</Link>
          </Button>
        ) : null}
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-2" aria-label="Filtrer deltakere">
          {FILTERS.map((f) => {
            const isActive = f === active;
            return (
              <Link
                key={f}
                href={hrefFor(f)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-sm transition-colors",
                  isActive
                    ? "border-[color:var(--accent)] bg-[color:var(--accent)]/15 font-medium text-foreground"
                    : "border-[color:var(--outline)]/40 text-[color:var(--muted)] hover:border-[color:var(--outline)] hover:text-foreground"
                )}
              >
                {FILTER_LABELS[f]}
                <span
                  className={cn(
                    "rounded-full px-1.5 text-xs tabular-nums",
                    isActive
                      ? "bg-[color:var(--accent)]/25 text-foreground"
                      : "bg-[color:var(--surface-high)] text-[color:var(--muted)]"
                  )}
                >
                  {counts[f]}
                </span>
              </Link>
            );
          })}
        </nav>
        {active !== "GUEST_LIST" ? (
          <Button asChild variant="outline" size="sm">
            <a href={`/api/admin/reports?eventId=${event.id}&type=tickets&format=csv`}>
              Eksporter CSV
            </a>
          </Button>
        ) : null}
      </div>

      {children}
    </div>
  );

  const empty = (text: string) => (
    <div className="rounded-lg border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] px-4 py-10 text-center text-sm text-[color:var(--muted)]">
      {q ? "Ingen treff på søket" : text}
    </div>
  );

  if (active === "GUEST_LIST") {
    const guests = await prisma.guestListEntry.findMany({
      where: { eventId: event.id, ...guestSearch },
      orderBy: { createdAt: "desc" },
      take: 500,
    });
    return shell(
      guests.length === 0 ? (
        empty("Ingen på gjestelisten")
      ) : (
        <div className="tl-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Navn</th>
                <th>E-post</th>
                <th className="text-right">Antall</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {guests.map((g) => (
                <tr key={g.id}>
                  <td className="font-medium text-foreground">
                    {g.name}
                    {g.comment ? (
                      <div className="text-xs font-normal text-[color:var(--muted)]">{g.comment}</div>
                    ) : null}
                  </td>
                  <td className="text-[color:var(--muted)]">{g.email ?? "—"}</td>
                  <td className="text-right tabular-nums">{g.partySize}</td>
                  <td>
                    {g.checkedInAt ? (
                      <StatusPill tone="success">Sjekket inn {when(g.checkedInAt)}</StatusPill>
                    ) : (
                      <StatusPill tone="neutral">Ikke ankommet</StatusPill>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    );
  }

  const tickets = await prisma.ticket.findMany({
    where: { ...ticketBase, ...(active !== "ALL" ? { status: active as TicketStatus } : {}) },
    include: {
      ticketType: { select: { name: true } },
      order: { select: { orderNumber: true, customerEmail: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  return shell(
    tickets.length === 0 ? (
      empty("Ingen billetter her ennå")
    ) : (
      <div className="tl-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Navn</th>
              <th>Billettype</th>
              <th>Status</th>
              <th>Innsjekk</th>
              <th>Ordre</th>
            </tr>
          </thead>
          <tbody>
            {tickets.map((t) => (
              <tr key={t.id}>
                <td>
                  <span className="font-medium text-foreground">{t.holderName ?? "—"}</span>
                  <div className="text-xs text-[color:var(--muted)]">
                    {t.holderEmail ?? t.order.customerEmail}
                  </div>
                </td>
                <td>{t.ticketType.name}</td>
                <td>
                  <StatusPill tone={statusTone(t.status)}>{TICKET_STATUS_LABELS[t.status]}</StatusPill>
                </td>
                <td className="whitespace-nowrap text-xs text-[color:var(--muted)]">
                  {t.checkedInAt ? when(t.checkedInAt) : t.status === "CHECKED_IN" ? "Ja" : "—"}
                </td>
                <td className="font-mono text-xs">
                  <Link
                    className="text-[color:var(--accent)] underline-offset-2 hover:underline"
                    href={`/admin/orders/${t.order.orderNumber}`}
                  >
                    {t.order.orderNumber}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  );
}
