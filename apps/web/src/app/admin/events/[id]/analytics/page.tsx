import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { requireEventAccess } from "@/lib/admin/org-access";
import { formatMoney } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getEventFinancialTotals,
  GROSS_SALES_PAYMENT_STATUSES,
} from "@/lib/admin/event-financials";

type Props = { params: Promise<{ id: string }> };

export default async function EventAnalyticsPage({ params }: Props) {
  const { id } = await params;
  await auth();
  let event;
  try {
    ({ event } = await requireEventAccess(id));
  } catch {
    notFound();
  }

  const [pageViews, checkoutStarts, paymentInitiated, financials, utmRows] =
    await Promise.all([
      prisma.analyticsEvent.count({ where: { eventId: id, type: "PAGE_VIEW" } }),
      prisma.analyticsEvent.count({ where: { eventId: id, type: "CHECKOUT_STARTED" } }),
      prisma.analyticsEvent.count({ where: { eventId: id, type: "PAYMENT_INITIATED" } }),
      getEventFinancialTotals(prisma, id),
      prisma.order.groupBy({
        by: ["utmSource"],
        where: {
          eventId: id,
          organizationId: event.organizationId,
          OR: [
            { paidAt: { not: null } },
            { paymentStatus: { in: [...GROSS_SALES_PAYMENT_STATUSES] } },
          ],
          utmSource: { not: null },
        },
        _count: true,
        _sum: { total: true },
      }),
    ]);

  const conversion =
    pageViews > 0 ? Math.round((financials.paidOrderCount / pageViews) * 1000) / 10 : null;

  const cards = [
    { label: "Sidevisninger", value: String(pageViews) },
    { label: "Checkout startet", value: String(checkoutStarts) },
    { label: "Betaling startet", value: String(paymentInitiated) },
    { label: "Betalte ordrer", value: String(financials.paidOrderCount) },
    {
      label: "Konvertering",
      value: conversion == null ? "Ikke tilgjengelig" : `${conversion}%`,
    },
    { label: "Brutto salg", value: formatMoney(financials.grossSales) },
    { label: "Refundert beløp", value: formatMoney(financials.successfulRefundAmount) },
    { label: "Netto omsetning", value: formatMoney(financials.netRevenue) },
    { label: "Solgt / aktive billetter", value: String(financials.activeSoldTicketCount) },
    { label: "Refunderte billetter", value: String(financials.refundedTicketCount) },
  ];

  return (
    <div className="space-y-6">
      <p className="text-sm text-[color:var(--muted)]">
        Kun ekte data. Tomme tall betyr ingen tracking ennå — ikke mock-verdier.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <Card key={c.label} className="border-[color:var(--outline)]/35 bg-[color:var(--surface-container)]">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-[color:var(--muted)]">{c.label}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{c.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <section className="rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-5">
        <h2 className="text-sm font-medium text-[color:var(--muted)]">Trafikk / UTM (betalte ordrer)</h2>
        {utmRows.length === 0 ? (
          <p className="mt-3 text-sm text-[color:var(--muted)]">NOT YET AVAILABLE — ingen UTM på betalte ordrer</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead className="text-[color:var(--muted)]">
              <tr>
                <th className="py-2">utm_source</th>
                <th className="py-2">Ordrer</th>
                <th className="py-2">Omsetning</th>
              </tr>
            </thead>
            <tbody>
              {utmRows.map((r) => (
                <tr key={r.utmSource ?? "null"} className="border-t border-[color:var(--outline)]/20">
                  <td className="py-2">{r.utmSource ?? "—"}</td>
                  <td className="py-2">{r._count}</td>
                  <td className="py-2">{formatMoney(r._sum.total ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </section>
    </div>
  );
}
