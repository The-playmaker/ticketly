import { beforeEach, describe, expect, it, vi } from "vitest";

const { logAndSend } = vi.hoisted(() => ({ logAndSend: vi.fn<(mail: { subject: string; text: string; html: string }) => Promise<{ ok: boolean }>>(async () => ({ ok: true })) }));
vi.mock("@/services/notification-service", () => ({
  NotificationService: { logAndSend },
}));

import { sendRefundEmail } from "@/lib/email/templates";

const base = {
  to: "kari@example.com",
  customerName: "Kari Nordmann",
  orderNumber: "TKT-2026-001400",
  amount: 34000,
  currency: "NOK",
  eventName: "Nyttårsaften på XO",
  eventWhen: "31. des. 2026 kl. 22:00",
  ticketsUrl: "https://billett.example.no/orders/TKT-2026-001400?t=abc",
  sellerName: "XO Drammen",
  supportEmail: "post@example.no",
  orderId: "o1",
  eventId: "e1",
};

describe("refund email", () => {
  beforeEach(() => logAndSend.mockClear());

  it("full refund: confirms, says tickets are void, no ticket link", async () => {
    await sendRefundEmail({ ...base, refundedTickets: 2, remainingTickets: 0 });
    const mail = logAndSend.mock.calls[0]![0];
    expect(mail.subject).toBe("Refusjon bekreftet – Nyttårsaften på XO");
    expect(mail.text).toContain("Vi har refundert 2 billetter");
    expect(mail.text).toContain("5–10 virkedager");
    expect(mail.text).toContain("Billettene er nå ugyldige");
    expect(mail.text).not.toContain("Vis gjenværende billetter");
    if (process.env.WRITE_EMAIL_PREVIEW) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync("/tmp/preview/full.html", mail.html);
    }
  });

  it("partial refund: shows remaining tickets and a link", async () => {
    await sendRefundEmail({ ...base, amount: 17000, refundedTickets: 1, remainingTickets: 1 });
    const mail = logAndSend.mock.calls[0]![0];
    expect(mail.subject).toBe("Delvis refusjon – Nyttårsaften på XO");
    expect(mail.text).toContain("Vi har refundert 1 billett");
    expect(mail.text).toContain("Du har fortsatt 1 gyldig billett");
    expect(mail.html).toContain("Vis gjenværende billetter");
    expect(mail.html).toContain(base.ticketsUrl);
    if (process.env.WRITE_EMAIL_PREVIEW) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync("/tmp/preview/partial.html", mail.html);
    }
  });
});
