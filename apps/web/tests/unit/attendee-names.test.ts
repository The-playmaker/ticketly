import { describe, expect, it } from "vitest";
import {
  holderNameFor,
  normalizeAttendeeNames,
  totalTickets,
} from "@/lib/checkout/attendee-names";

const lines = [
  { ticketTypeId: "std", quantity: 2, admissionCount: 1 },
  { ticketTypeId: "table", quantity: 1, admissionCount: 2 },
];

describe("attendee names", () => {
  it("counts bundle tickets", () => {
    expect(totalTickets(lines)).toBe(4);
  });

  it("pads, trims and truncates names per ticket type", () => {
    const m = normalizeAttendeeNames(
      lines,
      [
        { ticketTypeId: "std", names: ["Kari  Nordmann", "  Ola Hansen "] },
        { ticketTypeId: "table", names: ["x".repeat(150)] },
      ],
      false
    );
    expect(m.get("std")).toEqual(["Kari Nordmann", "Ola Hansen"]);
    expect(m.get("table")![0]).toHaveLength(100);
    expect(m.get("table")![1]).toBe("");
  });

  it("ignores names for ticket types not in the order", () => {
    const m = normalizeAttendeeNames(lines, [{ ticketTypeId: "other", names: ["X"] }], false);
    expect(m.has("other")).toBe(false);
  });

  it("when required, every ticket except the buyer's must have a name", () => {
    expect(() =>
      normalizeAttendeeNames(
        lines,
        [
          { ticketTypeId: "std", names: ["", "Ola"] },
          { ticketTypeId: "table", names: ["Per", ""] },
        ],
        true
      )
    ).toThrow(/1 mangler/);

    expect(() =>
      normalizeAttendeeNames(
        lines,
        [
          { ticketTypeId: "std", names: ["", "Ola"] },
          { ticketTypeId: "table", names: ["Per", "Pål"] },
        ],
        true
      )
    ).not.toThrow();
  });

  it("falls back to the buyer's name", () => {
    expect(holderNameFor(["", "Ola"], 0, "Kari Nordmann")).toBe("Kari Nordmann");
    expect(holderNameFor(["", "Ola"], 1, "Kari Nordmann")).toBe("Ola");
    expect(holderNameFor([], 3, "Kari Nordmann")).toBe("Kari Nordmann");
    expect(holderNameFor(undefined, 0, "Kari Nordmann")).toBe("Kari Nordmann");
  });
});
