import { beforeEach, describe, expect, it, vi } from "vitest";

const { findFirst, update, audit } = vi.hoisted(() => ({
  findFirst: vi.fn(),
  update: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: { ticket: { findFirst, update } } }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: audit }));
vi.mock("@/lib/admin/org-access", () => ({
  requireOrderManageAccess: vi.fn(async () => ({
    user: { id: "u1" },
    order: { id: "o1", organizationId: "org1" },
  })),
}));

import { PATCH } from "@/app/api/admin/orders/[orderNumber]/tickets/[publicId]/holder/route";

const ctx = { params: Promise.resolve({ orderNumber: "TKT-1", publicId: "TKT-A" }) };
const req = (body: unknown) =>
  new Request("http://x/api", { method: "PATCH", body: JSON.stringify(body) });

describe("PATCH ticket holder name", () => {
  beforeEach(() => {
    findFirst.mockReset();
    update.mockReset();
    audit.mockReset();
  });

  it("updates the name, scoped to the order, and writes an audit log", async () => {
    findFirst.mockResolvedValue({ id: "t1", holderName: "Kari", status: "VALID" });
    const res = await PATCH(req({ name: "  Ola   Nordmann " }), ctx);
    expect(res.status).toBe(200);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { publicId: "TKT-A", orderId: "o1" } })
    );
    expect(update).toHaveBeenCalledWith({ where: { id: "t1" }, data: { holderName: "Ola Nordmann" } });
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "TICKET_HOLDER_NAME_CHANGED", entityId: "t1" })
    );
  });

  it("rejects empty names and refunded tickets, 404 for tickets on other orders", async () => {
    expect((await PATCH(req({ name: "   " }), ctx)).status).toBe(400);

    findFirst.mockResolvedValue({ id: "t1", holderName: "Kari", status: "REFUNDED" });
    expect((await PATCH(req({ name: "Ola" }), ctx)).status).toBe(409);

    findFirst.mockResolvedValue(null);
    expect((await PATCH(req({ name: "Ola" }), ctx)).status).toBe(404);
    expect(update).not.toHaveBeenCalled();
  });
});
