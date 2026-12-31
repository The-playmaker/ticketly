"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { TableBookingRow } from "@/lib/tables/table-bookings";

type SaveState = "idle" | "saving" | "saved" | "error";

function ManualControls({ eventId, row }: { eventId: string; row: TableBookingRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const arrived = row.checkedIn >= row.pax && row.pax > 0;
  async function call(init: RequestInit, url = `/api/admin/events/${eventId}/tables/manual`) {
    setBusy(true);
    try {
      const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        alert(data.error?.message ?? "Noe gikk galt");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
      <span className="rounded bg-[color:var(--surface-high)] px-1.5 py-0.5 text-[color:var(--muted)]">Manuell</span>
      <button
        type="button"
        disabled={busy}
        onClick={() => void call({ method: "PATCH", body: JSON.stringify({ id: row.id, arrived: !arrived }) })}
        className={arrived ? "font-medium text-emerald-300 hover:underline" : "text-[color:var(--accent)] hover:underline"}
      >
        {arrived ? "✓ Ankommet (angre)" : "Marker ankommet"}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          if (confirm(`Slette bookingen for ${row.name}?`)) {
            void call({ method: "DELETE" }, `/api/admin/events/${eventId}/tables/manual?bookingId=${encodeURIComponent(row.id)}`);
          }
        }}
        className="text-red-300 hover:underline"
      >
        Slett
      </button>
    </div>
  );
}

function NewBookingForm({ eventId }: { eventId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", phone: "", partySize: "4", tableLabel: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/events/${eventId}/tables/manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...f, partySize: Number(f.partySize) }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) {
        setError(data.error?.message ?? "Kunne ikke lagre");
        return;
      }
      setF({ name: "", phone: "", partySize: "4", tableLabel: "", note: "" });
      setOpen(false);
      router.refresh();
    } catch {
      setError("Ingen nett – prøv igjen");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button type="button" onClick={() => setOpen(true)}>
        + Ny bordbooking
      </Button>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-[color:var(--accent)]/50 bg-[color:var(--surface-container)] p-4">
      <h3 className="font-semibold">Ny bordbooking (bestilt utenom Ticketly)</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Navn *
          <Input required autoFocus maxLength={120} value={f.name} onChange={set("name")} placeholder="Fornavn Etternavn" className="mt-1" />
        </label>
        <label className="text-sm">
          Telefon
          <Input type="tel" maxLength={40} value={f.phone} onChange={set("phone")} placeholder="+47 …" className="mt-1" />
        </label>
        <label className="text-sm">
          Antall personer *
          <Input required type="number" min={1} max={100} value={f.partySize} onChange={set("partySize")} className="mt-1" />
        </label>
        <label className="text-sm">
          Bord
          <Input maxLength={40} value={f.tableLabel} onChange={set("tableLabel")} placeholder="12 / VIP 3 / Lounge 1" className="mt-1" />
        </label>
        <label className="text-sm sm:col-span-2">
          Notat
          <Input maxLength={300} value={f.note} onChange={set("note")} placeholder="Flasker, betalt med Vipps, bursdag …" className="mt-1" />
        </label>
      </div>
      {error ? <p className="text-sm text-red-300">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Lagrer…" : "Legg til"}
        </Button>
        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
          Avbryt
        </Button>
      </div>
      <p className="text-xs text-[color:var(--muted)]">
        Kommer på bordlisten, bordkartet og bar-siden. Har ingen QR-billett – marker «ankommet» her når de kommer.
      </p>
    </form>
  );
}

function useSeatEditor(eventId: string, row: TableBookingRow) {
  const [table, setTable] = useState(row.tableLabel ?? "");
  const [note, setNote] = useState(row.note ?? "");
  const [saved, setSaved] = useState({ table: row.tableLabel ?? "", note: row.note ?? "" });
  const [state, setState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (table.trim() === saved.table && note.trim() === saved.note) return;
    setState("saving");
    setError(null);
    try {
      const res = await fetch(`/api/admin/events/${eventId}/tables`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: row.kind, id: row.id, tableLabel: table, note }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        tableLabel?: string | null;
        note?: string | null;
        error?: { message?: string };
      };
      if (!res.ok) {
        setState("error");
        setError(data.error?.message ?? "Kunne ikke lagre");
        return;
      }
      const next = { table: data.tableLabel ?? "", note: data.note ?? "" };
      setSaved(next);
      setTable(next.table);
      setNote(next.note);
      setState("saved");
    } catch {
      setState("error");
      setError("Ingen nett – prøv igjen");
    }
  }

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
  };

  const tableInput = (className: string) => (
    <Input
      value={table}
      onChange={(e) => {
        setTable(e.target.value);
        setState("idle");
      }}
      onBlur={() => void save()}
      onKeyDown={onKey}
      placeholder="Bord"
      aria-label={`Bord for ${row.name}`}
      maxLength={40}
      enterKeyHint="done"
      className={className}
    />
  );
  const noteInput = (className: string) => (
    <Input
      value={note}
      onChange={(e) => {
        setNote(e.target.value);
        setState("idle");
      }}
      onBlur={() => void save()}
      onKeyDown={onKey}
      placeholder="Notat (flasker, allergi …)"
      aria-label={`Notat for ${row.name}`}
      maxLength={300}
      enterKeyHint="done"
      className={className}
    />
  );
  const status =
    state === "saving" ? (
      <span className="text-[color:var(--muted)]">Lagrer…</span>
    ) : state === "saved" ? (
      <span className="text-emerald-300">✓ Lagret</span>
    ) : state === "error" ? (
      <span className="text-red-300" title={error ?? undefined}>
        {error ?? "Feil"}
      </span>
    ) : null;

  return { tableInput, noteInput, status };
}

