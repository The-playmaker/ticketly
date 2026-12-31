import { notFound, redirect } from "next/navigation";
import { EventStatus, OrgRole } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isSuperAdmin } from "@/lib/auth/rbac";
import { filterEventsByAssignment } from "@/lib/auth/event-access";
import { effectivePermissions, loadUserOverrides, type EffectivePermissions } from "@/lib/auth/member-permissions";

/**
 * Bar / runner view (/staff). Read-only attendees + tables.
 * Who may open it is decided per person: role default (admin, event manager,
 * bar / runner) unless changed in Team («Bordvisning»). Super admins always.
 */

const VISIBLE_STATUSES: EventStatus[] = [
  EventStatus.SCHEDULED,
  EventStatus.PUBLISHED,
  EventStatus.PAUSED,
  EventStatus.SOLD_OUT,
  EventStatus.COMPLETED,
];

export async function requireStaffUser(callbackUrl = "/staff") {
  const session = await auth();
  if (!session?.user?.id) redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  // Fresh from DB — never trust a possibly stale JWT for access decisions
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    include: {
      memberships: { where: { isActive: true } },
      eventAssignments: { select: { eventId: true } },
    },
  });
  if (!user?.isActive) redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  return withPermissions(user);
}

/** Attach effective per-organization permissions (role default + Team overrides). */
export async function withPermissions<
  U extends { id: string; memberships: { organizationId: string; role: OrgRole }[] },
>(user: U) {
  const overrides = await loadUserOverrides(user.id);
  const permissions = new Map<string, EffectivePermissions>(
    user.memberships.map((m) => [m.organizationId, effectivePermissions(m.role, overrides.get(m.organizationId))])
  );
  return Object.assign(user, { permissions });
}

/** Can this user use the staff view (or mark arrivals) in this organization? */
export function hasStaffPermission(
  user: { globalRole: string; isActive: boolean; permissions: Map<string, EffectivePermissions> },
  organizationId: string,
  key: keyof EffectivePermissions
) {
  if (user.globalRole === "SUPER_ADMIN" && user.isActive) return true;
  return user.permissions.get(organizationId)?.[key] ?? false;
}

type StaffUser = Awaited<ReturnType<typeof requireStaffUser>>;

/** Events this user may see in the staff view, current/upcoming first. */
export async function listStaffEvents(user: StaffUser) {
  const platform = isSuperAdmin(user);
  const orgIds = user.memberships
    .filter((m) => user.permissions.get(m.organizationId)?.staffView)
    .map((m) => m.organizationId);
  if (!platform && orgIds.length === 0) return [];

  const since = new Date(Date.now() - 36 * 3600_000); // tonight's event stays visible after midnight
  const recentlyStarted = new Date(Date.now() - 7 * 24 * 3600_000);
  // Events explicitly assigned to this person always show (even if the end
  // time was entered wrong), as long as they are not older than a week.
  const assignedIds = platform ? [] : user.eventAssignments.map((a) => a.eventId);
  const events = await prisma.event.findMany({
    where: {
      ...(platform ? {} : { organizationId: { in: orgIds } }),
      status: { in: VISIBLE_STATUSES },
      OR: [
        { endsAt: { gte: since } },
        ...(assignedIds.length ? [{ id: { in: assignedIds }, startsAt: { gte: recentlyStarted } }] : []),
      ],
    },
    select: { id: true, name: true, startsAt: true, timezone: true, organizationId: true },
    orderBy: { startsAt: "asc" },
    take: 50,
  });
  if (platform) return events;
  // Same assignment rules as everywhere else; only for staff-view roles
  const allowedUser = {
    ...user,
    memberships: user.memberships.filter((m) => user.permissions.get(m.organizationId)?.staffView),
  };
  return filterEventsByAssignment(allowedUser, events);
}

/**
 * One event for the staff view. Admins / event managers (and super admins)
 * may open any event of their organization they can access in admin — no
 * date or status window. Bar / runner: assigned (or all, if none assigned)
 * events that are not draft/cancelled.
 */
export async function findStaffEvent(user: StaffUser, eventId: string) {
  const listed = (await listStaffEvents(user)).find((e) => e.id === eventId);
  if (listed) return listed;

  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { id: true, name: true, startsAt: true, timezone: true, organizationId: true, status: true },
  });
  if (!event) return null;
  if (isSuperAdmin(user)) return event;

  const membership = user.memberships.find((m) => m.organizationId === event.organizationId);
  if (!membership || !user.permissions.get(membership.organizationId)?.staffView) return null;
  if (filterEventsByAssignment(user, [event]).length !== 1) return null;
  if (membership.role === OrgRole.BAR_STAFF && !VISIBLE_STATUSES.includes(event.status)) return null;
  return event;
}

export async function requireStaffEvent(user: StaffUser, eventId: string) {
  const event = await findStaffEvent(user, eventId);
  if (!event) notFound();
  return event;
}
