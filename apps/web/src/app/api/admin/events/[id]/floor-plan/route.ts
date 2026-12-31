import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireEventManageAccess } from "@/lib/admin/org-access";
import { AppError, jsonError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { clientIp } from "@/lib/security/rate-limit";
import { floorPlanSchema, planProblem, saveVenueLayout } from "@/lib/tables/floor-plan";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PUT /api/admin/events/[id]/floor-plan
 * Save the floor plan of the venue this event is held at (shared by all
 * events at that venue).
 */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { user, event } = await requireEventManageAccess(id);
    const parsed = floorPlanSchema.safeParse(await req.json());
    if (!parsed.success) throw new AppError("VALIDATION_ERROR", "Ugyldig bordkart", 400);
    const problem = planProblem(parsed.data);
    if (problem) throw new AppError("VALIDATION_ERROR", problem, 400);

    const venue = await prisma.event.findUnique({
      where: { id: event.id },
      select: { venue: { select: { name: true } } },
    });
    await saveVenueLayout(event.organizationId, venue?.venue?.name, parsed.data, user.id);
    await writeAuditLog({
      actorId: user.id,
      organizationId: event.organizationId,
      action: "FLOOR_PLAN_SAVED",
      entityType: "Organization",
      entityId: event.organizationId,
      metadata: { venue: venue?.venue?.name ?? "", floors: parsed.data.floors.length },
      ipAddress: clientIp(req),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
