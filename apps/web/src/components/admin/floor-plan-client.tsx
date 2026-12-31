"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TableBookingRow } from "@/lib/tables/table-bookings";
import { SeatButton } from "@/components/staff/seat-button";
import {
  DECOR_KINDS,
  DEFAULT_FLOOR_PLAN,
  normalizeLabel,
  tableStatus,
  type Floor,
  type FloorItem,
  type FloorPlan,
  type TableStatus,
} from "@/lib/tables/floor-plan";

type Theme = "dark" | "print";

const COLORS: Record<Theme, Record<TableStatus | "decor" | "text" | "muted" | "floor", { fill: string; stroke: string }>> = {
  dark: {
    free: { fill: "#2a2a2e", stroke: "#5b5b63" },
    booked: { fill: "rgba(255,106,43,0.22)", stroke: "#ff6a2b" },
    partial: { fill: "rgba(250,204,21,0.22)", stroke: "#facc15" },
    arrived: { fill: "rgba(52,211,153,0.25)", stroke: "#34d399" },
    decor: { fill: "rgba(255,255,255,0.03)", stroke: "#4b4b52" },
    text: { fill: "#f4f4f5", stroke: "none" },
    muted: { fill: "#a1a1aa", stroke: "none" },
    floor: { fill: "#18181b", stroke: "#3f3f46" },
  },
  print: {
    free: { fill: "#ffffff", stroke: "#888888" },
    booked: { fill: "#ffe2d1", stroke: "#000000" },
    partial: { fill: "#fff3b0", stroke: "#000000" },
    arrived: { fill: "#c9f2dd", stroke: "#000000" },
    decor: { fill: "#f4f4f4", stroke: "#999999" },
    text: { fill: "#000000", stroke: "none" },
    muted: { fill: "#444444", stroke: "none" },
    floor: { fill: "#ffffff", stroke: "#000000" },
  },
};

const STATUS_LABEL: Record<TableStatus, string> = {
  free: "Ledig",
  booked: "Booket",
  partial: "Delvis inne",
  arrived: "Alle inne",
};

const DECOR_LABEL: Record<(typeof DECOR_KINDS)[number], string> = {
  bar: "Bar",
  scene: "Scene",
  dj: "DJ",
  trapp: "Trapp",
  inngang: "Inngang",
  dansegulv: "Dansegulv",
  vegg: "Vegg",
  annet: "Annet",
};

const SNAP = 10;
const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const uid = () => Math.random().toString(36).slice(2, 9);

type TableInfo = {
  bookings: TableBookingRow[];
  pax: number;
  checkedIn: number;
  status: TableStatus;
};

function useTableInfo(rows: TableBookingRow[]) {
  return useMemo(() => {
    const map = new Map<string, TableInfo>();
    for (const r of rows) {
      const key = normalizeLabel(r.tableLabel);
      if (!key) continue;
      const cur = map.get(key) ?? { bookings: [], pax: 0, checkedIn: 0, status: "free" as TableStatus };
      cur.bookings.push(r);
      cur.pax += r.pax;
      cur.checkedIn += Math.min(r.checkedIn, r.pax);
      map.set(key, cur);
    }
    for (const v of map.values()) v.status = tableStatus(v.pax, v.checkedIn, v.bookings.length);
    return map;
  }, [rows]);
}

function surname(name: string) {
  const parts = name.replace(/\([^)]*\)/g, "").trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1]! : parts[0] ?? "";
}

function TableShape({ item, fill, stroke, strokeWidth }: { item: FloorItem; fill: string; stroke: string; strokeWidth: number }) {
  const { w, h } = item;
  if (item.shape === "round") {
    return <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
  }
  if (item.shape === "booth") {
    const s = Math.max(8, Math.min(w, h) * 0.08);
    return (
      <g>
        <rect x={0} y={0} width={w} height={h} rx={14} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />
        {/* sofa back on three sides */}
        <path
          d={`M ${s / 2} ${h - 4} L ${s / 2} ${s / 2} L ${w - s / 2} ${s / 2} L ${w - s / 2} ${h - 4}`}
          fill="none"
          stroke={stroke}
          strokeOpacity={0.55}
          strokeWidth={s}
          strokeLinejoin="round"
        />
      </g>
    );
  }
  return <rect x={0} y={0} width={w} height={h} rx={10} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
}

