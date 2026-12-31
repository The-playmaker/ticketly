import { TicketStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ensureTableAssignmentTable } from "@/lib/tables/ensure-table-assignment";
import { loadTableBookings, type TableBookingRow } from "@/lib/tables/table-bookings";

/**
 * Data for the bar / runner view. Everything is stripped down to what the bar
 * needs: names, what they booked, pax, arrival, table and the table note.
 * No phone, e-mail, order numbers, amounts or payment info leave the server.
 */
export async function loadStaffTableRows(eventId: string): Promise<TableBookingRow[]> {
  const rows = await loadTableBookings(eventId);
  return rows.map((r) => ({
    ...r,
    id: `${r.kind}-${r.id.slice(-8)}`,
    phone: null,
    email: null,
    reference: r.kind === "guest" ? "Gjesteliste" : "",
  }));
}

export type StaffAttendee = {
  key: string;
  name: string;
  ticketType: string;
  /** How many of `pax` have arrived. */
  checkedIn: number;
  tableLabel: string | null;
  bookedBy: string | null; // shown when the ticket holder differs from the buyer
  pax: number;
};

const LIVE: TicketStatus[] = [TicketStatus.VALID, TicketStatus.CHECKED_IN, TicketStatus.TRANSFERRED];

export async function loadStaffAttendees(eventId: string): Promise<StaffAttendee[]> {
  await ensureTableAssignmentTable();
  const [tickets, guests] = await Promise.all([
    prisma.ticket.findMany({
      where: { eventId, status: { in: LIVE } },
      select: {
        id: true,
        orderId: true,
        holderName: true,
        status: true,
        ticketType: { select: { name: true } },
        order: {
          select: {
            customerFirstName: true,
            customerLastName: true,
            tableAssignment: { select: { tableLabel: true } },
          },
        },
      },
      take: 5000,
    }),
    prisma.guestListEntry.findMany({
      where: { eventId },
      select: {
        id: true,
        name: true,
        partySize: true,
        checkedInAt: true,
        tableAssignment: { select: { tableLabel: true } },
      },
      take: 2000,
    }),
  ]);

  // One row per person/name per order (a 6-person table is one row "×6", not six)
  const grouped = new Map<string, StaffAttendee>();
  for (const t of tickets) {
    const buyer = `${t.order.customerFirstName} ${t.order.customerLastName}`.trim();
    const name = t.holderName?.trim() || buyer;
    const k = `${t.orderId}|${name.toLowerCase()}|${t.ticketType.name}`;
    const cur = grouped.get(k);
    const inside = t.status === TicketStatus.CHECKED_IN ? 1 : 0;
    if (cur) {
      cur.pax += 1;
      cur.checkedIn += inside;
    } else {
      grouped.set(k, {
        key: `t${grouped.size}`,
        name,
        ticketType: t.ticketType.name,
        checkedIn: inside,
        tableLabel: t.order.tableAssignment?.tableLabel || null,
        bookedBy: name.toLowerCase() !== buyer.toLowerCase() ? buyer : null,
        pax: 1,
      });
    }
  }
  const out: StaffAttendee[] = [...grouped.values()];
  guests.forEach((g, i) =>
    out.push({
      key: `g${i}`,
      name: g.name,
      ticketType: "Gjesteliste",
      checkedIn: g.checkedInAt ? g.partySize : 0,
      tableLabel: g.tableAssignment?.tableLabel || null,
      bookedBy: null,
      pax: g.partySize,
    })
  );
  return out.sort((a, b) => a.name.localeCompare(b.name, "nb"));
}
