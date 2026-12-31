"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import type { TableBookingRow } from "@/lib/tables/table-bookings";
import type { StaffAttendee } from "@/lib/staff/staff-data";
import { SeatButton } from "@/components/staff/seat-button";

function compareLabels(a: string | null, b: string | null) {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b, "nb", { numeric: true, sensitivity: "base" });
}

/** Keep the lists live during the night (check-ins, new tables). */
export function AutoRefresh({ seconds = 30 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}

function Search({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <Input
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="h-12 text-base"
    />
  );
}

export function StaffTableList({ rows, eventId, canSeat = true }: { rows: TableBookingRow[]; eventId: string; canSeat?: boolean }) {
  const [q, setQ] = useState("");
  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    const filtered = s
      ? rows.filter((r) => [r.name, r.tableLabel, r.note, r.products].some((v) => v?.toLowerCase().includes(s)))
      : rows;
    const map = new Map<string, TableBookingRow[]>();
    for (const r of filtered) {
      const k = r.tableLabel ?? "";
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return [...map.entries()].sort(([a], [b]) => compareLabels(a || null, b || null));
  }, [rows, q]);

  return (
    <div className="space-y-3">
      <Search value={q} onChange={setQ} placeholder="Søk navn eller bord …" />
      {groups.length === 0 ? (
        <p className="py-8 text-center text-[color:var(--muted)]">{rows.length ? "Ingen treff" : "Ingen bordbestillinger"}</p>
      ) : (
        groups.map(([label, items]) => {
          const pax = items.reduce((s, r) => s + r.pax, 0);
          const inside = items.reduce((s, r) => s + Math.min(r.checkedIn, r.pax), 0);
          const all = pax > 0 && inside >= pax;
          return (
            <section key={label || "__none"} className="overflow-hidden rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)]">
              <header className="flex items-center justify-between gap-3 border-b border-[color:var(--outline)]/25 px-4 py-2.5">
                <h2 className="text-lg font-bold">
                  {label ? (/^\d+$/.test(label) ? `Bord ${label}` : label) : "Uten bord"}
                </h2>
                <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums ${all ? "bg-emerald-500/20 text-emerald-300" : inside > 0 ? "bg-yellow-500/20 text-yellow-200" : "bg-[color:var(--surface-high)] text-[color:var(--muted)]"}`}>
                  {inside}/{pax} inne
                </span>
              </header>
              <ul className="divide-y divide-[color:var(--outline)]/20">
                {items.map((r) => (
                  <li key={`${r.kind}:${r.id}`} className="px-4 py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-base font-semibold">{r.name}</span>
                      <span className="shrink-0 text-sm tabular-nums text-[color:var(--muted)]">{r.pax} pers.</span>
                    </div>
                    <div className="text-sm text-[color:var(--muted)]">{r.products}</div>
                    {r.note ? <div className="mt-1.5 rounded-md bg-[color:var(--accent)]/15 px-2.5 py-1.5 text-sm font-medium text-foreground">✎ {r.note}</div> : null}
                    {r.assignmentId ? (
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <span className="text-sm tabular-nums text-[color:var(--muted)]">
                          {Math.min(r.checkedIn, r.pax)}/{r.pax} inne{r.seated ? " · ved bordet" : ""}
                        </span>
                        {canSeat ? <SeatButton key={`${r.assignmentId}-${r.seated}`} eventId={eventId} row={r} /> : null}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}

export function StaffAttendeeList({ attendees }: { attendees: StaffAttendee[] }) {
  const [q, setQ] = useState("");
  const [onlyInside, setOnlyInside] = useState(false);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return attendees.filter(
      (a) =>
        (!onlyInside || a.checkedIn > 0) &&
        (!s || [a.name, a.tableLabel, a.ticketType, a.bookedBy].some((v) => v?.toLowerCase().includes(s)))
    );
  }, [attendees, q, onlyInside]);
  const inside = attendees.reduce((s, a) => s + a.checkedIn, 0);
  const total = attendees.reduce((s, a) => s + a.pax, 0);

  return (
    <div className="space-y-3">
      <Search value={q} onChange={setQ} placeholder="Søk navn, bord eller billettype …" />
      <div className="flex items-center justify-between text-sm">
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={onlyInside} onChange={(e) => setOnlyInside(e.target.checked)} className="h-4 w-4" />
          Bare de som er inne
        </label>
        <span className="tabular-nums text-[color:var(--muted)]">
          {inside}/{total} inne
        </span>
      </div>
      {list.length === 0 ? (
        <p className="py-8 text-center text-[color:var(--muted)]">Ingen treff</p>
      ) : (
        <ul className="divide-y divide-[color:var(--outline)]/20 overflow-hidden rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)]">
          {list.slice(0, 500).map((a) => (
            <li key={a.key} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <div className="truncate text-base font-semibold">
                  {a.name}
                  {a.pax > 1 ? <span className="font-normal text-[color:var(--muted)]"> ×{a.pax}</span> : null}
                </div>
                <div className="truncate text-sm text-[color:var(--muted)]">
                  {a.ticketType}
                  {a.bookedBy ? ` · bestilt av ${a.bookedBy}` : ""}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {a.tableLabel ? (
                  <span className="rounded-md bg-[color:var(--accent)]/20 px-2 py-1 text-sm font-bold">
                    {/^\d+$/.test(a.tableLabel) ? `Bord ${a.tableLabel}` : a.tableLabel}
                  </span>
                ) : null}
                {a.pax > 1 ? (
                  <span className="text-sm tabular-nums text-[color:var(--muted)]">
                    {a.checkedIn}/{a.pax}
                  </span>
                ) : null}
                <span
                  className={`h-3 w-3 rounded-full ${a.checkedIn >= a.pax ? "bg-emerald-400" : a.checkedIn > 0 ? "bg-yellow-400" : "bg-[color:var(--outline)]"}`}
                  title={a.checkedIn >= a.pax ? "Inne" : a.checkedIn > 0 ? "Noen er inne" : "Ikke kommet"}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {list.length > 500 ? <p className="text-center text-xs text-[color:var(--muted)]">Viser 500 av {list.length} – søk for å finne flere.</p> : null}
    </div>
  );
}
