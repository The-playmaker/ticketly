import { describe, expect, it } from "vitest";
import { cleanOverrides, effectivePermissions, roleDefaults } from "@/lib/auth/permission-defs";

describe("per-person permissions", () => {
  it("role defaults: bar and managers see tables, door does not", () => {
    expect(roleDefaults("BAR_STAFF")).toEqual({ staffView: true, seat: true });
    expect(roleDefaults("EVENT_MANAGER")).toEqual({ staffView: true, seat: true });
    expect(roleDefaults("DOOR_STAFF")).toEqual({ staffView: false, seat: false });
  });

  it("overrides switch single permissions on or off", () => {
    expect(effectivePermissions("DOOR_STAFF", { staffView: true })).toEqual({ staffView: true, seat: false });
    expect(effectivePermissions("DOOR_STAFF", { staffView: true, seat: true })).toEqual({ staffView: true, seat: true });
    expect(effectivePermissions("BAR_STAFF", { seat: false })).toEqual({ staffView: true, seat: false });
  });

  it("no table view means no marking arrivals", () => {
    expect(effectivePermissions("BAR_STAFF", { staffView: false })).toEqual({ staffView: false, seat: false });
  });

  it("organizer admins always have everything", () => {
    expect(effectivePermissions("ORGANIZER_ADMIN", { staffView: false, seat: false })).toEqual({ staffView: true, seat: true });
  });

  it("ignores unknown or non-boolean values", () => {
    expect(cleanOverrides({ staffView: "yes", seat: false, admin: true })).toEqual({ seat: false });
    expect(cleanOverrides(null)).toEqual({});
  });
});
