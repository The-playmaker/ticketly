import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { formatInTimeZone } from "date-fns-tz";
import { auth } from "@/lib/auth";
import { requireEventAccess } from "@/lib/admin/org-access";
import {
  groupByTable,
  loadTableBookings,
  type TableBookingRow,
} from "@/lib/tables/table-bookings";
import { PrintButton } from "@/components/admin/print-button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Bordliste", robots: { index: false } };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sort?: string; vis?: string; print?: string }>;
};

const PRINT_CSS = `
  html, body { background: #fff !important; color: #000 !important; }
  .bl { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
  .bl table { width: 100%; border-collapse: collapse; font-size: 12px; }
  .bl th, .bl td { border: 1px solid #999; padding: 5px 6px; text-align: left; vertical-align: top; }
  .bl th { background: #eee; font-size: 11px; text-transform: uppercase; letter-spacing: .02em; }
  .bl { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .bl .grp td { background: #dcdcdc; color: #000; font-weight: 700; font-size: 14px; border-top: 2px solid #000; }
  .bl .num { text-align: right; white-space: nowrap; }
  .bl .box { width: 46px; text-align: center; font-size: 16px; }
  .bl .tbl { font-weight: 700; font-size: 14px; white-space: nowrap; }
  @page { size: A4; margin: 12mm; }
  @media print {
    .no-print { display: none !important; }
    .bl tr { break-inside: avoid; }
    .bl thead { display: table-header-group; }
  }
`;

function Rows({ rows, showTable }: { rows: TableBookingRow[]; showTable: boolean }) {
  return (
    <>
      {rows.map((r) => (
        <tr key={`${r.kind}:${r.id}`}>
          {showTable ? <td className="tbl">{r.tableLabel ?? "—"}</td> : null}
          <td>
            <strong>{r.name}</strong>
            <div style={{ fontSize: 10, color: "#555" }}>{r.reference}</div>
          </td>
          <td style={{ whiteSpace: "nowrap" }}>{r.phone ?? ""}</td>
          <td className="num">
            <strong>{r.pax}</strong>
          </td>
          <td>{r.products}</td>
          <td>{r.note ?? ""}</td>
          <td className="box">{r.checkedIn >= r.pax && r.pax > 0 ? "✓" : "☐"}</td>
        </tr>
      ))}
    </>
  );
}

export default async function PrintTablesPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  await auth();
  let event;
  try {
    ({ event } = await requireEventAccess(id));
  } catch {
    notFound();
  }
  const alphabetical = sp.sort === "navn";
  const all = sp.vis === "alle";
  const rows = await loadTableBookings(event.id, { all });
  const tz = event.timezone || "Europe/Oslo";
  const pax = rows.reduce((s, r) => s + r.pax, 0);
  const groups = groupByTable(rows);
  const base = `/print/events/${event.id}/tables`;
  const link = (q: Record<string, string>) => {
    const p = new URLSearchParams({ ...(all ? { vis: "alle" } : {}), ...(alphabetical ? { sort: "navn" } : {}), ...q });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <div className="bl" style={{ minHeight: "100vh", padding: 16 }}>
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />

      <div className="no-print" style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
        <PrintButton auto={sp.print === "1"} />
        <Link href={link({ sort: "" })} style={{ textDecoration: alphabetical ? "underline" : "none", fontWeight: alphabetical ? 400 : 700 }}>
          Sortert på bord
        </Link>
        <Link href={link({ sort: "navn" })} style={{ textDecoration: alphabetical ? "none" : "underline", fontWeight: alphabetical ? 700 : 400 }}>
          Alfabetisk (for døra)
        </Link>
        <Link href={link({ vis: all ? "" : "alle" })} style={{ textDecoration: "underline" }}>
          {all ? "Bare bordbestillinger" : "Ta med alle betalte + gjesteliste"}
        </Link>
        <Link href={`/admin/events/${event.id}/tables`} style={{ marginLeft: "auto", textDecoration: "underline" }}>
          Tilbake til admin
        </Link>
      </div>

      <header style={{ marginBottom: 10 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Bordliste – {event.name}</h1>
        <div style={{ fontSize: 12, marginTop: 2 }}>
          {formatInTimeZone(event.startsAt, tz, "d.M.yyyy HH:mm")} · {rows.length} bestillinger · {pax} personer ·{" "}
          {groups.filter((g) => g.label).length} bord · skrevet ut{" "}
          {formatInTimeZone(new Date(), tz, "d.M. HH:mm")}
        </div>
      </header>

      {rows.length === 0 ? (
        <p>Ingen bordbestillinger.</p>
      ) : alphabetical ? (
        <table>
          <thead>
            <tr>
              <th>Bord</th>
              <th>Navn</th>
              <th>Telefon</th>
              <th className="num">Pers.</th>
              <th>Bestilt</th>
              <th>Notat</th>
              <th className="box">Inne</th>
            </tr>
          </thead>
          <tbody>
            <Rows
              showTable
              rows={[...rows].sort((a, b) => a.name.localeCompare(b.name, "nb"))}
            />
          </tbody>
        </table>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Navn</th>
              <th>Telefon</th>
              <th className="num">Pers.</th>
              <th>Bestilt</th>
              <th>Notat</th>
              <th className="box">Inne</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <FragmentGroup key={g.label ?? "__none"} label={g.label} pax={g.pax} rows={g.items} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function FragmentGroup({
  label,
  pax,
  rows,
}: {
  label: string | null;
  pax: number;
  rows: TableBookingRow[];
}) {
  return (
    <>
      <tr className="grp">
        <td colSpan={6}>
          {label ? (/^\d+$/.test(label) ? `Bord ${label}` : label) : "Uten bord"} · {pax} pers.
        </td>
      </tr>
      <Rows rows={rows} showTable={false} />
    </>
  );
}
