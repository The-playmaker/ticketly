"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { TableBookingRow } from "@/lib/tables/table-bookings";

/**
 * «Kommet» toggle for a table booking (bar / runner and up). Marks the whole
 * group as arrived at the table; door check-in on tickets is not touched.
 */
export function SeatButton({
  eventId,
  row,
  size = "lg",
}: {
  eventId: string;
  row: Pick<TableBookingRow, "assignmentId" | "seated" | "checkedIn" | "pax" | "name">;
  size?: "lg" | "sm";
}) {
  const router = useRouter();
  const [seated, setSeated] = useState(row.seated);
  const [busy, setBusy] = useState(false);
  if (!row.assignmentId) return null;

  async function toggle() {
    const next = !seated;
    setSeated(next);
    setBusy(true);
    try {
      const res = await fetch(`/api/staff/events/${eventId}/seated`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignmentId: row.assignmentId, seated: next }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        setSeated(!next);
        toast.error(data.error?.message ?? "Kunne ikke lagre");
        return;
      }
      toast.success(next ? `${row.name} er markert som kommet` : "Angret");
      router.refresh();
    } catch {
      setSeated(!next);
      toast.error("Ingen nett – prøv igjen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={busy}
      aria-pressed={seated}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border font-semibold transition active:scale-[0.97] disabled:opacity-60",
        size === "lg" ? "min-h-11 px-4 text-base" : "min-h-9 px-3 text-sm",
        seated
          ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
          : "border-[color:var(--accent)] bg-[color:var(--accent)] text-[color:var(--accent-foreground)]"
      )}
    >
      {seated ? "✓ Kommet · angre" : "Marker kommet"}
    </button>
  );
}
