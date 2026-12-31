"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { EMAIL_MESSAGES, emailSchema } from "@ticketly/validation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { orgRoleLabel } from "@/lib/auth/role-labels";
import { ScannerAccessDiagnostic } from "@/components/admin/scanner-access-diagnostic";
import {
  PERMISSION_KEYS,
  PERMISSION_LABELS,
  effectivePermissions,
  roleDefaults,
  type PermissionKey,
  type PermissionOverrides,
} from "@/lib/auth/permission-defs";

type Member = {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  canRefund?: boolean;
  permissionOverrides?: PermissionOverrides;
  eventAccess: { id: string; name: string; status?: string }[];
  status: "ACTIVE" | "DISABLED";
  lastActiveAt: string | Date | null;
};

type Invite = {
  id: string;
  email: string;
  role: string;
  status: string;
  expiresAt: string | Date;
  restrictedEventIds: string[];
};

const ROLES = ["ORGANIZER_ADMIN", "EVENT_MANAGER", "DOOR_STAFF", "BAR_STAFF"] as const;
type Role = (typeof ROLES)[number];

const ROLE_INFO: Record<Role, { short: string; tone: string }> = {
  ORGANIZER_ADMIN: { short: "Full tilgang, inkl. team, innstillinger og utbetaling.", tone: "border-[color:var(--accent)]/60 bg-[color:var(--accent)]/15 text-[color:var(--accent)]" },
  EVENT_MANAGER: { short: "Driver arrangementer: salg, ordrer, bord, skanning og rapporter.", tone: "border-[color:var(--accent-3)]/60 bg-[color:var(--accent-3)]/15 text-violet-300" },
  DOOR_STAFF: { short: "Bare skanneren i døra. Ingen admin.", tone: "border-sky-400/50 bg-sky-400/10 text-sky-300" },
  BAR_STAFF: { short: "Bare deltakere og bord. Ingen kontaktinfo, beløp eller admin.", tone: "border-[color:var(--accent-2)]/50 bg-[color:var(--accent-2)]/10 text-pink-300" },
};

/** What each role can do — mirrors lib/auth/rbac.ts. */
const PERMISSIONS: { label: string; v: Record<Role, boolean | string> }[] = [
  { label: "Skanne billetter i døra", v: { ORGANIZER_ADMIN: true, EVENT_MANAGER: true, DOOR_STAFF: true, BAR_STAFF: false } },
  { label: "Bordvisning: bord, bordkart og deltakere*", v: { ORGANIZER_ADMIN: true, EVENT_MANAGER: true, DOOR_STAFF: false, BAR_STAFF: true } },
  { label: "Marker at bordgjester har kommet*", v: { ORGANIZER_ADMIN: true, EVENT_MANAGER: true, DOOR_STAFF: false, BAR_STAFF: true } },
  { label: "Sette gjester på bord / bordbooking", v: { ORGANIZER_ADMIN: true, EVENT_MANAGER: true, DOOR_STAFF: false, BAR_STAFF: false } },
  { label: "Lage og endre arrangementer og bordkart", v: { ORGANIZER_ADMIN: true, EVENT_MANAGER: true, DOOR_STAFF: false, BAR_STAFF: false } },
  { label: "Ordrer, salgstall og rapporter", v: { ORGANIZER_ADMIN: true, EVENT_MANAGER: true, DOOR_STAFF: false, BAR_STAFF: false } },
  { label: "Slippe inn en billett som alt er skannet", v: { ORGANIZER_ADMIN: true, EVENT_MANAGER: true, DOOR_STAFF: false, BAR_STAFF: false } },
  { label: "Refundere*", v: { ORGANIZER_ADMIN: true, EVENT_MANAGER: false, DOOR_STAFF: false, BAR_STAFF: false } },
  { label: "Team, roller og innstillinger", v: { ORGANIZER_ADMIN: true, EVENT_MANAGER: false, DOOR_STAFF: false, BAR_STAFF: false } },
  { label: "Kan begrenses til utvalgte arrangementer", v: { ORGANIZER_ADMIN: false, EVENT_MANAGER: true, DOOR_STAFF: true, BAR_STAFF: true } },
];

