import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireEventManageAccess } from "@/lib/admin/org-access";
import { AppError, jsonError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { clientIp } from "@/lib/security/rate-limit";
import { ensureFloorPlanTable, setEventFloorPlanChoice } from "@/lib/tables/floor-plan";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({ venueKey: z.string().max(200).nullable() });

/**
 * PUT /api/admin/events/[id]/floor-plan/choice
 * Pick which saved floor plan this event uses. venueKey null = automatic
 * (the layout of the event's own venue).
 */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { user, event } = await requireEventManageAccess(id);
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) throw new AppError("VALIDATION_ERROR", "Ugyldig valg", 400);
    const { venueKey } = parsed.data;

    if (venueKey !== null) {
      await ensureFloorPlanTable();
      const found = await prisma.$queryRaw<{ n: number }[]>`
        SELECT 1 AS n FROM "VenueLayout"
        WHERE "organizationId" = ${event.organizationId} AND "venueKey" = ${venueKey}
      `;
      if (!found.length) throw new AppError("NOT_FOUND", "Fant ikke bordkartet", 404);
    }

    await setEventFloorPlanChoice(event.id, venueKey, user.id);
    await writeAuditLog({
      actorId: user.id,
      organizationId: event.organizationId,
      action: "FLOOR_PLAN_CHOSEN",
      entityType: "Event",
      entityId: event.id,
      metadata: { venueKey },
      ipAddress: clientIp(req),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
