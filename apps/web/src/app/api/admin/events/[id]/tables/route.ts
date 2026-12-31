import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireEventManageAccess } from "@/lib/admin/org-access";
import { AppError, jsonError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { clientIp } from "@/lib/security/rate-limit";
import { ensureTableAssignmentTable } from "@/lib/tables/ensure-table-assignment";
import { cleanTableLabel } from "@/lib/tables/table-bookings";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  kind: z.enum(["order", "guest"]),
  id: z.string().min(1).max(64),
  tableLabel: z.string().max(200).optional().default(""),
  note: z.string().max(500).optional().default(""),
});

/**
 * PUT /api/admin/events/[id]/tables
 * Place an order or guest-list entry at a table. Empty table + empty note removes it.
 */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    const { id: eventId } = await ctx.params;
    const { user, event } = await requireEventManageAccess(eventId);
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) throw new AppError("VALIDATION_ERROR", "Ugyldig forespørsel", 400);
    const { kind, id } = parsed.data;
    const tableLabel = cleanTableLabel(parsed.data.tableLabel);
    const note = parsed.data.note.replace(/\s+/g, " ").trim().slice(0, 300);

    // The booking must belong to this event (no cross-event / cross-org writes)
    const owner =
      kind === "order"
        ? await prisma.order.findFirst({ where: { id, eventId: event.id }, select: { id: true } })
        : await prisma.guestListEntry.findFirst({
            where: { id, eventId: event.id },
            select: { id: true },
          });
    if (!owner) throw new AppError("NOT_FOUND", "Bestillingen finnes ikke på dette arrangementet", 404);

    await ensureTableAssignmentTable();
    const where = kind === "order" ? { orderId: id } : { guestListEntryId: id };

    if (!tableLabel && !note) {
      await prisma.tableAssignment.deleteMany({ where });
    } else {
      await prisma.tableAssignment.upsert({
        where,
        create: {
          eventId: event.id,
          ...(kind === "order" ? { orderId: id } : { guestListEntryId: id }),
          tableLabel,
          note: note || null,
          updatedById: user.id,
        },
        update: { tableLabel, note: note || null, updatedById: user.id },
      });
    }

    await writeAuditLog({
      actorId: user.id,
      organizationId: event.organizationId,
      action: "TABLE_ASSIGNED",
      entityType: kind === "order" ? "Order" : "GuestListEntry",
      entityId: id,
      metadata: { eventId: event.id, tableLabel, note },
      ipAddress: clientIp(req),
    });

    return NextResponse.json({ tableLabel: tableLabel || null, note: note || null });
  } catch (e) {
    return jsonError(e);
  }
}
