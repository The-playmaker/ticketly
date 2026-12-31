import { NextResponse } from "next/server";
import { ensureBarStaffRole } from "@/lib/auth/ensure-bar-staff-role";
import { OrgRole } from "@prisma/client";
import { z } from "zod";
import { emailSchema } from "@ticketly/validation";
import {
  requireAdminSession,
  resolveOrgIdParam,
  requireOrgAdmin,
} from "@/lib/admin/org-access";
import { UserAdminService } from "@/services/user-admin-service";
import { AppError, jsonError } from "@/lib/api-error";
import { clientIp } from "@/lib/security/rate-limit";
import { canManageTeam, isSuperAdmin } from "@/lib/auth/rbac";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { updateMemberOverrides } from "@/lib/auth/member-permissions";

async function resolveManagedOrg(req: Request) {
  const session = await requireAdminSession();
  const url = new URL(req.url);
  const user = {
    id: session.user.id,
    email: session.user.email!,
    globalRole: session.user.globalRole,
    isActive: session.user.isActive !== false,
    memberships: session.user.memberships,
  };
  const orgId = await resolveOrgIdParam(user, url.searchParams.get("organizationId"), {
    requireOrg: true,
  });
  if (!orgId) throw new AppError("ORG_CONTEXT_REQUIRED", "Velg en organisasjon", 400);
  if (!canManageTeam(user, orgId) && !isSuperAdmin(user)) {
    throw new AppError("FORBIDDEN", "Ingen tilgang", 403);
  }
  return { session, orgId, user };
}

export async function GET(req: Request) {
  try {
    const { orgId } = await resolveManagedOrg(req);
    const team = await UserAdminService.listOrgTeam(orgId);
    return NextResponse.json({ organizationId: orgId, ...team });
  } catch (e) {
    return jsonError(e);
  }
}

const inviteSchema = z.object({
  email: emailSchema,
  role: z.nativeEnum(OrgRole),
  restrictedEventIds: z.array(z.string()).optional(),
  organizationId: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = inviteSchema.parse(await req.json());
    const session = await requireAdminSession();
    const user = {
      id: session.user.id,
      email: session.user.email!,
      globalRole: session.user.globalRole,
      isActive: session.user.isActive !== false,
      memberships: session.user.memberships,
    };
    const orgId = await resolveOrgIdParam(user, body.organizationId, { requireOrg: true });
    if (!orgId) return NextResponse.json({ error: "No org" }, { status: 400 });
    await requireOrgAdmin(orgId);
    if (body.role === OrgRole.BAR_STAFF) await ensureBarStaffRole();

    const result = await UserAdminService.inviteToOrganization({
      actorId: session.user.id,
      organizationId: orgId,
      email: body.email,
      role: body.role,
      restrictedEventIds: body.restrictedEventIds,
      ipAddress: clientIp(req),
    });
    return NextResponse.json(result);
  } catch (e) {
    return jsonError(e);
  }
}

const patchSchema = z.object({
  userId: z.string().min(1).optional(),
  invitationId: z.string().min(1).optional(),
  canRefund: z.boolean().optional(),
  /** Per-person permissions: true/false, or null = back to role default. */
  permissions: z
    .object({ staffView: z.boolean().nullable().optional(), seat: z.boolean().nullable().optional() })
    .optional(),
  organizationId: z.string().optional(),
  role: z.nativeEnum(OrgRole).optional(),
  isActive: z.boolean().optional(),
  restrictedEventIds: z.array(z.string()).nullable().optional(),
  action: z.enum(["update", "remove", "revokeInvite"]).default("update"),
});

export async function PATCH(req: Request) {
  try {
    const body = patchSchema.parse(await req.json());
    const session = await requireAdminSession();
    const user = {
      id: session.user.id,
      email: session.user.email!,
      globalRole: session.user.globalRole,
      isActive: session.user.isActive !== false,
      memberships: session.user.memberships,
    };
    const orgId = await resolveOrgIdParam(user, body.organizationId, { requireOrg: true });
    if (!orgId) return NextResponse.json({ error: "No org" }, { status: 400 });
    await requireOrgAdmin(orgId);
    const ip = clientIp(req);

    if (body.action === "revokeInvite") {
      if (!body.invitationId) throw new AppError("VALIDATION_ERROR", "Mangler invitasjon", 400);
      return NextResponse.json(
        await UserAdminService.revokeInvitation({
          actorId: session.user.id,
          organizationId: orgId,
          invitationId: body.invitationId,
          ipAddress: ip,
        })
      );
    }
    if (!body.userId) throw new AppError("VALIDATION_ERROR", "Mangler bruker", 400);
    const userId = body.userId;

    if (body.action === "remove") {
      return NextResponse.json(
        await UserAdminService.removeFromOrganization({
          actorId: session.user.id,
          organizationId: orgId,
          userId,
          ipAddress: ip,
        })
      );
    }

    if (body.permissions) {
      const member = await prisma.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId: orgId, userId } },
        select: { id: true },
      });
      if (!member) throw new AppError("NOT_FOUND", "Medlem ikke funnet", 404);
      const stored = await updateMemberOverrides(orgId, userId, body.permissions, session.user.id);
      await writeAuditLog({
        actorId: session.user.id,
        organizationId: orgId,
        action: "MEMBER_PERMISSIONS_CHANGED",
        entityType: "OrganizationMember",
        entityId: member.id,
        metadata: { targetUserId: userId, changes: body.permissions, overrides: stored },
        ipAddress: ip,
      });
      if (body.role === undefined && body.isActive === undefined && body.canRefund === undefined && body.restrictedEventIds === undefined) {
        return NextResponse.json({ ok: true, permissions: stored });
      }
    }

    if (body.role === OrgRole.BAR_STAFF) await ensureBarStaffRole();
    return NextResponse.json(
      await UserAdminService.updateOrgMembership({
        actorId: session.user.id,
        organizationId: orgId,
        userId,
        role: body.role,
        isActive: body.isActive,
        canRefund: body.canRefund,
        restrictedEventIds: body.restrictedEventIds,
        ipAddress: ip,
      })
    );
  } catch (e) {
    return jsonError(e);
  }
}
