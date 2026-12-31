import { describe, expect, it } from "vitest";
import { orderListStatusWhere, resolveOrderListView } from "@/lib/admin/order-list-filter";

describe("admin order list filter", () => {
  it("splits orders into paid, failed/cancelled and pending views", () => {
    expect(orderListStatusWhere("betalt")).toEqual({
      paymentStatus: { notIn: ["FAILED", "CANCELLED", "PENDING"] },
    });
    expect(orderListStatusWhere("feilet")).toEqual({
      paymentStatus: { in: ["FAILED", "CANCELLED"] },
    });
    expect(orderListStatusWhere("ikke-fullfort")).toEqual({
      paymentStatus: { in: ["PENDING"] },
    });
    expect(orderListStatusWhere("alle")).toEqual({});
  });

  it("defaults to paid, but search covers all statuses", () => {
    expect(resolveOrderListView(undefined, false)).toBe("betalt");
    expect(resolveOrderListView(undefined, true)).toBe("alle");
    expect(resolveOrderListView("feilet", true)).toBe("feilet");
    expect(resolveOrderListView("tull", false)).toBe("betalt");
  });
});

import { countOrdersByView } from "@/lib/admin/order-list-filter";

describe("countOrdersByView", () => {
  it("sums statuses into tab counts", () => {
    const counts = countOrdersByView([
      { paymentStatus: "PAID", _count: { _all: 5 } },
      { paymentStatus: "REFUNDED", _count: { _all: 1 } },
      { paymentStatus: "FAILED", _count: { _all: 2 } },
      { paymentStatus: "CANCELLED", _count: { _all: 1 } },
      { paymentStatus: "PENDING", _count: { _all: 7 } },
    ]);
    expect(counts).toEqual({ betalt: 6, feilet: 3, "ikke-fullfort": 7, alle: 16 });
  });
});
