import { describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  $queryRaw: vi.fn(async (): Promise<unknown[]> => [{ n: 1 }]),
}));
const loadForEvent = vi.hoisted(() => vi.fn(async () => ({ venueName: "XO Drammen" })));
const choose = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/db", () => ({ prisma: db }));
const access = vi.hoisted(() => vi.fn());
const consoleSession = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/admin/org-access", () => ({
  requireEventManageAccess: access,
  requireOrgConsoleSession: consoleSession,
  assertOrgConsoleAccess: (user: { memberships: { organizationId: string }[] }, orgId: string) => {
    if (!user.memberships.some((m) => m.organizationId === orgId)) {
      throw Object.assign(new Error("Ingen tilgang"), { status: 403 });
    }
  },
}));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn(async () => undefined) }));
vi.mock("@/lib/tables/floor-plan", async (orig) => ({
  ...(await orig<typeof import("@/lib/tables/floor-plan")>()),
  saveVenueLayout: save,
  loadFloorPlanForEvent: loadForEvent,
  setEventFloorPlanChoice: choose,
  ensureFloorPlanTable: vi.fn(async () => undefined),
}));

import {
  DEFAULT_FLOOR_PLAN,
  EMPTY_FLOOR_PLAN,
  floorPlanSchema,
  normalizeLabel,
  planProblem,
  planStats,
  tableStatus,
  venueKeyFor,
} from "@/lib/tables/floor-plan";
import { PUT } from "@/app/api/admin/events/[id]/floor-plan/route";
import { PUT as PUT_VENUE } from "@/app/api/admin/venues/layout/route";
import { PUT as PUT_CHOICE } from "@/app/api/admin/events/[id]/floor-plan/choice/route";

const put = (body: unknown) =>
  PUT(new Request("http://x", { method: "PUT", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "e1" }),
  });
const putVenue = (body: unknown) =>
  PUT_VENUE(new Request("http://x", { method: "PUT", body: JSON.stringify(body) }));

const member = (role: string) => ({
  user: {
    id: "u1",
    globalRole: "USER",
    isActive: true,
    memberships: [{ organizationId: "org1", role, isActive: true }],
  },
});

describe("floor plan", () => {
  it("default layout is valid with unique table labels (Lounge 1–3 on 3. etg)", () => {
    expect(floorPlanSchema.safeParse(DEFAULT_FLOOR_PLAN).success).toBe(true);
    expect(floorPlanSchema.safeParse(EMPTY_FLOOR_PLAN).success).toBe(true);
    expect(planProblem(DEFAULT_FLOOR_PLAN)).toBeNull();
    const lounge = DEFAULT_FLOOR_PLAN.floors[0]!;
    expect(lounge.items.filter((i) => i.type === "table").map((i) => i.label)).toEqual([
      "Lounge 1",
      "Lounge 2",
      "Lounge 3",
    ]);
    expect(planStats(DEFAULT_FLOOR_PLAN).floors).toBe(3);
  });

  it("venue key ignores case and spacing so all events at a venue share one layout", () => {
    expect(venueKeyFor("  XO   Drammen ")).toBe(venueKeyFor("xo drammen"));
    expect(venueKeyFor(null)).toBe("");
  });

  it("matches labels case/space-insensitively", () => {
    expect(normalizeLabel("  VIP   1 ")).toBe(normalizeLabel("vip 1"));
  });

  it("table status from pax and check-ins", () => {
    expect(tableStatus(0, 0, 0)).toBe("free");
    expect(tableStatus(6, 0, 1)).toBe("booked");
    expect(tableStatus(6, 2, 1)).toBe("partial");
    expect(tableStatus(6, 6, 1)).toBe("arrived");
  });

  it("event API saves the plan for the event's venue", async () => {
    access.mockResolvedValue({ user: { id: "u1" }, event: { id: "e1", organizationId: "org1" } });
    const res = await put(DEFAULT_FLOOR_PLAN);
    expect(res.status).toBe(200);
    expect(save).toHaveBeenCalledWith("org1", "XO Drammen", expect.objectContaining({ version: 1 }), "u1");
  });

  it("API rejects duplicate or empty table names", async () => {
    access.mockResolvedValue({ user: { id: "u1" }, event: { id: "e1", organizationId: "org1" } });
    const dupe = structuredClone(DEFAULT_FLOOR_PLAN);
    dupe.floors[1]!.items.find((i) => i.label === "2")!.label = "1";
    expect((await put(dupe)).status).toBe(400);
    const empty = structuredClone(DEFAULT_FLOOR_PLAN);
    empty.floors[0]!.items[0]!.label = " ";
    expect((await put(empty)).status).toBe(400);
    expect((await put({ version: 1, floors: [] })).status).toBe(400);
  });

  it("venue API: event managers save, other roles and orgs are refused", async () => {
    save.mockClear();
    consoleSession.mockResolvedValue(member("EVENT_MANAGER"));
    const ok = await putVenue({ organizationId: "org1", venueName: "XO Drammen", plan: DEFAULT_FLOOR_PLAN });
    expect(ok.status).toBe(200);
    expect(save).toHaveBeenCalledWith("org1", "XO Drammen", expect.anything(), "u1");

    consoleSession.mockResolvedValue(member("DOOR_STAFF"));
    expect((await putVenue({ organizationId: "org1", venueName: "XO", plan: DEFAULT_FLOOR_PLAN })).status).toBe(403);

    consoleSession.mockResolvedValue(member("ORGANIZER_ADMIN"));
    const other = await putVenue({ organizationId: "org2", venueName: "XO", plan: DEFAULT_FLOOR_PLAN });
    expect(other.status).not.toBe(200);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("event can pick a saved map or go back to automatic", async () => {
    access.mockResolvedValue({ user: { id: "u1" }, event: { id: "e1", organizationId: "org1" } });
    const pick = (venueKey: string | null) =>
      PUT_CHOICE(new Request("http://x", { method: "PUT", body: JSON.stringify({ venueKey }) }), {
        params: Promise.resolve({ id: "e1" }),
      });
    expect((await pick("tidligere lagret kart")).status).toBe(200);
    expect(choose).toHaveBeenLastCalledWith("e1", "tidligere lagret kart", "u1");
    expect((await pick(null)).status).toBe(200);
    expect(choose).toHaveBeenLastCalledWith("e1", null, "u1");
    db.$queryRaw.mockResolvedValueOnce([]);
    expect((await pick("finnes ikke")).status).toBe(404);
  });
});
