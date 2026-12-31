"use client";

import { useState } from "react";

export type LauncherEvent = { id: string; name: string; when: string };

/**
 * "Åpne skanner" + "Bordvisning" at the top of the admin sidebar with an
 * event picker, so staff get to tonight's scanner or table view in one tap.
 */
export function ScannerLauncher({
  events,
  defaultEventId,
  compact = false,
}: {
  events: LauncherEvent[];
  defaultEventId?: string;
  compact?: boolean;
}) {
  const [eventId, setEventId] = useState(defaultEventId ?? events[0]?.id ?? "");
  const href = eventId ? `/scan?event=${encodeURIComponent(eventId)}` : "/scan";
  const tablesHref = eventId ? `/staff/events/${encodeURIComponent(eventId)}` : "/staff";

  return (
    <div className={compact ? "space-y-2" : "space-y-2 rounded-lg border border-[color:var(--accent)]/40 bg-[color:var(--accent)]/10 p-3"}>
      {!compact ? (
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--muted)]">Skanner & bord</p>
      ) : null}
      {events.length > 1 ? (
        <select
          value={eventId}
          onChange={(e) => setEventId(e.target.value)}
          aria-label="Velg arrangement for skanner og bord"
          className="h-10 w-full rounded-md border border-[color:var(--outline)]/50 bg-[color:var(--surface-high)] px-2 text-sm text-foreground"
        >
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.when} · {e.name}
            </option>
          ))}
        </select>
      ) : events.length === 1 ? (
        <p className="truncate text-xs text-[color:var(--muted)]" title={events[0]!.name}>
          {events[0]!.when} · {events[0]!.name}
        </p>
      ) : null}
      <a
        href={href}
        className="flex min-h-11 items-center justify-center gap-2 rounded-md bg-[color:var(--accent)] px-3 py-2.5 text-sm font-semibold text-[color:var(--accent-foreground)] transition hover:brightness-110"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10" />
        </svg>
        Åpne skanner
      </a>
      <a
        href={tablesHref}
        title="Bord og deltakere – samme visning som bar/runner får"
        className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-[color:var(--accent-3)]/60 bg-[color:var(--accent-3)]/15 px-3 py-2.5 text-sm font-semibold text-foreground transition hover:bg-[color:var(--accent-3)]/25"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <rect x="3" y="4" width="18" height="6" rx="1.5" />
          <path d="M6 10v10M18 10v10M3 15h18" />
        </svg>
        Bordvisning
      </a>
    </div>
  );
}
