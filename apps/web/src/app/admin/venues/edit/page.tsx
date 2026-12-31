import { notFound, redirect } from "next/navigation";
import { requireAdminPageSession } from "@/lib/auth/session";
import { isDoorStaffOnly } from "@/lib/auth/event-access";
import { canManageEvents, isSuperAdmin } from "@/lib/auth/rbac";
import { prisma } from "@/lib/db";
import { loadVenueLayout } from "@/lib/tables/floor-plan";
import { VenueLayoutEditor } from "@/components/admin/venue-layout-editor";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ org?: string; name?: string; back?: string }> };

export default async function VenueEditPage({ searchParams }: Props) {
  const { org, name = "", back } = await searchParams;
  const user = await requireAdminPageSession("/admin/venues");
  if (isDoorStaffOnly(user)) redirect("/admin");
  if (!org) notFound();
  if (!isSuperAdmin(user) && !canManageEvents(user, org)) notFound();

  const organization = await prisma.organization.findUnique({ where: { id: org }, select: { id: true, name: true } });
  if (!organization) notFound();

  const layout = await loadVenueLayout(organization.id, name, organization.name);
  // Only allow internal back links (from an event's Bord tab)
  const backHref = back && back.startsWith("/admin/") && !back.startsWith("//") ? back : "/admin/venues";

  return (
    <VenueLayoutEditor
      organizationId={organization.id}
      organizationName={organization.name}
      venueName={layout.venueName || name.trim()}
      initialPlan={layout.plan}
      saved={layout.saved}
      backHref={backHref}
    />
  );
}
