import { redirect } from "next/navigation";
import { requireAdminPageSession } from "@/lib/auth/session";
import { resolveOrgScopeForUser } from "@/lib/admin/org-access";
import { canManageTeam, isSuperAdmin } from "@/lib/auth/rbac";
import { UserAdminService } from "@/services/user-admin-service";
import { prisma } from "@/lib/db";
import { TeamAdminClient } from "@/components/admin/team-admin-client";
import { loadOrgOverrides } from "@/lib/auth/member-permissions";
import { NoOrganizationPanel } from "@/components/admin/no-organization-panel";
import { SelectOrganizationPrompt } from "@/components/admin/select-organization-prompt";

export const dynamic = "force-dynamic";

export default async function TeamSettingsPage() {
  const user = await requireAdminPageSession();

  const scope = await resolveOrgScopeForUser(user.id, user.globalRole);

  if (scope.mode === "none") {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Team</h1>
        <NoOrganizationPanel showCreateCta={isSuperAdmin(user)} />
      </div>
    );
  }

  if (scope.mode === "global" || !scope.organizationId) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Team</h1>
        <SelectOrganizationPrompt
          organizations={scope.organizations}
          title="Velg organisasjon for team"
          description="Invitasjoner og roller gjelder én organisasjon. Velg kontekst i sidepanelet eller her."
        />
      </div>
    );
  }

  const orgId = scope.organizationId;
  if (!canManageTeam(user, orgId) && !isSuperAdmin(user)) {
    redirect("/admin");
  }

  const [org, team, events, overrides] = await Promise.all([
    prisma.organization.findUnique({ where: { id: orgId } }),
    UserAdminService.listOrgTeam(orgId),
    prisma.event.findMany({
      where: { organizationId: orgId },
      select: { id: true, name: true },
      orderBy: { startsAt: "desc" },
      take: 100,
    }),
    loadOrgOverrides(orgId),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Team</h1>
        <p className="text-sm text-[color:var(--muted)]">
          {org?.name ?? "Organisasjon"} – inviter folk, velg rolle og hvilke arrangementer de har tilgang til.
        </p>
      </div>
      <TeamAdminClient
        organizationId={orgId}
        members={team.members.map((m) => ({ ...m, permissionOverrides: overrides.get(m.userId) ?? {} }))}
        invitations={team.invitations}
        events={events}
        currentUserId={user.id}
      />
    </div>
  );
}