function FloorSvg({
  floor,
  info,
  theme,
  editing,
  selectedId,
  onSelect,
  onChangeItem,
}: {
  floor: Floor;
  info: Map<string, TableInfo>;
  theme: Theme;
  editing: boolean;
  selectedId: string | null;
  onSelect: (item: FloorItem | null) => void;
  onChangeItem: (item: FloorItem) => void;
}) {
  const c = COLORS[theme];
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; mode: "move" | "resize"; dx: number; dy: number; item: FloorItem } | null>(null);

  const toSvg = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: p.x, y: p.y };
  };

  const start = (e: React.PointerEvent, item: FloorItem, mode: "move" | "resize") => {
    if (!editing) {
      onSelect(item);
      return;
    }
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = toSvg(e);
    drag.current = {
      id: item.id,
      mode,
      dx: mode === "move" ? p.x - item.x : p.x - (item.x + item.w),
      dy: mode === "move" ? p.y - item.y : p.y - (item.y + item.h),
      item,
    };
    onSelect(item);
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toSvg(e);
    const it = d.item;
    if (d.mode === "move") {
      const x = Math.max(0, Math.min(floor.width - it.w, snap(p.x - d.dx)));
      const y = Math.max(0, Math.min(floor.height - it.h, snap(p.y - d.dy)));
      const next = { ...it, x, y };
      d.item = next;
      onChangeItem(next);
    } else {
      const w = Math.max(40, Math.min(floor.width - it.x, snap(p.x - d.dx - it.x)));
      const h = Math.max(40, Math.min(floor.height - it.y, snap(p.y - d.dy - it.y)));
      const next = { ...it, w, h };
      d.item = next;
      onChangeItem(next);
    }
  };

  const end = () => {
    drag.current = null;
  };

  const fontBase = Math.max(18, Math.min(floor.width, floor.height) * 0.028);

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${floor.width} ${floor.height}`}
      preserveAspectRatio="xMidYMin meet"
      className={`block h-auto w-full select-none ${editing ? "touch-none" : ""}`}
      style={{ maxHeight: theme === "print" ? undefined : "80vh" }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerDown={() => editing && onSelect(null)}
      role="img"
      aria-label={`Bordkart ${floor.name}`}
    >
      <rect x={1} y={1} width={floor.width - 2} height={floor.height - 2} rx={16} fill={c.floor.fill} stroke={c.floor.stroke} strokeWidth={3} />
      {editing
        ? Array.from({ length: Math.floor(floor.width / 100) }, (_, i) => (
            <line key={`gx${i}`} x1={(i + 1) * 100} y1={0} x2={(i + 1) * 100} y2={floor.height} stroke={c.decor.stroke} strokeOpacity={0.25} />
          )).concat(
            Array.from({ length: Math.floor(floor.height / 100) }, (_, i) => (
              <line key={`gy${i}`} x1={0} y1={(i + 1) * 100} x2={floor.width} y2={(i + 1) * 100} stroke={c.decor.stroke} strokeOpacity={0.25} />
            ))
          )
        : null}

      {floor.items
        .slice()
        .sort((a, b) => (a.type === b.type ? 0 : a.type === "decor" ? -1 : 1))
        .map((item) => {
          const selected = item.id === selectedId;
          if (item.type === "decor") {
            return (
              <g
                key={item.id}
                transform={`translate(${item.x} ${item.y}) rotate(${item.rotation || 0} ${item.w / 2} ${item.h / 2})`}
                onPointerDown={(e) => editing && start(e, item, "move")}
                style={{ cursor: editing ? "move" : "default" }}
              >
                <rect width={item.w} height={item.h} rx={8} fill={c.decor.fill} stroke={selected ? "#60a5fa" : c.decor.stroke} strokeWidth={selected ? 4 : 2} strokeDasharray={selected ? undefined : "10 8"} />
                <text x={item.w / 2} y={item.h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={fontBase * 0.85} fill={c.muted.fill} style={{ pointerEvents: "none" }} transform={`rotate(${-(item.rotation || 0)} ${item.w / 2} ${item.h / 2})`}>
                  {item.label || (item.decor ? DECOR_LABEL[item.decor] : "")}
                </text>
                {editing && selected ? (
                  <rect x={item.w - 18} y={item.h - 18} width={24} height={24} fill="#60a5fa" onPointerDown={(e) => start(e, item, "resize")} style={{ cursor: "nwse-resize" }} />
                ) : null}
              </g>
            );
          }

          const ti = info.get(normalizeLabel(item.label));
          const status: TableStatus = ti?.status ?? "free";
          const over = Boolean(ti && item.seats && ti.pax > item.seats);
          const col = over ? { ...c[status], stroke: "#ef4444" } : c[status];
          const names = ti?.bookings.map((b) => surname(b.name)) ?? [];
          const nameLine = names.length > 1 ? `${names[0]} +${names.length - 1}` : names[0] ?? "";
          const sub = ti
            ? over
              ? `${ti.pax}/${item.seats} pl. – for mange!`
              : status === "booked"
                ? `${ti.pax} pers.${item.seats ? ` / ${item.seats}` : ""}`
                : `${ti.checkedIn}/${ti.pax} inne`
            : item.seats
              ? `${item.seats} pl.`
              : "";
          const big = Math.min(fontBase * 1.5, item.h * 0.34, (item.w * 1.6) / Math.max(2, item.label.length));
          const small = Math.min(fontBase * 0.85, item.h * 0.18, item.w * 0.14);
          const hasNote = ti?.bookings.some((b) => b.note);
          const lines: { text: string; size: number; weight: number; muted?: boolean }[] = [
            { text: item.label, size: big, weight: 800 },
          ];
          if (nameLine) lines.push({ text: nameLine.length > 16 ? `${nameLine.slice(0, 15)}…` : nameLine, size: small, weight: 600 });
          if (sub) lines.push({ text: sub, size: small * 0.9, weight: over ? 700 : 400, muted: !over });
          const gap = small * 0.25;
          const total = lines.reduce((a, l) => a + l.size, 0) + gap * (lines.length - 1);
          let cursor = item.h / 2 - total / 2;

          return (
            <g
              key={item.id}
              transform={`translate(${item.x} ${item.y}) rotate(${item.rotation || 0} ${item.w / 2} ${item.h / 2})`}
              onPointerDown={editing ? (e) => start(e, item, "move") : undefined}
              onClick={editing ? undefined : () => onSelect(item)}
              style={{ cursor: editing ? "move" : "pointer" }}
            >
              <TableShape item={item} fill={col.fill} stroke={selected ? "#60a5fa" : col.stroke} strokeWidth={selected ? 6 : 3} />
              <g style={{ pointerEvents: "none" }} transform={`rotate(${-(item.rotation || 0)} ${item.w / 2} ${item.h / 2})`}>
                {lines.map((l, i) => {
                  const y = cursor + l.size / 2;
                  cursor += l.size + gap;
                  return (
                    <text key={i} x={item.w / 2} y={y} textAnchor="middle" dominantBaseline="central" fontSize={l.size} fontWeight={l.weight} fill={l.muted ? c.muted.fill : c.text.fill}>
                      {l.text}
                    </text>
                  );
                })}
                {hasNote ? (
                  <text x={item.w - 10} y={small + 6} textAnchor="end" fontSize={small} fill={c.text.fill}>
                    ✎
                  </text>
                ) : null}
              </g>
              {editing && selected ? (
                <rect x={item.w - 18} y={item.h - 18} width={24} height={24} rx={4} fill="#60a5fa" onPointerDown={(e) => start(e, item, "resize")} style={{ cursor: "nwse-resize" }} />
              ) : null}
            </g>
          );
        })}
    </svg>
  );
}

function Legend({ theme }: { theme: Theme }) {
  const c = COLORS[theme];
  return (
    <div className="flex flex-wrap gap-3 text-xs" style={{ color: theme === "print" ? "#000" : undefined }}>
      {(["free", "booked", "partial", "arrived"] as TableStatus[]).map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded" style={{ background: c[s].fill, border: `2px solid ${c[s].stroke}` }} />
          {STATUS_LABEL[s]}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">✎ Notat</span>
    </div>
  );
}

/** Quick editor for max seats per table (no need to open "Rediger kart"). */
function SeatsPanel({
  plan,
  info,
  busy,
  dirty,
  onChange,
  onSave,
}: {
  plan: FloorPlan;
  info: Map<string, TableInfo>;
  busy: boolean;
  dirty: boolean;
  onChange: (floorId: string, item: FloorItem) => void;
  onSave: () => void;
}) {
  const [open, setOpen] = useState(false);
  const tables = plan.floors.flatMap((f) =>
    f.items.filter((i) => i.type === "table").map((i) => ({ floor: f, item: i }))
  );
  const total = tables.reduce((s, t) => s + (t.item.seats ?? 0), 0);
  const overCount = tables.filter(({ item }) => {
    const ti = info.get(normalizeLabel(item.label));
    return ti && item.seats && ti.pax > item.seats;
  }).length;

  return (
    <div className="rounded-lg border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] text-sm">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between px-4 py-3 text-left">
        <span className="font-semibold">Plasser per bord</span>
        <span className="text-xs text-[color:var(--muted)]">
          {total} totalt{overCount ? <span className="ml-1 text-red-300">· {overCount} overbooket</span> : null} {open ? "▲" : "▼"}
        </span>
      </button>
      {open ? (
        <div className="space-y-3 border-t border-[color:var(--outline)]/25 px-4 py-3">
          {plan.floors.map((f) => {
            const rows = tables.filter((t) => t.floor.id === f.id);
            if (!rows.length) return null;
            return (
              <div key={f.id}>
                <p className="mb-1 text-xs font-semibold text-[color:var(--muted)]">{f.name}</p>
                <ul className="space-y-1">
                  {rows.map(({ item }) => {
                    const ti = info.get(normalizeLabel(item.label));
                    const over = Boolean(ti && item.seats && ti.pax > item.seats);
                    return (
                      <li key={item.id} className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
                        <span className={`w-14 text-right text-xs tabular-nums ${over ? "font-semibold text-red-300" : "text-[color:var(--muted)]"}`}>
                          {ti ? `${ti.pax} bok.` : ""}
                        </span>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          inputMode="numeric"
                          aria-label={`Maks plasser ${item.label}`}
                          value={item.seats ?? 0}
                          onChange={(e) => onChange(f.id, { ...item, seats: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                          className="h-8 min-h-8 w-20 text-right"
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
          <Button type="button" size="sm" className="w-full" disabled={!dirty || busy} onClick={onSave}>
            {busy ? "Lagrer…" : dirty ? "Lagre plasser" : "Lagret"}
          </Button>
          <p className="text-xs text-[color:var(--muted)]">Bord med flere bookede enn plasser blir røde på kartet.</p>
        </div>
      ) : null}
    </div>
  );
}

/** Read-only map for the printed page. */
export function FloorPlanPrint({ plan, rows }: { plan: FloorPlan; rows: TableBookingRow[] }) {
  const info = useTableInfo(rows);
  return (
    <div className="space-y-4">
      <Legend theme="print" />
      <div className="fp-floors">
        {plan.floors.map((f) => (
          <section key={f.id} className="fp-floor">
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 4px" }}>{f.name}</h2>
            <FloorSvg floor={f} info={info} theme="print" editing={false} selectedId={null} onSelect={() => {}} onChangeItem={() => {}} />
          </section>
        ))}
      </div>
    </div>
  );
}

export function FloorPlanClient({
  eventId,
  initialPlan,
  saved,
  rows,
  canEdit,
  restricted = false,
  editorHref,
  venueName,
  canSeat = false,
}: {
  eventId: string;
  initialPlan: FloorPlan;
  saved: boolean;
  rows: TableBookingRow[];
  canEdit: boolean;
  /** Bar / runner view: no print, phone, order links or editing hints. */
  restricted?: boolean;
  /** Full venue layout editor (shared by all events at the venue). */
  editorHref?: string;
  venueName?: string;
  /** Show «Marker kommet» on bookings (bar / runner and up). */
  canSeat?: boolean;
}) {
  const router = useRouter();
  const [plan, setPlan] = useState<FloorPlan>(initialPlan);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<{ floorId: string; id: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(
    saved || !canEdit
      ? null
      : { ok: true, text: `Ingen lagret bordkart for ${venueName || "dette lokalet"} ennå – dette er et forslag. Trykk «Rediger bordkart» for å lage det.` }
  );
  const info = useTableInfo(rows);
  const floorStats = useMemo(
    () =>
      plan.floors.map((f) => {
        let pax = 0;
        let inside = 0;
        let booked = 0;
        for (const it of f.items) {
          if (it.type !== "table") continue;
          const t = info.get(normalizeLabel(it.label));
          if (!t) continue;
          booked += 1;
          pax += t.pax;
          inside += t.checkedIn;
        }
        return { id: f.id, pax, inside, booked };
      }),
    [plan, info]
  );
  // Show one floor at a time (easier on a phone); "all" stacks them
  const [floorView, setFloorView] = useState<string>(() =>
    plan.floors.length > 1 ? (floorStats.find((f) => f.booked > 0)?.id ?? plan.floors[0]!.id) : "all"
  );
  const visibleFloors = editing || floorView === "all" ? plan.floors : plan.floors.filter((f) => f.id === floorView);

  // Live view: refresh check-ins every 30 s while not editing
  useEffect(() => {
    if (editing) return;
    const t = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(t);
  }, [editing, router]);

  const selFloor = plan.floors.find((f) => f.id === selected?.floorId) ?? null;
  const selItem = selFloor?.items.find((i) => i.id === selected?.id) ?? null;

  const updateItem = (floorId: string, item: FloorItem) =>
    setPlan((p) => ({
      ...p,
      floors: p.floors.map((f) => (f.id === floorId ? { ...f, items: f.items.map((i) => (i.id === item.id ? item : i)) } : f)),
    }));
  const removeItem = (floorId: string, id: string) => {
    setPlan((p) => ({ ...p, floors: p.floors.map((f) => (f.id === floorId ? { ...f, items: f.items.filter((i) => i.id !== id) } : f)) }));
    setSelected(null);
  };
  const addItem = (floorId: string, type: "table" | "decor") => {
    const floor = plan.floors.find((f) => f.id === floorId)!;
    const tables = plan.floors.flatMap((f) => f.items.filter((i) => i.type === "table"));
    const nums = tables.map((t) => Number(t.label)).filter((n) => Number.isFinite(n));
    const item: FloorItem =
      type === "table"
        ? { id: uid(), type: "table", label: String((nums.length ? Math.max(...nums) : 0) + 1), shape: "rect", seats: 4, x: 40, y: 40, w: 160, h: 110, rotation: 0 }
        : { id: uid(), type: "decor", label: "Bar", decor: "bar", shape: "rect", x: 40, y: 40, w: 300, h: 80, rotation: 0 };
    setPlan((p) => ({ ...p, floors: p.floors.map((f) => (f.id === floor.id ? { ...f, items: [...f.items, item] } : f)) }));
    setSelected({ floorId, id: item.id });
  };

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/events/${eventId}/floor-plan`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(plan),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) {
        setMsg({ ok: false, text: data.error?.message ?? "Kunne ikke lagre kartet" });
        return;
      }
      setEditing(false);
      setSelected(null);
      setMsg({ ok: true, text: "Bordkartet er lagret. Det brukes for alle arrangementer på dette lokalet." });
      router.refresh();
    } catch {
      setMsg({ ok: false, text: "Ingen nett – prøv igjen" });
    } finally {
      setBusy(false);
    }
  }

  // Bookings whose table label is not on the map
  const mapLabels = new Set(plan.floors.flatMap((f) => f.items.filter((i) => i.type === "table").map((i) => normalizeLabel(i.label))));
  const offMap = [...info.entries()].filter(([k]) => !mapLabels.has(k));
  const unassigned = rows.filter((r) => !r.tableLabel);

  const selInfo = selItem && selItem.type === "table" ? info.get(normalizeLabel(selItem.label)) : undefined;

  const tableDetails =
    !editing && selItem && selItem.type === "table" ? (
            <div className="space-y-3 rounded-lg border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">{/^\d+$/.test(selItem.label) ? `Bord ${selItem.label}` : selItem.label}</h3>
                <span className="text-xs text-[color:var(--muted)]">{selItem.seats ? `${selItem.seats} plasser` : ""}</span>
              </div>
              {selInfo ? (
                <ul className="space-y-3">
                  {selInfo.bookings.map((b) => (
                    <li key={`${b.kind}:${b.id}`} className="text-sm">
                      <div className="font-medium text-foreground">{b.name}</div>
                      <div className="text-xs text-[color:var(--muted)]">
                        {b.pax} pers. · {b.checkedIn}/{b.pax} inne{b.phone && !restricted ? ` · ${b.phone}` : ""}
                      </div>
                      <div className="text-xs text-[color:var(--muted)]">{b.products}</div>
                      {b.note ? <div className="mt-1 rounded bg-[color:var(--surface-high)] px-2 py-1 text-xs">✎ {b.note}</div> : null}
                      {canSeat ? (
                        <div className="mt-2">
                          <SeatButton key={`${b.assignmentId}-${b.seated}`} eventId={eventId} row={b} size="sm" />
                        </div>
                      ) : null}
                      {restricted ? null : b.kind === "order" ? (
                        <Link className="text-xs text-[color:var(--accent)] hover:underline" href={`/admin/orders/${b.reference}`}>
                          {b.reference}
                        </Link>
                      ) : (
                        <span className="text-xs text-[color:var(--muted)]">Gjesteliste</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[color:var(--muted)]">{restricted ? "Ledig." : `Ledig. Sett bord ${selItem.label} på en bestilling i listen.`}</p>
              )}
            </div>
    ) : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Legend theme="dark" />
        <div className="flex flex-wrap gap-2">
          {editing ? (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => { if (confirm("Tilbakestille til forslaget fra tegningen?")) setPlan(DEFAULT_FLOOR_PLAN); }}>
                Tilbakestill
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => { setPlan(initialPlan); setEditing(false); setSelected(null); }}>
                Avbryt
              </Button>
              <Button type="button" size="sm" onClick={() => void save()} disabled={busy}>
                {busy ? "Lagrer…" : "Lagre kart"}
              </Button>
            </>
          ) : (
            <>
              {canEdit && editorHref ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={editorHref}>Rediger bordkart</Link>
                </Button>
              ) : canEdit ? (
                <Button type="button" variant="outline" size="sm" onClick={() => { setEditing(true); setSelected(null); setMsg(null); }}>
                  Rediger kart
                </Button>
              ) : null}
              {restricted ? null : (
                <Button asChild size="sm">
                  <a href={`/print/events/${eventId}/tables/map`} target="_blank" rel="noopener">
                    Skriv ut bordkart
                  </a>
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {msg ? (
        <p className={`rounded-md border px-3 py-2 text-sm ${msg.ok ? "border-[color:var(--outline)]/40 text-[color:var(--muted)]" : "border-red-500/40 text-red-300"}`}>{msg.text}</p>
      ) : null}
      {editing ? (
        <p className="text-xs text-[color:var(--muted)]">
          Dra bordene for å flytte dem. Trykk på et bord for å endre navn, form og størrelse (blå firkant nederst til høyre = endre størrelse). Bordnavnet må være likt det du skriver i «Bord»-feltet i listen.
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          {!editing && plan.floors.length > 1 ? (
            <div className="sticky top-0 z-20 -mx-1 flex gap-1.5 overflow-x-auto bg-[color:var(--background)]/90 px-1 py-2 backdrop-blur" role="tablist" aria-label="Etasjer">
              {plan.floors.map((f, i) => {
                const st = floorStats[i]!;
                return (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={floorView === f.id}
                    onClick={() => {
                      setFloorView(f.id);
                      setSelected(null);
                    }}
                    className={`shrink-0 rounded-full border px-3.5 py-2 text-sm ${floorView === f.id ? "border-[color:var(--accent)] bg-[color:var(--accent)]/15 font-semibold text-foreground" : "border-[color:var(--outline)]/40 text-[color:var(--muted)]"}`}
                  >
                    {f.name}
                    {st.booked ? <span className="ml-1.5 text-xs tabular-nums text-[color:var(--muted)]">{st.inside}/{st.pax}</span> : null}
                  </button>
                );
              })}
              <button
                type="button"
                role="tab"
                aria-selected={floorView === "all"}
                onClick={() => setFloorView("all")}
                className={`shrink-0 rounded-full border px-3.5 py-2 text-sm ${floorView === "all" ? "border-[color:var(--accent)] bg-[color:var(--accent)]/15 font-semibold text-foreground" : "border-[color:var(--outline)]/40 text-[color:var(--muted)]"}`}
              >
                Alle
              </button>
            </div>
          ) : null}
          {visibleFloors.map((floor) => (
            <section key={floor.id} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                {editing ? (
                  <Input
                    value={floor.name}
                    onChange={(e) => setPlan((p) => ({ ...p, floors: p.floors.map((f) => (f.id === floor.id ? { ...f, name: e.target.value.slice(0, 60) } : f)) }))}
                    className="h-9 min-h-9 max-w-xs font-semibold"
                    aria-label="Navn på etasje"
                  />
                ) : (
                  <h2 className="font-display text-lg font-semibold">{floor.name}</h2>
                )}
                {editing ? (
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => addItem(floor.id, "table")}>+ Bord</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => addItem(floor.id, "decor")}>+ Bar/scene/annet</Button>
                  </div>
                ) : null}
              </div>
              <FloorSvg
                floor={floor}
                info={info}
                theme="dark"
                editing={editing}
                selectedId={selected?.floorId === floor.id ? selected.id : null}
                onSelect={(item) => setSelected(item ? { floorId: floor.id, id: item.id } : null)}
                onChangeItem={(item) => updateItem(floor.id, item)}
              />
            </section>
          ))}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          {editing && selItem && selFloor ? (
            <div className="space-y-3 rounded-lg border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-4">
              <h3 className="font-semibold">{selItem.type === "table" ? "Bord" : "Element"}</h3>
              <label className="block text-sm">
                {selItem.type === "table" ? "Bordnavn / nummer" : "Tekst"}
                <Input value={selItem.label} maxLength={40} onChange={(e) => updateItem(selFloor.id, { ...selItem, label: e.target.value })} className="mt-1" />
              </label>
              {selItem.type === "table" ? (
                <>
                  <label className="block text-sm">
                    Form
                    <select className="mt-1 h-10 w-full rounded-md border border-[color:var(--outline)]/50 bg-[color:var(--surface-high)] px-2" value={selItem.shape} onChange={(e) => updateItem(selFloor.id, { ...selItem, shape: e.target.value as FloorItem["shape"] })}>
                      <option value="booth">Sofa / bås</option>
                      <option value="rect">Firkantet bord</option>
                      <option value="round">Rundt bord</option>
                    </select>
                  </label>
                  <label className="block text-sm">
                    Plasser
                    <Input type="number" min={0} max={100} value={selItem.seats ?? 0} onChange={(e) => updateItem(selFloor.id, { ...selItem, seats: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} className="mt-1" />
                  </label>
                </>
              ) : (
                <label className="block text-sm">
                  Type
                  <select className="mt-1 h-10 w-full rounded-md border border-[color:var(--outline)]/50 bg-[color:var(--surface-high)] px-2" value={selItem.decor ?? "annet"} onChange={(e) => { const decor = e.target.value as NonNullable<FloorItem["decor"]>; updateItem(selFloor.id, { ...selItem, decor, label: DECOR_LABEL[decor] }); }}>
                    {DECOR_KINDS.map((k) => (
                      <option key={k} value={k}>{DECOR_LABEL[k]}</option>
                    ))}
                  </select>
                </label>
              )}
              <div className="grid grid-cols-2 gap-2 text-sm">
                <label>Bredde<Input type="number" min={40} value={selItem.w} onChange={(e) => updateItem(selFloor.id, { ...selItem, w: Math.max(40, Math.min(selFloor.width, Number(e.target.value) || 40)) })} className="mt-1" /></label>
                <label>Høyde<Input type="number" min={40} value={selItem.h} onChange={(e) => updateItem(selFloor.id, { ...selItem, h: Math.max(40, Math.min(selFloor.height, Number(e.target.value) || 40)) })} className="mt-1" /></label>
              </div>
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => { const copy = { ...selItem, id: uid(), x: Math.min(selFloor.width - selItem.w, selItem.x + 30), y: Math.min(selFloor.height - selItem.h, selItem.y + 30), label: selItem.type === "table" ? `${selItem.label}b` : selItem.label }; setPlan((p) => ({ ...p, floors: p.floors.map((f) => (f.id === selFloor.id ? { ...f, items: [...f.items, copy] } : f)) })); setSelected({ floorId: selFloor.id, id: copy.id }); }}>
                  Dupliser
                </Button>
                <Button type="button" size="sm" variant="outline" className="text-red-300" onClick={() => removeItem(selFloor.id, selItem.id)}>
                  Slett
                </Button>
              </div>
            </div>
          ) : null}

          {tableDetails ? <div className="hidden lg:block">{tableDetails}</div> : null}

          {!editing && canEdit && !restricted ? (
            <SeatsPanel
              plan={plan}
              info={info}
              busy={busy}
              onChange={(floorId, item) => updateItem(floorId, item)}
              onSave={() => void save()}
              dirty={JSON.stringify(plan) !== JSON.stringify(initialPlan)}
            />
          ) : null}

          {!editing ? (
            <div className="space-y-2 rounded-lg border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-4 text-sm">
              <div className="flex justify-between"><span className="text-[color:var(--muted)]">Bord booket</span><span className="font-semibold tabular-nums">{info.size}</span></div>
              <div className="flex justify-between"><span className="text-[color:var(--muted)]">Personer på bord</span><span className="font-semibold tabular-nums">{[...info.values()].reduce((s, v) => s + v.pax, 0)}</span></div>
              <div className="flex justify-between"><span className="text-[color:var(--muted)]">Inne</span><span className="font-semibold tabular-nums">{[...info.values()].reduce((s, v) => s + v.checkedIn, 0)}</span></div>
              <div className="flex justify-between"><span className="text-[color:var(--muted)]">Bestillinger uten bord</span><span className="font-semibold tabular-nums">{unassigned.length}</span></div>
              {offMap.length > 0 && !restricted ? (
                <div className="pt-2 text-xs text-amber-300">
                  Ikke på kartet: {offMap.map(([, v]) => `«${v.bookings[0]?.tableLabel}»`).join(", ")}. Gi et bord samme navn i «Rediger kart», eller rett bordet i listen.
                </div>
              ) : null}
              <p className="pt-1 text-xs text-[color:var(--muted)]">Oppdateres automatisk hvert 30. sekund.</p>
            </div>
          ) : null}
        </aside>
      </div>

      {/* Phone: small info card when a table is tapped */}
      {tableDetails ? (
        <div className="fixed inset-x-0 bottom-0 z-50 lg:hidden" role="dialog" aria-label="Bordinfo">
          <button type="button" aria-label="Lukk" className="fixed inset-0 -z-10 bg-black/40" onClick={() => setSelected(null)} />
          <div className="relative max-h-[60vh] overflow-y-auto rounded-t-2xl border-t border-[color:var(--outline)]/40 bg-[color:var(--surface-container)] p-1 pb-[max(env(safe-area-inset-bottom),0.5rem)] shadow-2xl">
            <div className="mx-auto my-1.5 h-1 w-10 rounded-full bg-[color:var(--outline)]/60" />
            <button type="button" onClick={() => setSelected(null)} className="absolute right-3 top-2.5 rounded-md px-2 py-1 text-lg text-[color:var(--muted)]" aria-label="Lukk">
              ✕
            </button>
            {tableDetails}
          </div>
        </div>
      ) : null}
    </div>
  );
}
