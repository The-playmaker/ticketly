import { PaymentStatus, type Prisma } from "@prisma/client";

/**
 * Admin order list views.
 * - "betalt" (default): reached payment — PAID, refunded, authorized, needs review
 * - "feilet": FAILED (card declined) and CANCELLED
 * - "ikke-fullfort": PENDING (checkout started, never paid)
 * - "alle": everything
 *
 * Unfinished orders are never deleted: Stripe/Nexi can still confirm a payment
 * late, and they are needed for support ("I paid but got no ticket") and audit.
 */
export const ORDER_LIST_VIEWS = ["betalt", "feilet", "ikke-fullfort", "alle"] as const;
export type OrderListView = (typeof ORDER_LIST_VIEWS)[number];

export const FAILED_PAYMENT_STATUSES: PaymentStatus[] = [
  PaymentStatus.FAILED,
  PaymentStatus.CANCELLED,
];
export const PENDING_PAYMENT_STATUSES: PaymentStatus[] = [PaymentStatus.PENDING];

export const ORDER_LIST_VIEW_LABELS: Record<OrderListView, string> = {
  betalt: "Betalt",
  feilet: "Feilet / kansellert",
  "ikke-fullfort": "Ikke fullført",
  alle: "Alle",
};

/**
 * Searching always covers all statuses (support case: a customer who says they
 * paid may only have a PENDING order), unless a view was explicitly chosen.
 */
export function resolveOrderListView(
  raw: string | undefined,
  hasSearch: boolean
): OrderListView {
  if (raw && (ORDER_LIST_VIEWS as readonly string[]).includes(raw)) {
    return raw as OrderListView;
  }
  return hasSearch ? "alle" : "betalt";
}

export function orderListStatusWhere(view: OrderListView): Prisma.OrderWhereInput {
  switch (view) {
    case "betalt":
      return {
        paymentStatus: { notIn: [...FAILED_PAYMENT_STATUSES, ...PENDING_PAYMENT_STATUSES] },
      };
    case "feilet":
      return { paymentStatus: { in: FAILED_PAYMENT_STATUSES } };
    case "ikke-fullfort":
      return { paymentStatus: { in: PENDING_PAYMENT_STATUSES } };
    default:
      return {};
  }
}

/** Norwegian labels for payment status pills in admin tables. */
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: "Ikke fullført",
  AUTHORIZED: "Autorisert",
  PAID: "Betalt",
  FAILED: "Feilet",
  CANCELLED: "Kansellert",
  REFUNDED: "Refundert",
  PARTIALLY_REFUNDED: "Delvis refundert",
  REVIEW_REQUIRED: "Må sjekkes",
};

/** Count orders per tab from a paymentStatus groupBy result. */
export function countOrdersByView(
  groups: { paymentStatus: PaymentStatus; _count: { _all: number } }[]
): Record<OrderListView, number> {
  const counts: Record<OrderListView, number> = {
    betalt: 0,
    feilet: 0,
    "ikke-fullfort": 0,
    alle: 0,
  };
  for (const g of groups) {
    const n = g._count._all;
    counts.alle += n;
    if (FAILED_PAYMENT_STATUSES.includes(g.paymentStatus)) counts.feilet += n;
    else if (PENDING_PAYMENT_STATUSES.includes(g.paymentStatus)) counts["ikke-fullfort"] += n;
    else counts.betalt += n;
  }
  return counts;
}
