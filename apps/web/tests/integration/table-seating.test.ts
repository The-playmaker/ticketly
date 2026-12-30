import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient, PaymentStatus, TicketStatus } from "@prisma/client";
import { randomBytes } from "node:crypto";

const prisma = new PrismaClient();

const ctx = vi.hoisted(() => ({ eventId: "", organizationId: "" }));
vi.mock("@/lib/admin/org-access", () => ({
  requireEventManageAccess: vi.fn(async (id: string) => {
    if (id !== ctx.eventId) throw Object.assign(new Error("Forbidden"), { status: 403 });
    return {
      user: { id: "admin-test" },
      event: { id: ctx.eventId, organizationId: ctx.organizationId },
    };
  }),
}));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn(async () => undefined) }));

import { loadTableBookings, groupByTable } from "@/lib/tables/table-bookings";
import { PUT } from "@/app/api/admin/events/[id]/tables/route";

const tag = randomBytes(3).toString("hex");
const put = (body: unknown, eventId = ctx.eventId) =>
  PUT(new Request("http://x", { method: "PUT", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: eventId }),
  });

describe("table seating (bordplassering)", () => {
  let tableOrderId = "";
  let regularOrderId = "";
  let guestId = "";
  let otherEventOrderId = "";

  beforeAll(async () => {
    // Simulate prod: the table does not exist before first use
    await prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS "TableAssignment"`);

    const events = await prisma.event.findMany({ take: 2, orderBy: { createdAt: "asc" } });
    const event = events[0]!;
    ctx.eventId = event.id;
    ctx.organizationId = event.organizationId;

    const bordType = await prisma.ticketType.create({
      data: { eventId: event.id, name: `Bord 6 pers ${tag}`, price: 300000, quantityTotal: 10, admissionCount: 6 },
    });
    const stdType = await prisma.ticketType.create({
      data: { eventId: event.id, name: `Standard ${tag}`, price: 30000, quantityTotal: 100 },
    });

    async function paidOrder(eventId: string, typeId: string, qty: number, admit: number, first: string) {
      const order = await prisma.order.create({
        data: {
          orderNumber: `TST-${tag}-${first}`,
          organizationId: ctx.organizationId,
          eventId,
          customerEmail: `${first.toLowerCase()}@example.com`,
          customerFirstName: first,
          customerLastName: "Test",
          customerPhone: "+4799999999",
          subtotal: 1000,
          total: 1000,
          paymentStatus: PaymentStatus.PAID,
          items: { create: { ticketTypeId: typeId, quantity: qty, unitPrice: 1000, total: 1000, name: "x" } },
        },
        include: { items: true },
      });
      for (let i = 0; i < qty * admit; i++) {
        await prisma.ticket.create({
          data: {
            publicId: `TKT-${tag}-${first}-${i}`,
            tokenHash: randomBytes(16).toString("hex"),
            orderId: order.id,
            orderItemId: order.items[0]!.id,
            eventId,
            ticketTypeId: typeId,
            status: i === 0 ? TicketStatus.CHECKED_IN : TicketStatus.VALID,
          },
        });
      }
      return order.id;
    }

    tableOrderId = await paidOrder(event.id, bordType.id, 1, 6, "Bordkunde");
    regularOrderId = await paidOrder(event.id, stdType.id, 2, 1, "Vanlig");
    const guest = await prisma.guestListEntry.create({
      data: { eventId: event.id, name: `Gjest ${tag}`, partySize: 4, comment: "VIP-gjeng" },
    });
    guestId = guest.id;

    const other = events[1] ?? events[0]!;
    if (other.id !== event.id) {
      const t = await prisma.ticketType.create({
        data: { eventId: other.id, name: `Bord annet ${tag}`, price: 1, quantityTotal: 1, admissionCount: 4 },
      });
      otherEventOrderId = await paidOrder(other.id, t.id, 1, 4, "Annen");
    }
  });

  afterAll(async () => {
    await prisma.ticket.deleteMany({ where: { publicId: { startsWith: `TKT-${tag}` } } });
    await prisma.order.deleteMany({ where: { orderNumber: { startsWith: `TST-${tag}` } } });
    await prisma.guestListEntry.deleteMany({ where: { name: `Gjest ${tag}` } });
    await prisma.ticketType.deleteMany({ where: { name: { endsWith: tag } } });
    await prisma.$disconnect();
  });

  it("creates the table on first use and lists table bookings + guest groups", async () => {
    const rows = await loadTableBookings(ctx.eventId);
    const reg = await prisma.$queryRaw<{ t: string | null }[]>`SELECT to_regclass('public."TableAssignment"')::text AS t`;
    expect(reg[0]?.t).toBeTruthy();

    const table = rows.find((r) => r.id === tableOrderId)!;
    expect(table).toMatchObject({ kind: "order", pax: 6, checkedIn: 1, isTableBooking: true, tableLabel: null });
    expect(rows.find((r) => r.id === guestId)).toMatchObject({ kind: "guest", pax: 4 });
    // Regular 2-ticket order is hidden by default, shown with all
    expect(rows.find((r) => r.id === regularOrderId)).toBeUndefined();
    const all = await loadTableBookings(ctx.eventId, { all: true });
    expect(all.find((r) => r.id === regularOrderId)).toMatchObject({ pax: 2 });
  });

  it("assigns, updates and clears a table via the API", async () => {
    let res = await put({ kind: "order", id: tableOrderId, tableLabel: " 12 ", note: "2 flasker" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ tableLabel: "12", note: "2 flasker" });

    res = await put({ kind: "guest", id: guestId, tableLabel: "VIP 2" });
    expect(res.status).toBe(200);
    res = await put({ kind: "order", id: regularOrderId, tableLabel: "2" });
    expect(res.status).toBe(200);

    let rows = await loadTableBookings(ctx.eventId);
    expect(rows.find((r) => r.id === tableOrderId)).toMatchObject({ tableLabel: "12", note: "2 flasker" });
    // Once placed at a table, a regular order shows in the default list too
    expect(rows.find((r) => r.id === regularOrderId)?.tableLabel).toBe("2");

    const groups = groupByTable(rows).filter((g) => ["2", "12", "VIP 2"].includes(g.label ?? ""));
    expect(groups.map((g) => g.label)).toEqual(["2", "12", "VIP 2"]); // numeric-aware order

    res = await put({ kind: "order", id: tableOrderId, tableLabel: "14", note: "" });
    expect(await res.json()).toEqual({ tableLabel: "14", note: null });

    res = await put({ kind: "order", id: regularOrderId, tableLabel: "", note: "" });
    expect(res.status).toBe(200);
    rows = await loadTableBookings(ctx.eventId);
    expect(rows.find((r) => r.id === regularOrderId)).toBeUndefined();
    expect(await prisma.tableAssignment.count({ where: { orderId: regularOrderId } })).toBe(0);
  });

  it("refuses bookings from another event", async () => {
    if (!otherEventOrderId) return;
    const res = await put({ kind: "order", id: otherEventOrderId, tableLabel: "1" });
    expect(res.status).toBe(404);
    expect(await prisma.tableAssignment.count({ where: { orderId: otherEventOrderId } })).toBe(0);
  });

  it("deleting an order removes its table assignment (cascade)", async () => {
    const before = await prisma.tableAssignment.count({ where: { orderId: tableOrderId } });
    expect(before).toBe(1);
    await prisma.ticket.deleteMany({ where: { orderId: tableOrderId } });
    await prisma.order.delete({ where: { id: tableOrderId } });
    expect(await prisma.tableAssignment.count({ where: { orderId: tableOrderId } })).toBe(0);
  });
});
