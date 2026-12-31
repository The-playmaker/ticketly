import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
vi.mock("@/lib/db", () => ({ prisma: {} }));
import { OrgRole } from "@prisma/client";
import {
  filterEventsByAssignment,
  isBarStaffOnly,
  isDoorStaffOnly,
} from "@/lib/auth/event-access";
import { resolvePostLoginPath } from "@/lib/auth/post-login";
import { canManageEvents, canScanTickets, canViewFinancials, canRefund } from "@/lib/auth/rbac";
import { assertOrgConsoleAccess } from "@/lib/admin/org-access";

const bar = {
  id: "u1",
  email: "bar@example.com",
  globalRole: "CUSTOMER" as const,
  isActive: true,
  memberships: [{ organizationId: "org1", role: OrgRole.BAR_STAFF, isActive: true, canRefund: false }],
};

describe("BAR_STAFF (bar / runner)", () => {
  it("is treated as restricted staff by every admin gate", () => {
    expect(isDoorStaffOnly(bar)).toBe(true);
    expect(isBarStaffOnly(bar)).toBe(true);
    expect(() => assertOrgConsoleAccess(bar, "org1")).toThrow(/admin-konsoll/);
  });

  it("has no admin, scanner, finance or refund permissions", () => {
    expect(canManageEvents(bar, "org1")).toBe(false);
    expect(canScanTickets(bar, "org1")).toBe(false);
    expect(canViewFinancials(bar, "org1")).toBe(false);
    expect(canRefund(bar, "org1")).toBe(false);
  });

  it("lands on /staff after login; door staff still on /scan", () => {
    expect(resolvePostLoginPath(bar)).toBe("/staff");
    expect(
      resolvePostLoginPath({ globalRole: "CUSTOMER", memberships: [{ role: OrgRole.DOOR_STAFF, isActive: true }] })
    ).toBe("/scan");
    expect(
      resolvePostLoginPath({ globalRole: "CUSTOMER", memberships: [{ role: OrgRole.ORGANIZER_ADMIN, isActive: true }] })
    ).toBe("/admin");
  });

  it("an admin who is also bar staff elsewhere keeps the admin console", () => {
    const mixed = {
      ...bar,
      memberships: [...bar.memberships, { organizationId: "org2", role: OrgRole.ORGANIZER_ADMIN, isActive: true, canRefund: true }],
    };
    expect(isDoorStaffOnly(mixed)).toBe(false);
    expect(isBarStaffOnly(mixed)).toBe(false);
  });

  it("sees all org events, or only assigned ones when assigned", () => {
    const events = [
      { id: "e1", organizationId: "org1" },
      { id: "e2", organizationId: "org1" },
      { id: "e3", organizationId: "other" },
    ];
    expect(filterEventsByAssignment(bar, events).map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(
      filterEventsByAssignment({ ...bar, eventAssignments: [{ eventId: "e2" }] }, events).map((e) => e.id)
    ).toEqual(["e2"]);
  });
});
