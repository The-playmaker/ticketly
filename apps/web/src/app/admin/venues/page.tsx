import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdminPageSession } from "@/lib/auth/session";
import { resolveOrgScopeForUser } from "@/lib/admin/org-access";
import { isDoorStaffOnly } from "@/lib/auth/event-access";
import { canManageEvents, isSuperAdmin } from "@/lib/auth/rbac";
import { listVenueRows } from "@/lib/tables/venue-list";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { NewVenueForm } from "@/components/admin/new-venue-form";

export const dynamic = "force-dynamic";

export default async function AdminVenuesPage() {
  const user = await requireAdminPageSession("/admin/venues");
  if (isDoorStaffOnly(user)) redirect("/admin");
  const scope = await resolveOrgScopeForUser(user.id, user.globalRole);
  if (scope.mode === "none") {
    return <EmptyState title="Ingen organisasjon" description="Velg eller opprett en organisasjon først." />;
  }

  const orgIds =
    scope.mode === "global"
      ? null
      : scope.organizationId
        ? [scope.organizationId]
        : [];
  const editableOrgs = scope.organizations.filter(
    (o) => (!orgIds || orgIds.includes(o.id)) && (isSuperAdmin(user) || canManageEvents(user, o.id))
  );
  const rows = await listVenueRows(orgIds);
  const showOrg = scope.mode === "global";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lokaler & bordkart"
        description="Ett bordkart per lokale. Alle arrangementer på samme lokale – også eksisterende – bruker kartet automatisk."
      />

      {editableOrgs.length ? (
        <NewVenueForm organizations={editableOrgs.map((o) => ({ id: o.id, name: o.name }))} />
      ) : null}

      {rows.length === 0 ? (
        <EmptyState title="Ingen lokaler ennå" description="Lokaler dukker opp her når et arrangement har et sted, eller når du lager et nytt over." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => {
            const href = `/admin/venues/edit?org=${encodeURIComponent(r.organizationId)}&name=${encodeURIComponent(r.venueName)}`;
            const canEdit = isSuperAdmin(user) || canManageEvents(user, r.organizationId);
            return (
              <li key={`${r.organizationId}-${r.venueKey}`} className="flex flex-col justify-between gap-3 rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-4">
                <div className="min-w-0">
                  <p className="truncate font-display text-lg font-semibold">{r.venueName}</p>
                  {showOrg ? <p className="text-xs text-[color:var(--muted)]">{r.organizationName}</p> : null}
                  <p className="mt-1 text-sm text-[color:var(--muted)]">
                    {r.saved
                      ? `${r.tables} bord · ${r.seats} plasser · ${r.floors} ${r.floors === 1 ? "etasje" : "etasjer"}`
                      : "Ingen bordkart ennå"}
                  </p>
                  <p className="text-xs text-[color:var(--muted)]">
                    {r.events} arrangement{r.events === 1 ? "" : "er"}
                    {r.upcoming ? ` · ${r.upcoming} kommende` : ""}
                  </p>
                </div>
                {canEdit ? (
                  <Link
                    href={href}
                    className="inline-flex min-h-10 items-center justify-center rounded-md bg-[image:var(--accent-gradient)] px-4 text-sm font-semibold text-white"
                  >
                    {r.saved ? "Åpne editor" : "Lag bordkart"}
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
