import { NextResponse } from "next/server";
import { requireEventManageAccess } from "@/lib/admin/org-access";
import { AppError, jsonError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { clientIp } from "@/lib/security/rate-limit";
import { floorPlanSchema, saveFloorPlan } from "@/lib/tables/floor-plan";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PUT /api/admin/events/[id]/floor-plan
 * Save the venue floor plan for the event's organization (shared by all its events).
 */
export async function PUT(req: Request, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const { user, event } = await requireEventManageAccess(id);
    const parsed = floorPlanSchema.safeParse(await req.json());
    if (!parsed.success) {
      throw new AppError("VALIDATION_ERROR", "Ugyldig bordkart", 400);
    }
    const labels = parsed.data.floors.flatMap((f) =>
      f.items.filter((i) => i.type === "table").map((i) => i.label.trim().toLowerCase())
    );
    if (labels.some((l) => !l)) {
      throw new AppError("VALIDATION_ERROR", "Alle bord må ha et navn/nummer", 400);
    }
    const dupe = labels.find((l, i) => labels.indexOf(l) !== i);
    if (dupe) throw new AppError("VALIDATION_ERROR", `Bordnavnet «${dupe}» er brukt to ganger`, 400);

    await saveFloorPlan(event.organizationId, parsed.data, user.id);
    await writeAuditLog({
      actorId: user.id,
      organizationId: event.organizationId,
      action: "FLOOR_PLAN_SAVED",
      entityType: "Organization",
      entityId: event.organizationId,
      metadata: { tables: labels.length, floors: parsed.data.floors.length },
      ipAddress: clientIp(req),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
