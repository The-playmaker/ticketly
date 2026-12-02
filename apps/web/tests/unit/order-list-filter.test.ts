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
