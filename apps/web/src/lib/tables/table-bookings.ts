import { PaymentStatus, TicketStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ensureTableAssignmentTable } from "@/lib/tables/ensure-table-assignment";

const TABLE_NAME = /\b(bord|table|booth|lounge|sofa|vip|bås|losje)\b/i;

/** A ticket type that is sold as a table/group (bundle or named like one). */
export function isTableTicketType(tt: { name: string; admissionCount: number }): boolean {
  return (tt.admissionCount ?? 1) > 1 || TABLE_NAME.test(tt.name);
}

/** "2" < "10", "VIP 2" < "VIP 10"; unassigned last. */
export function compareTableLabels(a: string | null, b: string | null): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b, "nb", { numeric: true, sensitivity: "base" });
}

/** Marker in GuestListEntry.comment for bookings typed in by admin. */
export const MANUAL_BOOKING_MARK = "Bordbooking (manuell)";

export function cleanTableLabel(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, 40) : "";
}

export type TableBookingRow = {
  kind: "order" | "guest";
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  reference: string; // order number or "Gjesteliste"
  products: string; // "Bord 6 pers × 1"
  pax: number;
  checkedIn: number;
  isTableBooking: boolean;
  /** Entered by hand in admin (phone/Instagram bookings), no QR ticket. */
  manual: boolean;
  tableLabel: string | null;
  note: string | null;
  /** TableAssignment id (needed to mark the group as arrived at the table). */
  assignmentId: string | null;
  /** Marked «Kommet» by bar / runner. Counts the whole group as arrived. */
  seated: boolean;
};

const LIVE_TICKETS: TicketStatus[] = [
  TicketStatus.VALID,
  TicketStatus.CHECKED_IN,
  TicketStatus.TRANSFERRED,
];

/**
 * Paid orders + guest-list entries for an event, with their table assignment.
 * `all = false` keeps only table-like bookings, groups (2+ people) on the guest
 * list, and anything already placed at a table.
 */
export async function loadTableBookings(
  eventId: string,
  opts: { all?: boolean } = {}
): Promise<TableBookingRow[]> {
  await ensureTableAssignmentTable();

  const [orders, guests] = await Promise.all([
    prisma.order.findMany({
      where: {
        eventId,
        paymentStatus: { in: [PaymentStatus.PAID, PaymentStatus.PARTIALLY_REFUNDED] },
      },
      select: {
        id: true,
        orderNumber: true,
        customerFirstName: true,
        customerLastName: true,
        customerPhone: true,
        customerEmail: true,
        items: {
          select: {
            quantity: true,
            name: true,
            ticketType: { select: { name: true, admissionCount: true } },
          },
        },
        tickets: { select: { status: true } },
        tableAssignment: { select: { id: true, tableLabel: true, note: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.guestListEntry.findMany({
      where: { eventId },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        comment: true,
        partySize: true,
        checkedInAt: true,
        ticketType: { select: { name: true, admissionCount: true } },
        tableAssignment: { select: { id: true, tableLabel: true, note: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const seatedRows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "TableAssignment" WHERE "eventId" = ${eventId} AND "seatedAt" IS NOT NULL
  `;
  const seatedIds = new Set(seatedRows.map((r) => r.id));
  const seatInfo = (a: { id: string } | null) => {
    const seated = !!a && seatedIds.has(a.id);
    return { assignmentId: a?.id ?? null, seated };
  };

  const rows: TableBookingRow[] = [];

  for (const o of orders) {
    const live = o.tickets.filter((t) => LIVE_TICKETS.includes(t.status));
    if (live.length === 0) continue; // fully refunded/cancelled
    const isTableBooking = o.items.some((i) =>
      isTableTicketType(i.ticketType ?? { name: i.name, admissionCount: 1 })
    );
    if (!opts.all && !isTableBooking && !o.tableAssignment) continue;
    rows.push({
      kind: "order",
      id: o.id,
      name: `${o.customerFirstName} ${o.customerLastName}`.trim(),
      phone: o.customerPhone,
      email: o.customerEmail,
      reference: o.orderNumber,
      products: o.items.map((i) => `${i.ticketType?.name ?? i.name} × ${i.quantity}`).join(", "),
      pax: live.length,
      checkedIn: seatInfo(o.tableAssignment).seated
        ? live.length
        : live.filter((t) => t.status === TicketStatus.CHECKED_IN).length,
      isTableBooking,
      manual: false,
      tableLabel: o.tableAssignment?.tableLabel ?? null,
      note: o.tableAssignment?.note ?? null,
      ...seatInfo(o.tableAssignment),
    });
  }

  for (const g of guests) {
    const manual = (g.comment ?? "").startsWith(MANUAL_BOOKING_MARK);
    const isTableBooking =
      manual || g.partySize > 1 || (g.ticketType ? isTableTicketType(g.ticketType) : false);
    if (!opts.all && !isTableBooking && !g.tableAssignment) continue;
    rows.push({
      kind: "guest",
      id: g.id,
      name: g.name,
      phone: g.phone,
      email: g.email,
      reference: manual ? "Manuell booking" : "Gjesteliste",
      products: manual
        ? "Manuell bordbooking"
        : [g.ticketType?.name, g.comment].filter(Boolean).join(" · ") || "Gjesteliste",
      pax: g.partySize,
      checkedIn: g.checkedInAt || seatInfo(g.tableAssignment).seated ? g.partySize : 0,
      isTableBooking,
      manual,
      tableLabel: g.tableAssignment?.tableLabel ?? null,
      note: g.tableAssignment?.note ?? null,
      ...seatInfo(g.tableAssignment),
    });
  }

  return rows.sort(
    (a, b) => compareTableLabels(a.tableLabel, b.tableLabel) || a.name.localeCompare(b.name, "nb")
  );
}

/** Group rows by table for the printed list; unassigned last. */
export function groupByTable(rows: TableBookingRow[]) {
  const groups = new Map<string, TableBookingRow[]>();
  for (const r of rows) {
    const key = r.tableLabel ?? "";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => compareTableLabels(a || null, b || null))
    .map(([label, items]) => ({
      label: label || null,
      items,
      pax: items.reduce((s, r) => s + r.pax, 0),
    }));
}
