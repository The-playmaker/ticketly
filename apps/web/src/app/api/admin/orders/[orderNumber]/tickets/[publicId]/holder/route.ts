import { NextResponse } from "next/server";
import { z } from "zod";
import { TicketStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireOrderManageAccess } from "@/lib/admin/org-access";
import { AppError, jsonError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { clientIp } from "@/lib/security/rate-limit";
import { ATTENDEE_NAME_MAX } from "@/lib/checkout/attendee-names";

type Ctx = { params: Promise<{ orderNumber: string; publicId: string }> };

const bodySchema = z.object({
  name: z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(1, "Navn mangler").max(ATTENDEE_NAME_MAX)),
});

const EDITABLE: TicketStatus[] = [
  TicketStatus.VALID,
  TicketStatus.CHECKED_IN,
  TicketStatus.TRANSFERRED,
];

/**
 * PATCH /api/admin/orders/[orderNumber]/tickets/[publicId]/holder
 * Body: { "name": "Ola Nordmann" } — change the name printed on one ticket.
 * Org admin/manager with order access (or SUPER_ADMIN). Audit-logged.
 */
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const { orderNumber, publicId } = await ctx.params;
    const { user, order } = await requireOrderManageAccess(orderNumber);
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError("VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Ugyldig navn", 400);
    }

    const ticket = await prisma.ticket.findFirst({
      where: { publicId, orderId: order.id },
      select: { id: true, holderName: true, status: true },
    });
    if (!ticket) throw new AppError("NOT_FOUND", "Billett ikke funnet på denne ordren", 404);
    if (!EDITABLE.includes(ticket.status)) {
      throw new AppError("TICKET_NOT_EDITABLE", "Kan ikke endre navn på refundert/kansellert billett", 409);
    }

    const name = parsed.data.name;
    if (name === ticket.holderName) {
      return NextResponse.json({ holderName: name, unchanged: true });
    }

    await prisma.ticket.update({ where: { id: ticket.id }, data: { holderName: name } });
    await writeAuditLog({
      actorId: user.id,
      organizationId: order.organizationId,
      action: "TICKET_HOLDER_NAME_CHANGED",
      entityType: "Ticket",
      entityId: ticket.id,
      metadata: { orderNumber, publicId, from: ticket.holderName, to: name },
      ipAddress: clientIp(req),
    });

    return NextResponse.json({ holderName: name, unchanged: false });
  } catch (e) {
    return jsonError(e);
  }
}
