import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOrgConsoleSession, assertOrgConsoleAccess } from "@/lib/admin/org-access";
import { canManageEvents, isSuperAdmin } from "@/lib/auth/rbac";
import { AppError, jsonError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { clientIp } from "@/lib/security/rate-limit";
import { floorPlanSchema, planProblem, saveVenueLayout, venueKeyFor } from "@/lib/tables/floor-plan";

const bodySchema = z.object({
  organizationId: z.string().min(1).max(64),
  venueName: z.string().max(200),
  plan: floorPlanSchema,
});

/**
 * PUT /api/admin/venues/layout — save the floor plan for an organization's venue.
 * Organizer admins / event managers of that organization (or super admin).
 */
export async function PUT(req: Request) {
  try {
    const { user } = await requireOrgConsoleSession();
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) throw new AppError("VALIDATION_ERROR", "Ugyldig bordkart", 400);
    const { organizationId, venueName, plan } = parsed.data;
    assertOrgConsoleAccess(user, organizationId);
    if (!isSuperAdmin(user) && !canManageEvents(user, organizationId)) {
      throw new AppError("FORBIDDEN", "Du kan ikke endre bordkart for denne organisasjonen", 403);
    }
    const problem = planProblem(plan);
    if (problem) throw new AppError("VALIDATION_ERROR", problem, 400);

    await saveVenueLayout(organizationId, venueName, plan, user.id);
    await writeAuditLog({
      actorId: user.id,
      organizationId,
      action: "FLOOR_PLAN_SAVED",
      entityType: "Organization",
      entityId: organizationId,
      metadata: { venue: venueName, venueKey: venueKeyFor(venueName), floors: plan.floors.length },
      ipAddress: clientIp(req),
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
