import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireEventManageAccess } from "@/lib/admin/org-access";
import { AppError, jsonError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { clientIp } from "@/lib/security/rate-limit";
import { ensureTableAssignmentTable } from "@/lib/tables/ensure-table-assignment";
import { MANUAL_BOOKING_MARK, cleanTableLabel } from "@/lib/tables/table-bookings";

type Ctx = { params: Promise<{ id: string }> };

const clean = (s: string | undefined, max: number) =>
  (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const createSchema = z.object({
  name: z.string().max(200),
  phone: z.string().max(40).optional(),
  email: z.string().max(200).optional(),
  partySize: z.coerce.number().int().min(1).max(100),
  tableLabel: z.string().max(200).optional(),
  note: z.string().max(500).optional(),
});

const patchSchema = z.object({
  id: z.string().min(1).max(64),
  arrived: z.boolean(),
});

async function manualEntry(eventId: string, id: string) {
  const entry = await prisma.guestListEntry.findFirst({
    where: { id, eventId, comment: { startsWith: MANUAL_BOOKING_MARK } },
    select: { id: true, name: true },
  });
  if (!entry) throw new AppError("NOT_FOUND", "Fant ikke bookingen", 404);
  return entry;
}

/** POST — add a table booking made outside Ticketly (phone, Instagram, …). */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const { id: eventId } = await ctx.params;
    const { user, event } = await requireEventManageAccess(eventId);
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) throw new AppError("VALIDATION_ERROR", "Sjekk feltene (antall må være 1–100)", 400);
    const name = clean(parsed.data.name, 120);
    if (!name) throw new AppError("VALIDATION_ERROR", "Navn mangler", 400);
    const tableLabel = cleanTableLabel(parsed.data.tableLabel);
    const note = clean(parsed.data.note, 300);
    const email = clean(parsed.data.email, 200).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError("VALIDATION_ERROR", "Ugyldig e-post", 400);
    }

    await ensureTableAssignmentTable();
    const entry = await prisma.$transaction(async (tx) => {
      const created = await tx.guestListEntry.create({
        data: {
          eventId: event.id,
          name,
          phone: clean(parsed.data.phone, 40) || null,
          email: email || null,
          partySize: parsed.data.partySize,
          comment: MANUAL_BOOKING_MARK,
          createdById: user.id,
        },
        select: { id: true },
      });
      if (tableLabel || note) {
        await tx.tableAssignment.create({
          data: {
            eventId: event.id,
            guestListEntryId: created.id,
            tableLabel,
            note: note || null,
            updatedById: user.id,
          },
        });
      }
      return created;
    });

    await writeAuditLog({
      actorId: user.id,
      organizationId: event.organizationId,
      action: "MANUAL_TABLE_BOOKING_CREATED",
      entityType: "GuestListEntry",
      entityId: entry.id,
      metadata: { eventId: event.id, name, partySize: parsed.data.partySize, tableLabel },
      ipAddress: clientIp(req),
    });
    return NextResponse.json({ id: entry.id }, { status: 201 });
  } catch (e) {
    return jsonError(e);
  }
}

/** PATCH — mark a manual booking as arrived / not arrived (no QR to scan). */
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const { id: eventId } = await ctx.params;
    const { user, event } = await requireEventManageAccess(eventId);
    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) throw new AppError("VALIDATION_ERROR", "Ugyldig forespørsel", 400);
    const entry = await manualEntry(event.id, parsed.data.id);
    await prisma.guestListEntry.update({
      where: { id: entry.id },
      data: { checkedInAt: parsed.data.arrived ? new Date() : null },
    });
    await writeAuditLog({
      actorId: user.id,
      organizationId: event.organizationId,
      action: parsed.data.arrived ? "MANUAL_TABLE_BOOKING_ARRIVED" : "MANUAL_TABLE_BOOKING_UNARRIVED",
      entityType: "GuestListEntry",
      entityId: entry.id,
      metadata: { eventId: event.id },
      ipAddress: clientIp(req),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}

/** DELETE ?bookingId= — remove a manual booking (only ones entered by hand). */
export async function DELETE(req: Request, ctx: Ctx) {
  try {
    const { id: eventId } = await ctx.params;
    const { user, event } = await requireEventManageAccess(eventId);
    const bookingId = new URL(req.url).searchParams.get("bookingId") ?? "";
    const entry = await manualEntry(event.id, bookingId);
    await prisma.guestListEntry.delete({ where: { id: entry.id } });
    await writeAuditLog({
      actorId: user.id,
      organizationId: event.organizationId,
      action: "MANUAL_TABLE_BOOKING_DELETED",
      entityType: "GuestListEntry",
      entityId: entry.id,
      metadata: { eventId: event.id, name: entry.name },
      ipAddress: clientIp(req),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
