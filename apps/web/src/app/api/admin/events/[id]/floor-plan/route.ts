import { NextResponse } from "next/server";
import { requireEventManageAccess } from "@/lib/admin/org-access";
import { AppError, jsonError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { clientIp } from "@/lib/security/rate-limit";
import { floorPlanSchema, loadFloorPlanForEvent, planProblem, saveVenueLayout } from "@/lib/tables/floor-plan";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PUT /api/admin/events/[id]/floor-plan
 * Save the floor plan this event uses (shared by all events using it).
 */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { user, event } = await requireEventManageAccess(id);
    const parsed = floorPlanSchema.safeParse(await req.json());
    if (!parsed.success) throw new AppError("VALIDATION_ERROR", "Ugyldig bordkart", 400);
    const problem = planProblem(parsed.data);
    if (problem) throw new AppError("VALIDATION_ERROR", problem, 400);

    // Save to the layout this event uses (its picked map, or its own venue)
    const current = await loadFloorPlanForEvent(event.id);
    await saveVenueLayout(event.organizationId, current.venueName, parsed.data, user.id);
    await writeAuditLog({
      actorId: user.id,
      organizationId: event.organizationId,
      action: "FLOOR_PLAN_SAVED",
      entityType: "Organization",
      entityId: event.organizationId,
      metadata: { venue: current.venueName, floors: parsed.data.floors.length },
      ipAddress: clientIp(req),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
