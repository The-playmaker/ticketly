import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { formatInTimeZone } from "date-fns-tz";
import { auth } from "@/lib/auth";
import { requireEventAccess } from "@/lib/admin/org-access";
import { loadTableBookings } from "@/lib/tables/table-bookings";
import { loadFloorPlanForEvent } from "@/lib/tables/floor-plan";
import { FloorPlanPrint } from "@/components/admin/floor-plan-client";
import { PrintButton } from "@/components/admin/print-button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Bordkart", robots: { index: false } };

type Props = { params: Promise<{ id: string }> };

const CSS = `
  html, body { background: #fff !important; color: #000 !important; }
  .fp { font-family: Arial, Helvetica, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .fp-floors { display: grid; gap: 16px; grid-template-columns: 1fr; }
  @media (min-width: 900px) { .fp-floors { grid-template-columns: repeat(var(--fp-cols, 2), 1fr); align-items: start; } }
  @page { size: A4 landscape; margin: 8mm; }
  @media print {
    .no-print { display: none !important; }
    .fp-floors { grid-template-columns: repeat(var(--fp-cols, 2), 1fr); }
    .fp-floor svg { width: 100% !important; height: 150mm !important; max-height: none !important; }
  }
`;

export default async function PrintFloorPlanPage({ params }: Props) {
  const { id } = await params;
  await auth();
  let event;
  try {
    ({ event } = await requireEventAccess(id));
  } catch {
    notFound();
  }
  const [rows, { plan }] = await Promise.all([
    loadTableBookings(event.id),
    loadFloorPlanForEvent(event.id),
  ]);
  const tz = event.timezone || "Europe/Oslo";

  return (
    <div
      className="fp"
      style={{ minHeight: "100vh", padding: 12, background: "#fff", color: "#000", ["--fp-cols" as string]: String(Math.min(3, plan.floors.length)) }}
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div className="no-print" style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12 }}>
        <PrintButton />
        <Link href={`/print/events/${event.id}/tables`} style={{ textDecoration: "underline" }}>
          Bordliste
        </Link>
        <Link href={`/admin/events/${event.id}/tables?visning=kart`} style={{ marginLeft: "auto", textDecoration: "underline" }}>
          Tilbake til admin
        </Link>
      </div>
      <header style={{ marginBottom: 8 }}>
        <h1 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>Bordkart – {event.name}</h1>
        <div style={{ fontSize: 11 }}>
          {formatInTimeZone(event.startsAt, tz, "d.M.yyyy HH:mm")} · skrevet ut {formatInTimeZone(new Date(), tz, "d.M. HH:mm")}
        </div>
      </header>
      <FloorPlanPrint plan={plan} rows={rows} />
    </div>
  );
}
