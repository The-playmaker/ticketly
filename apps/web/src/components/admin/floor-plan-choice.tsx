"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type LayoutOption = { venueKey: string; venueName: string; tables: number; seats: number };

/** "Bordkart for dette arrangementet": automatic (own venue) or any saved map. */
export function FloorPlanChoice({
  eventId,
  choiceKey,
  eventVenueName,
  autoSaved,
  options,
}: {
  eventId: string;
  choiceKey: string | null;
  eventVenueName: string;
  autoSaved: boolean;
  options: LayoutOption[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(choiceKey ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function change(next: string) {
    const prev = value;
    setValue(next);
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/admin/events/${eventId}/floor-plan/choice`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ venueKey: next === "" ? null : next }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        setValue(prev);
        setErr(data.error?.message ?? "Kunne ikke bytte kart");
        return;
      }
      router.refresh();
    } catch {
      setValue(prev);
      setErr("Ingen nett – prøv igjen");
    } finally {
      setBusy(false);
    }
  }

  const autoLabel = `Automatisk – ${eventVenueName || "standard"}${autoSaved ? "" : " (ikke lagret ennå)"}`;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-3">
      <label htmlFor="fp-choice" className="text-sm font-medium">
        Bordkart for dette arrangementet
      </label>
      <select
        id="fp-choice"
        value={value}
        disabled={busy}
        onChange={(e) => void change(e.target.value)}
        className="h-10 min-w-0 flex-1 rounded-md border border-[color:var(--outline)]/50 bg-[color:var(--surface-high)] px-2 text-sm sm:max-w-md"
      >
        <option value="">{autoLabel}</option>
        {options.map((o) => (
          <option key={o.venueKey} value={o.venueKey}>
            {o.venueName || "Standard"} · {o.tables} bord · {o.seats} pl.
          </option>
        ))}
      </select>
      {busy ? <span className="text-xs text-[color:var(--muted)]">Bytter…</span> : null}
      {err ? <span className="w-full text-xs text-red-300">{err}</span> : null}
    </div>
  );
}
