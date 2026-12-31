import Link from "next/link";
import { cn } from "@/lib/utils";
import {
  ORDER_LIST_VIEWS,
  ORDER_LIST_VIEW_LABELS,
  type OrderListView,
} from "@/lib/admin/order-list-filter";

export function OrderStatusTabs({
  basePath,
  view,
  q,
  counts,
}: {
  basePath: string;
  view: OrderListView;
  q?: string;
  counts?: Record<OrderListView, number>;
}) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Filtrer ordrer">
      {ORDER_LIST_VIEWS.map((v) => {
        const params = new URLSearchParams();
        if (q) params.set("q", q);
        params.set("vis", v);
        const active = v === view;
        return (
          <Link
            key={v}
            href={`${basePath}?${params.toString()}`}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 text-sm transition-colors",
              active
                ? "border-[color:var(--accent)] bg-[color:var(--accent)]/15 font-medium text-foreground"
                : "border-[color:var(--outline)]/40 text-[color:var(--muted)] hover:border-[color:var(--outline)] hover:text-foreground"
            )}
          >
            {ORDER_LIST_VIEW_LABELS[v]}
            {counts ? (
              <span
                className={cn(
                  "rounded-full px-1.5 text-xs tabular-nums",
                  active
                    ? "bg-[color:var(--accent)]/25 text-foreground"
                    : "bg-[color:var(--surface-high)] text-[color:var(--muted)]"
                )}
              >
                {counts[v]}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