function usesEventAssignment(role: string) {
  return role === "DOOR_STAFF" || role === "EVENT_MANAGER" || role === "BAR_STAFF";
}

function RoleBadge({ role }: { role: string }) {
  const info = ROLE_INFO[role as Role];
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium", info?.tone ?? "border-[color:var(--outline)]/50")}>
      {orgRoleLabel(role)}
    </span>
  );
}

function Mark({ v }: { v: boolean | string }) {
  if (v === true) return <span className="text-emerald-400" aria-label="Ja">✓</span>;
  if (v === false) return <span className="text-[color:var(--muted)]/60" aria-label="Nei">—</span>;
  return <span className="text-xs text-amber-300">{v}</span>;
}

/* ------------------------------------------------------------------ */

function PermissionMatrix() {
  return (
    <details className="group rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4">
        <div>
          <h2 className="font-semibold">Hva kan hver rolle?</h2>
          <p className="text-xs text-[color:var(--muted)]">Oversikt over tilganger. Trykk for å vise.</p>
        </div>
        <span className="text-[color:var(--muted)] transition group-open:rotate-180">▾</span>
      </summary>
      <div className="overflow-x-auto border-t border-[color:var(--outline)]/25">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left">
              <th className="px-4 py-2 font-medium text-[color:var(--muted)]">Tilgang</th>
              {ROLES.map((r) => (
                <th key={r} className="px-3 py-2 text-center">
                  <RoleBadge role={r} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERMISSIONS.map((p) => (
              <tr key={p.label} className="border-t border-[color:var(--outline)]/20">
                <td className="px-4 py-2">{p.label}</td>
                {ROLES.map((r) => (
                  <td key={r} className="px-3 py-2 text-center">
                    <Mark v={p.v[r]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-[color:var(--outline)]/20 px-4 py-2 text-xs text-[color:var(--muted)]">
          * Kan slås av eller på for hver person under «Tilganger» på medlemskortet. Administrator har alltid alt.
          Bordvisning viser navn, antall, billettype, bord, notat og hvem som er inne – aldri telefon, e-post,
          ordrenummer eller beløp for bar/runner.
        </p>
      </div>
    </details>
  );
}

function RolePicker({ value, onChange, name }: { value: Role; onChange: (r: Role) => void; name: string }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Rolle">
      {ROLES.map((r) => (
        <label
          key={r}
          className={cn(
            "flex cursor-pointer gap-3 rounded-lg border p-3 transition",
            value === r
              ? "border-[color:var(--accent)] bg-[color:var(--accent)]/10"
              : "border-[color:var(--outline)]/40 hover:border-[color:var(--outline)]"
          )}
        >
          <input type="radio" name={name} className="mt-1" checked={value === r} onChange={() => onChange(r)} />
          <span>
            <span className="block font-medium">{orgRoleLabel(r)}</span>
            <span className="block text-xs text-[color:var(--muted)]">{ROLE_INFO[r].short}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

function EventChips({
  events,
  selected,
  onToggle,
  disabled,
}: {
  events: { id: string; name: string }[];
  selected: string[];
  onToggle: (id: string) => void;
  disabled?: boolean;
}) {
  if (!events.length) return <span className="text-xs text-[color:var(--muted)]">Ingen arrangementer ennå</span>;
  return (
    <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
      {events.map((ev) => {
        const on = selected.includes(ev.id);
        return (
          <button
            key={ev.id}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            onClick={() => onToggle(ev.id)}
            className={cn(
              "rounded-full border px-2.5 py-1 text-xs transition",
              on
                ? "border-[color:var(--accent)] bg-[color:var(--accent)] text-[color:var(--accent-foreground)]"
                : "border-[color:var(--outline)]/40 bg-[color:var(--surface-high)] text-[color:var(--muted)] hover:text-foreground"
            )}
          >
            {on ? "✓ " : ""}
            {ev.name}
          </button>
        );
      })}
    </div>
  );
}

/** Event access for one member: summary + inline editor. */
function MemberEventAccess({
  member,
  events,
  busy,
  onSave,
}: {
  member: Member;
  events: { id: string; name: string }[];
  busy: boolean;
  onSave: (eventIds: string[]) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(() => member.eventAccess.map((e) => e.id));

  if (!usesEventAssignment(member.role)) {
    return <p className="text-sm">Alle arrangementer</p>;
  }

  const summary = member.eventAccess.length
    ? member.eventAccess.map((e) => e.name).join(", ")
    : "Alle arrangementer";

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 text-sm">
          {member.eventAccess.length ? (
            <span title={summary}>
              {member.eventAccess.length} valgt · <span className="text-[color:var(--muted)]">{summary}</span>
            </span>
          ) : (
            "Alle arrangementer"
          )}
        </p>
        <button
          type="button"
          className="text-xs text-[color:var(--accent)] hover:underline"
          onClick={() => {
            setSelected(member.eventAccess.map((e) => e.id));
            setOpen(true);
          }}
        >
          Endre
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <EventChips
        events={events}
        selected={selected}
        disabled={busy}
        onToggle={(id) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))}
      />
      <p className="text-xs text-[color:var(--muted)]">
        {selected.length ? `${selected.length} valgt` : "Ingen valgt = tilgang til alle arrangementer"}
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={busy}
          onClick={async () => {
            if (await onSave(selected)) {
              toast.success("Tilgang lagret");
              setOpen(false);
            }
          }}
        >
          Lagre
        </Button>
        <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
          Avbryt
        </Button>
      </div>
    </div>
  );
}

/** Per-person switches. Shows role default, or «tilpasset» when changed. */
function MemberPermissions({
  member,
  busy,
  onChange,
}: {
  member: Member;
  busy: boolean;
  onChange: (body: Record<string, unknown>, ok: string) => Promise<boolean>;
}) {
  const isAdmin = member.role === "ORGANIZER_ADMIN";
  const overrides = member.permissionOverrides ?? {};
  const eff = effectivePermissions(member.role, overrides);
  const defaults = roleDefaults(member.role);

  return (
    <div className="space-y-2 rounded-lg border border-[color:var(--outline)]/25 bg-[color:var(--surface-high)]/40 p-3">
      <p className="text-xs font-semibold uppercase tracking-wider text-[color:var(--muted)]">Tilganger</p>
      {isAdmin ? <p className="text-xs text-[color:var(--muted)]">Administrator har alltid alle tilganger.</p> : null}
      {PERMISSION_KEYS.map((k: PermissionKey) => {
        const custom = typeof overrides[k] === "boolean" && overrides[k] !== defaults[k];
        const blocked = k === "seat" && !eff.staffView;
        return (
          <div key={k} className="flex items-start justify-between gap-3">
            <label className="flex min-w-0 items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4"
                checked={eff[k]}
                disabled={busy || isAdmin || blocked}
                onChange={(e) =>
                  void onChange(
                    { action: "update", permissions: { [k]: e.target.checked === defaults[k] ? null : e.target.checked } },
                    `${PERMISSION_LABELS[k].label} ${e.target.checked ? "slått på" : "slått av"}`
                  )
                }
              />
              <span className="min-w-0">
                <span className="block font-medium">{PERMISSION_LABELS[k].label}</span>
                <span className="block text-xs text-[color:var(--muted)]">{PERMISSION_LABELS[k].hint}</span>
              </span>
            </label>
            {!isAdmin ? (
              custom ? (
                <button
                  type="button"
                  disabled={busy}
                  className="shrink-0 rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] text-amber-300 hover:underline"
                  title="Tilbake til standard for rollen"
                  onClick={() => void onChange({ action: "update", permissions: { [k]: null } }, "Tilbake til standard")}
                >
                  Tilpasset · nullstill
                </button>
              ) : (
                <span className="shrink-0 text-[11px] text-[color:var(--muted)]">Standard</span>
              )
            ) : null}
          </div>
        );
      })}
      {member.role === "EVENT_MANAGER" ? (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4"
            checked={!!member.canRefund}
            disabled={busy}
            onChange={(e) =>
              void onChange(
                { action: "update", canRefund: e.target.checked },
                e.target.checked ? "Kan nå refundere" : "Kan ikke lenger refundere"
              )
            }
          />
          <span>
            <span className="block font-medium">Refundere</span>
            <span className="block text-xs text-[color:var(--muted)]">Refundere billetter fra ordresiden</span>
          </span>
        </label>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function TeamAdminClient({
  organizationId,
  members,
  invitations,
  events,
  currentUserId,
}: {
  organizationId: string;
  members: Member[];
  invitations: Invite[];
  events: { id: string; name: string }[];
  currentUserId?: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("DOOR_STAFF");
  const [eventIds, setEventIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "ALL">("ALL");

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const m of members) c[m.role] = (c[m.role] ?? 0) + 1;
    return c;
  }, [members]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter(
      (m) =>
        (roleFilter === "ALL" || m.role === roleFilter) &&
        (!q || m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q))
    );
  }, [members, query, roleFilter]);

  async function call(method: "POST" | "PATCH", body: Record<string, unknown>, fail: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/team", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, ...body }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
        const msg = data.error?.message ?? fail;
        setError(msg);
        toast.error(msg);
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError("Ingen nett – prøv igjen");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function invite() {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setError(EMAIL_MESSAGES.invalid);
      return;
    }
    const ok = await call(
      "POST",
      {
        email: parsed.data,
        role,
        restrictedEventIds: usesEventAssignment(role) && eventIds.length ? eventIds : undefined,
      },
      "Invitasjon feilet"
    );
    if (ok) {
      toast.success(`Invitasjon sendt til ${parsed.data}`);
      setEmail("");
      setEventIds([]);
    }
  }

  const patch = (userId: string, body: Record<string, unknown>) => call("PATCH", { userId, ...body }, "Oppdatering feilet");

  return (
    <div className="space-y-6">
      <PermissionMatrix />

      {/* Invite */}
      <section className="space-y-4 rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-5">
        <h2 className="font-semibold">Inviter nytt medlem</h2>
        <div>
          <Label htmlFor="invite-email">E-post</Label>
          <Input
            id="invite-email"
            type="email"
            inputMode="email"
            autoComplete="off"
            placeholder="navn@eksempel.no"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 max-w-md"
          />
        </div>
        <div>
          <p className="mb-2 text-sm font-medium">Rolle</p>
          <RolePicker value={role} onChange={setRole} name="invite-role" />
        </div>
        {usesEventAssignment(role) ? (
          <div>
            <p className="mb-2 text-sm font-medium">
              Hvilke arrangementer? <span className="font-normal text-[color:var(--muted)]">(ingen valgt = alle)</span>
            </p>
            <EventChips
              events={events}
              selected={eventIds}
              onToggle={(id) => setEventIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))}
            />
          </div>
        ) : null}
        {error ? <p className="text-sm text-red-400">{error}</p> : null}
        <Button disabled={busy || !email} onClick={() => void invite()}>
          Send invitasjon
        </Button>
      </section>

      {/* Members */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Medlemmer ({members.length})</h2>
          <Input
            type="search"
            placeholder="Søk navn eller e-post"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="max-w-xs"
            aria-label="Søk i medlemmer"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(["ALL", ...ROLES] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs",
                roleFilter === r
                  ? "border-[color:var(--accent)] bg-[color:var(--accent)]/15 text-foreground"
                  : "border-[color:var(--outline)]/40 text-[color:var(--muted)] hover:text-foreground"
              )}
            >
              {r === "ALL" ? `Alle · ${members.length}` : `${orgRoleLabel(r)} · ${counts[r] ?? 0}`}
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[color:var(--outline)]/50 p-4 text-sm text-[color:var(--muted)]">Ingen treff.</p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {shown.map((m) => {
              const me = m.userId === currentUserId;
              const active = m.status === "ACTIVE";
              return (
                <li
                  key={m.membershipId}
                  className={cn(
                    "space-y-3 rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-4",
                    !active && "opacity-70"
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {m.name}
                        {me ? <span className="ml-2 text-xs text-[color:var(--muted)]">(deg)</span> : null}
                      </p>
                      <p className="truncate text-xs text-[color:var(--muted)]">{m.email}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <RoleBadge role={m.role} />
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs",
                          active ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"
                        )}
                      >
                        {active ? "Aktiv" : "Deaktivert"}
                      </span>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-sm">
                      <span className="text-xs text-[color:var(--muted)]">Rolle</span>
                      <select
                        className="mt-1 h-10 w-full rounded-md border border-[color:var(--outline)]/40 bg-[color:var(--surface-high)] px-2 text-sm"
                        value={m.role}
                        disabled={busy}
                        onChange={async (e) => {
                          const next = e.target.value;
                          if (me && next !== "ORGANIZER_ADMIN" && !confirm("Du tar bort din egen admintilgang. Fortsette?")) {
                            e.target.value = m.role;
                            return;
                          }
                          if (await patch(m.userId, { action: "update", role: next })) {
                            toast.success(`${m.name} er nå ${orgRoleLabel(next)}`);
                          }
                        }}
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {orgRoleLabel(r)}
                          </option>
                        ))}
                      </select>
                      <span className="mt-1 block text-xs text-[color:var(--muted)]">{ROLE_INFO[m.role as Role]?.short}</span>
                    </label>
                    <div className="text-sm">
                      <span className="text-xs text-[color:var(--muted)]">Arrangementer</span>
                      <div className="mt-1">
                        <MemberEventAccess
                          key={`${m.userId}-${m.role}-${m.eventAccess.map((e) => e.id).join(",")}`}
                          member={m}
                          events={events}
                          busy={busy}
                          onSave={(ids) => patch(m.userId, { action: "update", restrictedEventIds: ids })}
                        />
                      </div>
                    </div>
                  </div>

                  <MemberPermissions
                    member={m}
                    busy={busy}
                    onChange={async (body, ok) => {
                      const done = await patch(m.userId, body);
                      if (done) toast.success(ok);
                      return done;
                    }}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[color:var(--outline)]/20 pt-3">
                    <span className="text-xs text-[color:var(--muted)]">
                      Sist aktiv: {m.lastActiveAt ? new Date(m.lastActiveAt).toLocaleString("nb-NO", { dateStyle: "short", timeStyle: "short" }) : "aldri"}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || me}
                        title={me ? "Du kan ikke deaktivere deg selv" : undefined}
                        onClick={async () => {
                          if (active && !confirm(`Deaktivere ${m.name}? Personen blir logget ut av admin og skanner.`)) return;
                          if (await patch(m.userId, { action: "update", isActive: !active })) {
                            toast.success(active ? "Deaktivert" : "Aktivert igjen");
                          }
                        }}
                      >
                        {active ? "Deaktiver" : "Aktiver"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-red-300"
                        disabled={busy || me}
                        title={me ? "Du kan ikke fjerne deg selv" : undefined}
                        onClick={async () => {
                          if (!confirm(`Fjerne ${m.name} fra organisasjonen? Kontoen slettes ikke.`)) return;
                          if (await patch(m.userId, { action: "remove" })) toast.success("Fjernet fra teamet");
                        }}
                      >
                        Fjern
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {invitations.length ? (
        <section className="space-y-3 rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-5 text-sm">
          <h2 className="font-semibold">Ventende invitasjoner ({invitations.length})</h2>
          <ul className="divide-y divide-[color:var(--outline)]/20">
            {invitations.map((i) => {
              const names = i.restrictedEventIds
                .map((id) => events.find((e) => e.id === id)?.name)
                .filter(Boolean);
              return (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate">{i.email}</p>
                    <p className="text-xs text-[color:var(--muted)]">
                      {names.length ? names.join(", ") : "Alle arrangementer"} · utløper{" "}
                      {new Date(i.expiresAt).toLocaleDateString("nb-NO")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <RoleBadge role={i.role} />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        if (!confirm(`Trekke tilbake invitasjonen til ${i.email}?`)) return;
                        if (await call("PATCH", { action: "revokeInvite", invitationId: i.id }, "Kunne ikke trekke tilbake")) {
                          toast.success("Invitasjonen er trukket tilbake");
                        }
                      }}
                    >
                      Trekk tilbake
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-[color:var(--muted)]">Vil du sende på nytt? Inviter samme e-post igjen – den gamle lenken slutter da å virke.</p>
        </section>
      ) : null}

      <ScannerAccessDiagnostic organizationId={organizationId} />
    </div>
  );
}
