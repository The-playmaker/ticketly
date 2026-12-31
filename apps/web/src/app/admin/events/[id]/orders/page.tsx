import { notFound } from "next/navigation";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatMoney } from "@/lib/utils";
import { formatInTimeZone } from "date-fns-tz";
import { requireEventAccess } from "@/lib/admin/org-access";
import {
  PAYMENT_STATUS_LABELS,
  countOrdersByView,
  orderListStatusWhere,
  resolveOrderListView,
} from "@/lib/admin/order-list-filter";
import { OrderStatusTabs } from "@/components/admin/order-status-tabs";
import { StatusPill, statusTone } from "@/components/ui/status-pill";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string; vis?: string }>;
};

export default async function EventOrdersPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  await auth();
  let event;
  try {
    ({ event } = await requireEventAccess(id));
  } catch {
    notFound();
  }

  const q = sp.q?.trim() ?? "";
  const view = resolveOrderListView(sp.vis, q.length > 0);
  const tz = event.timezone || "Europe/Oslo";

  const baseWhere: Prisma.OrderWhereInput = {
    eventId: event.id,
    organizationId: event.organizationId,
    ...(q
      ? {
          OR: [
            { orderNumber: { contains: q, mode: "insensitive" } },
            { customerEmail: { contains: q, mode: "insensitive" } },
            { customerPhone: { contains: q, mode: "insensitive" } },
            { customerFirstName: { contains: q, mode: "insensitive" } },
            { customerLastName: { contains: q, mode: "insensitive" } },
            { tickets: { some: { publicId: { contains: q, mode: "insensitive" } } } },
          ],
        }
      : {}),
  };

  const [orders, groups] = await Promise.all([
    prisma.order.findMany({
      where: { ...baseWhere, ...orderListStatusWhere(view) },
      include: { payments: { orderBy: { createdAt: "desc" }, take: 1 } },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.order.groupBy({
      by: ["paymentStatus"],
      where: baseWhere,
      _count: { _all: true },
    }),
  ]);
  const counts = countOrdersByView(groups);
  const basePath = `/admin/events/${event.id}/orders`;
  const when = (d: Date) => formatInTimeZone(d, tz, "d.M.yyyy HH:mm");

  return (
    <div className="space-y-4">
      <form className="flex gap-2" method="get">
        {sp.vis ? <input type="hidden" name="vis" value={view} /> : null}
        <label className="sr-only" htmlFor="q">
          Søk
        </label>
        <Input
          id="q"
          name="q"
          defaultValue={q}
          placeholder="Navn, ordrenr, e-post, telefon, billett-ID"
          className="min-w-0 flex-1"
        />
        <Button type="submit">Søk</Button>
        {q ? (
          <Button asChild variant="outline">
            <Link href={basePath}>Nullstill</Link>
          </Button>
        ) : null}
      </form>

      <OrderStatusTabs basePath={basePath} view={view} q={q} counts={counts} />

      {orders.length === 0 ? (
        <div className="rounded-lg border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] px-4 py-10 text-center text-sm text-[color:var(--muted)]">
          Ingen ordrer{q ? " matchet søket" : " her ennå"}
        </div>
      ) : (
        <>
          {/* Mobil: kort */}
          <ul className="space-y-2 md:hidden">
            {orders.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/admin/orders/${o.orderNumber}`}
                  className="block rounded-lg border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-3 hover:border-[color:var(--outline)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        {o.customerFirstName} {o.customerLastName}
                      </p>
                      <p className="truncate text-xs text-[color:var(--muted)]">
                        {o.customerEmail}
                      </p>
                      <p className="mt-1 font-mono text-xs text-[color:var(--accent)]">
                        {o.orderNumber}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold tabular-nums text-foreground">
                        {formatMoney(o.total, o.currency)}
                      </p>
                      <StatusPill tone={statusTone(o.paymentStatus)} className="mt-1">
                        {PAYMENT_STATUS_LABELS[o.paymentStatus]}
                      </StatusPill>
                      <p className="mt-1 text-xs text-[color:var(--muted)]">{when(o.createdAt)}</p>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {/* Desktop: tabell */}
          <div className="tl-table-wrap hidden md:block">
            <table>
              <thead>
                <tr>
                  <th>Ordrenr</th>
                  <th>Kunde</th>
                  <th className="text-right">Beløp</th>
                  <th>Status</th>
                  <th>Metode</th>
                  <th>Opprettet</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="font-mono text-xs">
                      <Link
                        className="text-[color:var(--accent)] underline-offset-2 hover:underline"
                        href={`/admin/orders/${o.orderNumber}`}
                      >
                        {o.orderNumber}
                      </Link>
                    </td>
                    <td>
                      <span className="font-medium text-foreground">
                        {o.customerFirstName} {o.customerLastName}
                      </span>
                      <div className="text-xs text-[color:var(--muted)]">{o.customerEmail}</div>
                    </td>
                    <td className="text-right font-medium tabular-nums text-foreground">
                      {formatMoney(o.total, o.currency)}
                    </td>
                    <td>
                      <StatusPill tone={statusTone(o.paymentStatus)}>
                        {PAYMENT_STATUS_LABELS[o.paymentStatus]}
                      </StatusPill>
                    </td>
                    <td className="text-xs text-[color:var(--muted)]">
                      {o.payments[0]?.paymentMethod === "CARD"
                        ? "Kort"
                        : (o.payments[0]?.paymentMethod ?? "—")}
                    </td>
                    <td className="whitespace-nowrap text-xs text-[color:var(--muted)]">
                      {when(o.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