function SeatRow({ eventId, row }: { eventId: string; row: TableBookingRow }) {
  const { tableInput, noteInput, status } = useSeatEditor(eventId, row);
  return (
    <tr>
      <td className="w-28">{tableInput("h-9 min-h-9 text-center font-semibold")}</td>
      <td>
        <div className="font-medium text-foreground">{row.name}</div>
        <div className="text-xs text-[color:var(--muted)]">
          {[row.phone, row.reference].filter(Boolean).join(" · ")}
        </div>
        {row.manual ? <ManualControls eventId={eventId} row={row} /> : null}
      </td>
      <td className="text-sm">{row.products}</td>
      <td className="text-right tabular-nums">
        <span className="font-semibold text-foreground">{row.pax}</span>
        {row.checkedIn > 0 ? (
          <div className="text-xs text-emerald-300">{row.checkedIn} inne</div>
        ) : null}
      </td>
      <td className="min-w-48">{noteInput("h-9 min-h-9")}</td>
      <td className="w-16 text-xs">{status}</td>
    </tr>
  );
}

/** Phone layout: one card per booking, big touch targets. */
function SeatCard({ eventId, row }: { eventId: string; row: TableBookingRow }) {
  const { tableInput, noteInput, status } = useSeatEditor(eventId, row);
  return (
    <li className="space-y-2 rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-3">
      <div className="flex items-start gap-3">
        <div className="w-28 shrink-0">{tableInput("h-12 min-h-12 px-1 text-center text-base font-bold")}</div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-base font-semibold text-foreground">{row.name}</span>
            <span className="shrink-0 text-sm tabular-nums">
              <span className="font-semibold">{row.pax}</span> pers.
            </span>
          </div>
          <div className="truncate text-xs text-[color:var(--muted)]">{row.products}</div>
          <div className="truncate text-xs text-[color:var(--muted)]">
            {[row.phone, row.reference].filter(Boolean).join(" · ")}
            {row.checkedIn > 0 ? <span className="text-emerald-300"> · {row.checkedIn} inne</span> : null}
          </div>
        </div>
      </div>
      {noteInput("h-11 min-h-11")}
      <div className="flex items-center justify-between gap-2 text-xs">
        {row.manual ? <ManualControls eventId={eventId} row={row} /> : <span />}
        {status}
      </div>
    </li>
  );
}

export function TableSeatingClient({
  eventId,
  rows,
}: {
  eventId: string;
  rows: TableBookingRow[];
}) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return rows;
    return rows.filter((r) =>
      [r.name, r.phone, r.email, r.reference, r.tableLabel, r.note]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s))
    );
  }, [rows, q]);

  return (
    <div className="space-y-3">
      <NewBookingForm eventId={eventId} />
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Søk navn, telefon, ordrenr, bord …"
        aria-label="Søk i bordbestillinger"
      />
      {filtered.length === 0 ? (
        <div className="rounded-lg border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] px-4 py-10 text-center text-sm text-[color:var(--muted)]">
          {rows.length === 0 ? "Ingen bordbestillinger ennå" : "Ingen treff"}
        </div>
      ) : (
        <>
        <ul className="space-y-2 md:hidden">
          {filtered.map((r) => (
            <SeatCard key={`${r.kind}:${r.id}`} eventId={eventId} row={r} />
          ))}
        </ul>
        <div className="tl-table-wrap hidden md:block">
          <table>
            <thead>
              <tr>
                <th>Bord</th>
                <th>Navn</th>
                <th>Bestilt</th>
                <th className="text-right">Pers.</th>
                <th>Notat</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <SeatRow key={`${r.kind}:${r.id}`} eventId={eventId} row={r} />
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
      <p className="text-xs text-[color:var(--muted)]">
        Skriv bordnummer eller navn (f.eks. «12» eller «VIP 3»). Lagres automatisk når du går ut av
        feltet eller trykker Enter. Tømt felt fjerner bordet.
      </p>
    </div>
  );
}
