import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AppError, jsonError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { clientIp } from "@/lib/security/rate-limit";
import { findStaffEvent, hasStaffPermission, withPermissions } from "@/lib/staff/staff-access";
import { ensureTableAssignmentTable } from "@/lib/tables/ensure-table-assignment";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  assignmentId: z.string().min(1).max(64),
  seated: z.boolean(),
});

/**
 * POST /api/staff/events/[id]/seated — bar / runner marks a table booking as
 * «Kommet» (or undoes it). Separate from the door check-in: tickets are not
 * touched. Allowed for everyone who can open the staff view for this event.
 */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const session = await auth();
    if (!session?.user?.id) throw new AppError("UNAUTHORIZED", "Logg inn på nytt", 401);
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      include: {
        memberships: { where: { isActive: true } },
        eventAssignments: { select: { eventId: true } },
      },
    });
    if (!user?.isActive) throw new AppError("UNAUTHORIZED", "Logg inn på nytt", 401);
    const staffUser = await withPermissions(user);
    const event = await findStaffEvent(staffUser, id);
    if (!event) throw new AppError("FORBIDDEN", "Ingen tilgang til dette arrangementet", 403);
    if (!hasStaffPermission(staffUser, event.organizationId, "seat")) {
      throw new AppError("FORBIDDEN", "Du har ikke tilgang til å markere kommet", 403);
    }

    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) throw new AppError("VALIDATION_ERROR", "Ugyldig forespørsel", 400);
    const { assignmentId, seated } = parsed.data;

    await ensureTableAssignmentTable();
    const updated = seated
      ? await prisma.$executeRaw`
          UPDATE "TableAssignment" SET "seatedAt" = NOW(), "seatedById" = ${user.id}
          WHERE "id" = ${assignmentId} AND "eventId" = ${event.id}
        `
      : await prisma.$executeRaw`
          UPDATE "TableAssignment" SET "seatedAt" = NULL, "seatedById" = ${user.id}
          WHERE "id" = ${assignmentId} AND "eventId" = ${event.id}
        `;
    if (!updated) throw new AppError("NOT_FOUND", "Fant ikke bordbookingen", 404);

    await writeAuditLog({
      actorId: user.id,
      organizationId: event.organizationId,
      action: seated ? "TABLE_GUESTS_ARRIVED" : "TABLE_GUESTS_ARRIVED_UNDONE",
      entityType: "TableAssignment",
      entityId: assignmentId,
      ipAddress: clientIp(req),
    });
    return NextResponse.json({ ok: true, seated });
  } catch (e) {
    return jsonError(e);
  }
}
