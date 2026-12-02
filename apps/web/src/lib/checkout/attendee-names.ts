import { AppError } from "@/lib/api-error";

export const ATTENDEE_NAME_MAX = 100;

export type AttendeeNamesInput = { ticketTypeId: string; names: string[] }[];

type Line = { ticketTypeId: string; quantity: number; admissionCount: number };

/** Number of QR tickets a line issues (bundles: quantity × admissionCount). */
export function ticketsForLine(line: Line): number {
  return line.quantity * Math.max(1, line.admissionCount || 1);
}

export function totalTickets(lines: Line[]): number {
  return lines.reduce((s, l) => s + ticketsForLine(l), 0);
}

function clean(name: unknown): string {
  return typeof name === "string"
    ? name.replace(/\s+/g, " ").trim().slice(0, ATTENDEE_NAME_MAX)
    : "";
}

/**
 * Normalize names from checkout into one array per ticket type, sized to the
 * number of tickets that type issues. Empty entries mean "use the buyer's name".
 *
 * When `required`, every ticket except the very first one in the order (the
 * buyer's own) must have a name.
 */
export function normalizeAttendeeNames(
  lines: Line[],
  input: AttendeeNamesInput | undefined,
  required: boolean
): Map<string, string[]> {
  const byType = new Map<string, string[]>();
  for (const entry of input ?? []) {
    if (!byType.has(entry.ticketTypeId)) byType.set(entry.ticketTypeId, entry.names ?? []);
  }

  const result = new Map<string, string[]>();
  let slot = 0;
  let missing = 0;
  for (const line of lines) {
    const count = ticketsForLine(line);
    const given = byType.get(line.ticketTypeId) ?? [];
    const names: string[] = [];
    for (let i = 0; i < count; i++) {
      const n = clean(given[i]);
      if (required && !n && slot > 0) missing++;
      names.push(n);
      slot++;
    }
    result.set(line.ticketTypeId, names);
  }

  if (missing > 0) {
    throw new AppError(
      "ATTENDEE_NAMES_REQUIRED",
      missing === 1
        ? "Skriv inn navn på alle billettene (1 mangler)"
        : `Skriv inn navn på alle billettene (${missing} mangler)`,
      400
    );
  }
  return result;
}

/** Name to print on ticket `index` of an order item. */
export function holderNameFor(
  holderNames: string[] | null | undefined,
  index: number,
  buyerName: string
): string {
  return clean(holderNames?.[index]) || buyerName;
}
