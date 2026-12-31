import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));
const access = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/admin/org-access", () => ({ requireEventManageAccess: access }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn(async () => undefined) }));
vi.mock("@/lib/tables/floor-plan", async (orig) => ({
  ...(await orig<typeof import("@/lib/tables/floor-plan")>()),
  saveFloorPlan: save,
}));

import {
  DEFAULT_FLOOR_PLAN,
  floorPlanSchema,
  normalizeLabel,
  tableStatus,
} from "@/lib/tables/floor-plan";
import { PUT } from "@/app/api/admin/events/[id]/floor-plan/route";

const put = (body: unknown) =>
  PUT(new Request("http://x", { method: "PUT", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: "e1" }),
  });

describe("floor plan", () => {
  it("default layout is valid with unique table labels (Lounge 1–3 on 3. etg)", () => {
    expect(floorPlanSchema.safeParse(DEFAULT_FLOOR_PLAN).success).toBe(true);
    const labels = DEFAULT_FLOOR_PLAN.floors.flatMap((f) =>
      f.items.filter((i) => i.type === "table").map((i) => normalizeLabel(i.label))
    );
    expect(new Set(labels).size).toBe(labels.length);
    const lounge = DEFAULT_FLOOR_PLAN.floors[0]!;
    expect(lounge.items.filter((i) => i.type === "table").map((i) => i.label)).toEqual([
      "Lounge 1",
      "Lounge 2",
      "Lounge 3",
    ]);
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

  it("API saves a valid plan for the event's organization", async () => {
    access.mockResolvedValue({ user: { id: "u1" }, event: { id: "e1", organizationId: "org1" } });
    const res = await put(DEFAULT_FLOOR_PLAN);
    expect(res.status).toBe(200);
    expect(save).toHaveBeenCalledWith("org1", expect.objectContaining({ version: 1 }), "u1");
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
});
