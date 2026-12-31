import { OrgRole } from "@prisma/client";

/**
 * Per-person permission definitions (no DB access — safe for client code).
 * See member-permissions.ts for storage.
 */
export const PERMISSION_KEYS = ["staffView", "seat"] as const;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];
export type PermissionOverrides = Partial<Record<PermissionKey, boolean>>;
export type EffectivePermissions = Record<PermissionKey, boolean>;

export const PERMISSION_LABELS: Record<PermissionKey, { label: string; hint: string }> = {
  staffView: {
    label: "Bordvisning",
    hint: "Se bord, bordkart og deltakerliste (uten kontaktinfo og beløp)",
  },
  seat: {
    label: "Marker kommet",
    hint: "Markere at en bordbooking har kommet (krever Bordvisning)",
  },
};

const ROLE_DEFAULTS: Record<OrgRole, EffectivePermissions> = {
  [OrgRole.ORGANIZER_ADMIN]: { staffView: true, seat: true },
  [OrgRole.EVENT_MANAGER]: { staffView: true, seat: true },
  [OrgRole.DOOR_STAFF]: { staffView: false, seat: false },
  [OrgRole.BAR_STAFF]: { staffView: true, seat: true },
};

export function roleDefaults(role: OrgRole | string): EffectivePermissions {
  return ROLE_DEFAULTS[role as OrgRole] ?? { staffView: false, seat: false };
}

/** Admins always have everything; others: role default unless overridden. */
export function effectivePermissions(role: OrgRole | string, overrides?: PermissionOverrides | null): EffectivePermissions {
  const base = roleDefaults(role);
  if (role === OrgRole.ORGANIZER_ADMIN) return base;
  const out = { ...base };
  for (const k of PERMISSION_KEYS) {
    if (typeof overrides?.[k] === "boolean") out[k] = overrides[k]!;
  }
  // Marking arrivals happens in the table view
  if (!out.staffView) out.seat = false;
  return out;
}

export function cleanOverrides(raw: unknown): PermissionOverrides {
  const out: PermissionOverrides = {};
  if (!raw || typeof raw !== "object") return out;
  for (const k of PERMISSION_KEYS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v === "boolean") out[k] = v;
  }
  return out;
}

