"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type TicketLine = {
  ticketTypeId: string;
  name: string;
  quantity: number;
  admissionCount: number;
};

/**
 * One name field per ticket when buying more than one. The first ticket is the
 * buyer's own and uses the name from the contact fields.
 */
export function AttendeeNamesFields({
  lines,
  buyerName,
  required,
  values,
  error,
  onChange,
}: {
  lines: TicketLine[];
  buyerName: string;
  required: boolean;
  values: Record<string, string>;
  error: string | null;
  onChange: (key: string, value: string) => void;
}) {
  const slots: { key: string; label: string; typeName: string }[] = [];
  for (const line of lines) {
    const count = line.quantity * Math.max(1, line.admissionCount || 1);
    for (let i = 0; i < count; i++) {
      slots.push({
        key: `${line.ticketTypeId}:${i}`,
        label: `Billett ${slots.length + 1}`,
        typeName: line.name,
      });
    }
  }
  if (slots.length < 2) return null;

  return (
    <fieldset id="attendee-names" className="space-y-3 rounded-lg border border-[color:var(--outline)]/35 p-4">
      <legend className="px-1 text-sm font-medium">Navn på billettene</legend>
      <p className="text-xs text-[color:var(--muted)]">
        {required
          ? "Arrangøren krever navn på alle billetter. Navnet står på billetten og kan bli sjekket mot legitimasjon i døra."
          : "Valgfritt. Navnet står på billetten. Tomme felt får ditt navn."}
      </p>

      <div className="flex items-center justify-between gap-3 rounded-md bg-[color:var(--surface-high)] px-3 py-2 text-sm">
        <span className="text-[color:var(--muted)]">
          {slots[0]!.label} · {slots[0]!.typeName}
        </span>
        <span className="truncate font-medium">{buyerName || "Deg"}</span>
      </div>

      {slots.slice(1).map((slot) => (
        <div key={slot.key}>
          <Label htmlFor={`attendee-${slot.key}`}>
            {slot.label} · {slot.typeName}
            {required ? "" : " (valgfritt)"}
          </Label>
          <Input
            id={`attendee-${slot.key}`}
            autoComplete="off"
            maxLength={100}
            placeholder="Fornavn Etternavn"
            value={values[slot.key] ?? ""}
            onChange={(e) => onChange(slot.key, e.target.value)}
            aria-invalid={Boolean(error) && required && !values[slot.key]?.trim()}
          />
        </div>
      ))}

      {error ? <p className="text-sm text-red-400">{error}</p> : null}
    </fieldset>
  );
}
