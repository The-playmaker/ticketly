"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import type { TableBookingRow } from "@/lib/tables/table-bookings";

type SaveState = "idle" | "saving" | "saved" | "error";

function SeatRow({ eventId, row }: { eventId: string; row: TableBookingRow }) {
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

  return (
    <tr>
      <td className="w-28">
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
          className="h-9 min-h-9 text-center font-semibold"
        />
      </td>
      <td>
        <div className="font-medium text-foreground">{row.name}</div>
        <div className="text-xs text-[color:var(--muted)]">
          {[row.phone, row.reference].filter(Boolean).join(" · ")}
        </div>
      </td>
      <td className="text-sm">{row.products}</td>
      <td className="text-right tabular-nums">
        <span className="font-semibold text-foreground">{row.pax}</span>
        {row.checkedIn > 0 ? (
          <div className="text-xs text-emerald-300">{row.checkedIn} inne</div>
        ) : null}
      </td>
      <td className="min-w-48">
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
          className="h-9 min-h-9"
        />
      </td>
      <td className="w-16 text-xs">
        {state === "saving" ? (
          <span className="text-[color:var(--muted)]">Lagrer…</span>
        ) : state === "saved" ? (
          <span className="text-emerald-300">✓ Lagret</span>
        ) : state === "error" ? (
          <span className="text-red-300" title={error ?? undefined}>
            Feil
          </span>
        ) : null}
      </td>
    </tr>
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
        <div className="tl-table-wrap">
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
      )}
      <p className="text-xs text-[color:var(--muted)]">
        Skriv bordnummer eller navn (f.eks. «12» eller «VIP 3»). Lagres automatisk når du går ut av
        feltet eller trykker Enter. Tømt felt fjerner bordet.
      </p>
    </div>
  );
}
