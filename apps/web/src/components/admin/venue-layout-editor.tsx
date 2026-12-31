"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  DECOR_KINDS,
  DEFAULT_FLOOR_PLAN,
  normalizeLabel,
  planProblem,
  type Floor,
  type FloorItem,
  type FloorPlan,
} from "@/lib/tables/floor-plan";

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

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

const DECOR_SIZE: Record<(typeof DECOR_KINDS)[number], [number, number]> = {
  bar: [320, 80],
  scene: [360, 140],
  dj: [180, 100],
  trapp: [120, 160],
  inngang: [160, 40],
  dansegulv: [360, 300],
  vegg: [400, 20],
  annet: [160, 100],
};

type TablePreset = { key: string; label: string; shape: FloorItem["shape"]; seats: number; w: number; h: number };
const TABLE_PRESETS: TablePreset[] = [
  { key: "round2", label: "Rundt · 2", shape: "round", seats: 2, w: 80, h: 80 },
  { key: "round4", label: "Rundt · 4", shape: "round", seats: 4, w: 110, h: 110 },
  { key: "round8", label: "Rundt · 8", shape: "round", seats: 8, w: 150, h: 150 },
  { key: "rect4", label: "Firkant · 4", shape: "rect", seats: 4, w: 140, h: 90 },
  { key: "rect6", label: "Firkant · 6", shape: "rect", seats: 6, w: 190, h: 100 },
  { key: "booth6", label: "Sofa · 6", shape: "booth", seats: 6, w: 180, h: 150 },
  { key: "booth10", label: "Sofa · 10", shape: "booth", seats: 10, w: 260, h: 180 },
  { key: "booth20", label: "Lounge · 20", shape: "booth", seats: 20, w: 320, h: 220 },
];

const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/* ------------------------------------------------------------------ */
/* History (undo / redo)                                               */
/* ------------------------------------------------------------------ */

type Hist = { past: FloorPlan[]; present: FloorPlan; future: FloorPlan[] };

function useHistory(initial: FloorPlan) {
  const [hist, setHist] = useState<Hist>({ past: [], present: initial, future: [] });

  /** Record current state, then apply the change (one undo step). */
  const commit = useCallback((next: FloorPlan | ((p: FloorPlan) => FloorPlan)) => {
    setHist((h) => {
      const value = typeof next === "function" ? next(h.present) : next;
      if (value === h.present) return h;
      return { past: [...h.past.slice(-99), h.present], present: value, future: [] };
    });
  }, []);
  /** Live update without a new undo step (used while dragging). */
  const live = useCallback((next: (p: FloorPlan) => FloorPlan) => {
    setHist((h) => ({ ...h, present: next(h.present) }));
  }, []);
  /** Start of a drag: snapshot for undo. */
  const snapshot = useCallback(() => {
    setHist((h) => ({ past: [...h.past.slice(-99), h.present], present: h.present, future: [] }));
  }, []);
  const undo = useCallback(() => {
    setHist((h) => {
      const prev = h.past[h.past.length - 1];
      if (!prev) return h;
      return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] };
    });
  }, []);
  const redo = useCallback(() => {
    setHist((h) => {
      const [next, ...rest] = h.future;
      if (!next) return h;
      return { past: [...h.past, h.present], present: next, future: rest };
    });
  }, []);

  return {
    plan: hist.present,
    commit,
    live,
    snapshot,
    undo,
    redo,
    canUndo: hist.past.length > 0,
    canRedo: hist.future.length > 0,
  };
}

/* ------------------------------------------------------------------ */
/* Canvas                                                              */
/* ------------------------------------------------------------------ */

function ItemShape({ item, selected, duplicate }: { item: FloorItem; selected: boolean; duplicate: boolean }) {
  const { w, h } = item;
  const stroke = duplicate ? "#ef4444" : selected ? "#60a5fa" : item.type === "decor" ? "#6b6290" : "#a78bfa";
  const sw = selected ? 5 : 3;
  if (item.type === "decor") {
    return (
      <rect
        width={w}
        height={h}
        rx={8}
        fill="rgba(255,255,255,0.04)"
        stroke={stroke}
        strokeWidth={sw}
        strokeDasharray={selected ? undefined : "10 8"}
      />
    );
  }
  const fill = "rgba(139,92,246,0.16)";
  if (item.shape === "round") {
    return <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={fill} stroke={stroke} strokeWidth={sw} />;
  }
  if (item.shape === "booth") {
    const s = Math.max(8, Math.min(w, h) * 0.08);
    return (
      <g>
        <rect width={w} height={h} rx={14} fill={fill} stroke={stroke} strokeWidth={sw} />
        <path
          d={`M ${s / 2} ${h - 4} L ${s / 2} ${s / 2} L ${w - s / 2} ${s / 2} L ${w - s / 2} ${h - 4}`}
          fill="none"
          stroke={stroke}
          strokeOpacity={0.5}
          strokeWidth={s}
          strokeLinejoin="round"
        />
      </g>
    );
  }
  return <rect width={w} height={h} rx={10} fill={fill} stroke={stroke} strokeWidth={sw} />;
}

type Drag =
  | { mode: "move"; id: string; dx: number; dy: number }
  | { mode: "resize"; id: string; ox: number; oy: number }
  | null;

function EditorCanvas({
  floor,
  selectedId,
  dupes,
  zoom,
  grid,
  onSelect,
  onDragStart,
  onLive,
}: {
  floor: Floor;
  selectedId: string | null;
  dupes: Set<string>;
  zoom: number;
  grid: boolean;
  onSelect: (id: string | null) => void;
  onDragStart: () => void;
  onLive: (fn: (f: Floor) => Floor) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag>(null);
  const step = grid ? 10 : 1;
  const snap = (v: number) => Math.round(v / step) * step;

  const pt = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const p = svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const r = p.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: r.x, y: r.y };
  };

  const begin = (e: React.PointerEvent, item: FloorItem, mode: "move" | "resize") => {
    e.stopPropagation();
    e.preventDefault();
    // Leave text fields so keyboard shortcuts (R, arrows, Delete) act on the item
    (document.activeElement as HTMLElement | null)?.blur?.();
    svgRef.current?.setPointerCapture(e.pointerId);
    const p = pt(e);
    onSelect(item.id);
    onDragStart();
    drag.current =
      mode === "move"
        ? { mode, id: item.id, dx: p.x - item.x, dy: p.y - item.y }
        : { mode, id: item.id, ox: item.x, oy: item.y };
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = pt(e);
    onLive((f) => ({
      ...f,
      items: f.items.map((it) => {
        if (it.id !== d.id) return it;
        if (d.mode === "move") {
          return {
            ...it,
            x: clamp(snap(p.x - d.dx), 0, f.width - it.w),
            y: clamp(snap(p.y - d.dy), 0, f.height - it.h),
          };
        }
        return {
          ...it,
          w: clamp(snap(p.x - d.ox), 20, f.width - it.x),
          h: clamp(snap(p.y - d.oy), 20, f.height - it.y),
        };
      }),
    }));
  };

  const end = () => {
    drag.current = null;
  };

  const font = Math.max(16, Math.min(floor.width, floor.height) * 0.024);

  return (
    <div className="overflow-auto rounded-xl border border-[color:var(--outline)]/40 bg-[#0b0913]" style={{ maxHeight: "75vh" }}>
      <svg
        ref={svgRef}
        viewBox={`-20 -20 ${floor.width + 40} ${floor.height + 40}`}
        style={{ width: `${zoom * 100}%`, minWidth: zoom >= 1 ? `${zoom * 100}%` : undefined }}
        className="block h-auto touch-none select-none"
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerDown={() => onSelect(null)}
        role="application"
        aria-label={`Editor for ${floor.name}`}
      >
        <defs>
          <pattern id={`grid-${floor.id}`} width={50} height={50} patternUnits="userSpaceOnUse">
            <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#2c2540" strokeWidth={1} />
          </pattern>
        </defs>
        <rect x={0} y={0} width={floor.width} height={floor.height} rx={12} fill="#141022" stroke="#4b4266" strokeWidth={3} />
        {grid ? <rect x={0} y={0} width={floor.width} height={floor.height} fill={`url(#grid-${floor.id})`} /> : null}

        {floor.items
          .slice()
          .sort((a, b) => (a.type === b.type ? 0 : a.type === "decor" ? -1 : 1))
          .map((item) => {
            const selected = item.id === selectedId;
            const dupe = item.type === "table" && dupes.has(normalizeLabel(item.label));
            const big = Math.min(font * 1.4, item.h * 0.36, (item.w * 1.6) / Math.max(2, item.label.length || 1));
            const small = Math.min(font * 0.8, item.h * 0.2, item.w * 0.16);
            const label = item.label || (item.type === "decor" && item.decor ? DECOR_LABEL[item.decor] : "?");
            return (
              <g
                key={item.id}
                transform={`translate(${item.x} ${item.y}) rotate(${item.rotation || 0} ${item.w / 2} ${item.h / 2})`}
                onPointerDown={(e) => begin(e, item, "move")}
                style={{ cursor: "move" }}
              >
                <ItemShape item={item} selected={selected} duplicate={dupe} />
                <g style={{ pointerEvents: "none" }} transform={`rotate(${-(item.rotation || 0)} ${item.w / 2} ${item.h / 2})`}>
                  <text
                    x={item.w / 2}
                    y={item.type === "table" && item.seats ? item.h / 2 - small * 0.45 : item.h / 2}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={item.type === "table" ? big : font * 0.8}
                    fontWeight={item.type === "table" ? 800 : 500}
                    fill={item.type === "table" ? "#f4f1ff" : "#b7aed6"}
                  >
                    {label}
                  </text>
                  {item.type === "table" && item.seats ? (
                    <text x={item.w / 2} y={item.h / 2 + big * 0.55} textAnchor="middle" dominantBaseline="central" fontSize={small} fill="#b7aed6">
                      {item.seats} pl.
                    </text>
                  ) : null}
                </g>
                {selected ? (
                  <rect
                    x={item.w - 14}
                    y={item.h - 14}
                    width={28}
                    height={28}
                    rx={6}
                    fill="#60a5fa"
                    stroke="#0b0913"
                    strokeWidth={3}
                    style={{ cursor: "nwse-resize" }}
                    onPointerDown={(e) => begin(e, item, "resize")}
                  />
                ) : null}
              </g>
            );
          })}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Editor                                                              */
/* ------------------------------------------------------------------ */

export function VenueLayoutEditor({
  organizationId,
  organizationName,
  venueName,
  initialPlan,
  saved,
  backHref,
}: {
  organizationId: string;
  organizationName: string;
  venueName: string;
  initialPlan: FloorPlan;
  saved: boolean;
  backHref: string;
}) {
  const h = useHistory(initialPlan);
  const plan = h.plan;
  const [floorIdx, setFloorIdx] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [grid, setGrid] = useState(true);
  const [savedPlan, setSavedPlan] = useState<FloorPlan | null>(saved ? initialPlan : null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(
    saved ? null : { ok: true, text: "Ikke lagret ennå – dette er et utgangspunkt. Lag eller juster bordene og trykk «Lagre»." }
  );
  const [decorKind, setDecorKind] = useState<(typeof DECOR_KINDS)[number]>("bar");

  const floor = plan.floors[Math.min(floorIdx, plan.floors.length - 1)]!;
  const selected = floor.items.find((i) => i.id === selectedId) ?? null;
  const dirty = JSON.stringify(plan) !== JSON.stringify(savedPlan);
  const problem = planProblem(plan);

  const dupes = useMemo(() => {
    const labels = plan.floors.flatMap((f) => f.items.filter((i) => i.type === "table").map((i) => normalizeLabel(i.label)));
    return new Set(labels.filter((l, i) => l && labels.indexOf(l) !== i));
  }, [plan]);

  const stats = useMemo(() => {
    const perFloor = plan.floors.map((f) => {
      const t = f.items.filter((i) => i.type === "table");
      return { id: f.id, tables: t.length, seats: t.reduce((s, x) => s + (x.seats ?? 0), 0) };
    });
    return {
      perFloor,
      tables: perFloor.reduce((s, f) => s + f.tables, 0),
      seats: perFloor.reduce((s, f) => s + f.seats, 0),
    };
  }, [plan]);

  /* ---------- mutations ---------- */
  const updateFloor = (fn: (f: Floor) => Floor) =>
    h.commit((p) => ({ ...p, floors: p.floors.map((f) => (f.id === floor.id ? fn(f) : f)) }));
  const liveFloor = (fn: (f: Floor) => Floor) =>
    h.live((p) => ({ ...p, floors: p.floors.map((f) => (f.id === floor.id ? fn(f) : f)) }));
  const updateItem = (id: string, patch: Partial<FloorItem>) =>
    updateFloor((f) => ({ ...f, items: f.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));

  const nextTableNumber = () => {
    const nums = plan.floors
      .flatMap((f) => f.items.filter((i) => i.type === "table").map((i) => Number(i.label)))
      .filter((n) => Number.isFinite(n));
    return String((nums.length ? Math.max(...nums) : 0) + 1);
  };

  /** Place new items in the middle of the visible floor, nudged so they don't stack. */
  const placeAt = (w: number, hgt: number) => {
    const n = floor.items.length % 8;
    return {
      x: clamp(Math.round((floor.width - w) / 2 / 10) * 10 + n * 20, 0, floor.width - w),
      y: clamp(Math.round((floor.height - hgt) / 2 / 10) * 10 + n * 20, 0, floor.height - hgt),
    };
  };

  const addTable = (p: TablePreset) => {
    const pos = placeAt(p.w, p.h);
    const item: FloorItem = { id: uid(), type: "table", label: nextTableNumber(), shape: p.shape, seats: p.seats, w: p.w, h: p.h, rotation: 0, ...pos };
    updateFloor((f) => ({ ...f, items: [...f.items, item] }));
    setSelectedId(item.id);
  };
  const addDecor = () => {
    const [w, hh] = DECOR_SIZE[decorKind];
    const pos = placeAt(w, hh);
    const item: FloorItem = { id: uid(), type: "decor", decor: decorKind, label: DECOR_LABEL[decorKind], shape: "rect", w, h: hh, rotation: 0, ...pos };
    updateFloor((f) => ({ ...f, items: [...f.items, item] }));
    setSelectedId(item.id);
  };
  const duplicate = () => {
    if (!selected) return;
    const copy: FloorItem = {
      ...selected,
      id: uid(),
      x: clamp(selected.x + 30, 0, floor.width - selected.w),
      y: clamp(selected.y + 30, 0, floor.height - selected.h),
      label: selected.type === "table" ? (/^\d+$/.test(selected.label) ? nextTableNumber() : `${selected.label} b`) : selected.label,
    };
    updateFloor((f) => ({ ...f, items: [...f.items, copy] }));
    setSelectedId(copy.id);
  };
  const remove = () => {
    if (!selected) return;
    updateFloor((f) => ({ ...f, items: f.items.filter((i) => i.id !== selected.id) }));
    setSelectedId(null);
  };
  const rotate = (deg = 90) => {
    if (!selected) return;
    let r = ((selected.rotation || 0) + deg) % 360;
    if (r > 180) r -= 360;
    if (r <= -180) r += 360;
    updateItem(selected.id, { rotation: r });
  };
  const nudge = (dx: number, dy: number) => {
    if (!selected) return;
    updateItem(selected.id, {
      x: clamp(selected.x + dx, 0, floor.width - selected.w),
      y: clamp(selected.y + dy, 0, floor.height - selected.h),
    });
  };

  const addFloor = () => {
    const f: Floor = { id: uid(), name: `Etasje ${plan.floors.length + 1}`, width: 1000, height: 700, items: [] };
    h.commit((p) => ({ ...p, floors: [...p.floors, f] }));
    setFloorIdx(plan.floors.length);
    setSelectedId(null);
  };
  const removeFloor = () => {
    if (plan.floors.length <= 1) return;
    if (!confirm(`Slette «${floor.name}» med ${floor.items.length} elementer?`)) return;
    h.commit((p) => ({ ...p, floors: p.floors.filter((f) => f.id !== floor.id) }));
    setFloorIdx(Math.max(0, floorIdx - 1));
    setSelectedId(null);
  };
  const moveFloor = (dir: -1 | 1) => {
    const to = floorIdx + dir;
    if (to < 0 || to >= plan.floors.length) return;
    h.commit((p) => {
      const floors = [...p.floors];
      [floors[floorIdx], floors[to]] = [floors[to]!, floors[floorIdx]!];
      return { ...p, floors };
    });
    setFloorIdx(to);
  };

  /* ---------- save ---------- */
  async function save() {
    if (problem) {
      setMsg({ ok: false, text: problem });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/venues/layout", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, venueName, plan }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (!res.ok) {
        setMsg({ ok: false, text: data.error?.message ?? "Kunne ikke lagre" });
        return;
      }
      setSavedPlan(plan);
      setMsg({ ok: true, text: `Lagret. Gjelder alle arrangementer på ${venueName || "standardlokalet"}.` });
    } catch {
      setMsg({ ok: false, text: "Ingen nett – prøv igjen" });
    } finally {
      setBusy(false);
    }
  }

  /* ---------- keyboard ---------- */
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  const onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void save();
      return;
    }
    if (typing) return;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) h.redo();
      else h.undo();
      return;
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      h.redo();
      return;
    }
    if (mod && e.key.toLowerCase() === "d") {
      e.preventDefault();
      duplicate();
      return;
    }
    if (!selected) return;
    const stepSize = e.shiftKey ? 50 : e.altKey ? 1 : 10;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      remove();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      nudge(-stepSize, 0);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      nudge(stepSize, 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      nudge(0, -stepSize);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      nudge(0, stepSize);
    } else if (e.key.toLowerCase() === "r") {
      e.preventDefault();
      rotate(e.shiftKey ? -90 : 90);
    } else if (e.key === "Escape") {
      setSelectedId(null);
    }
  };
  useEffect(() => {
    keyRef.current = onKeyDown;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, [dirty]);

  const toolBtn =
    "inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[color:var(--outline)]/45 bg-[color:var(--surface-high)] px-2.5 text-sm text-foreground hover:border-[color:var(--accent-3)] disabled:opacity-40";

  /* ---------- render ---------- */
  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={backHref} className="text-xs text-[color:var(--muted)] hover:text-foreground">
            ← Tilbake
          </Link>
          <h1 className="font-display text-2xl font-semibold">{venueName || "Standardlokale"}</h1>
          <p className="text-sm text-[color:var(--muted)]">
            {organizationName} · {stats.tables} bord · {stats.seats} plasser · {plan.floors.length}{" "}
            {plan.floors.length === 1 ? "etasje" : "etasjer"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={cn("text-xs", dirty ? "text-amber-300" : "text-emerald-300")}>
            {dirty ? "Ulagrede endringer" : "Lagret"}
          </span>
          <Button type="button" onClick={() => void save()} disabled={busy || !dirty}>
            {busy ? "Lagrer…" : "Lagre"}
          </Button>
        </div>
      </div>

      {msg ? (
        <p className={cn("rounded-md border px-3 py-2 text-sm", msg.ok ? "border-[color:var(--outline)]/40 text-[color:var(--muted)]" : "border-red-500/40 text-red-300")}>
          {msg.text}
        </p>
      ) : problem && dirty ? (
        <p className="rounded-md border border-red-500/40 px-3 py-2 text-sm text-red-300">{problem}</p>
      ) : null}

      {/* Floors */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Etasjer">
        {plan.floors.map((f, i) => {
          const s = stats.perFloor[i]!;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={i === floorIdx}
              onClick={() => {
                setFloorIdx(i);
                setSelectedId(null);
              }}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-sm",
                i === floorIdx
                  ? "border-[color:var(--accent)] bg-[color:var(--accent)]/15 font-medium text-foreground"
                  : "border-[color:var(--outline)]/40 text-[color:var(--muted)] hover:text-foreground"
              )}
            >
              {f.name} <span className="text-xs text-[color:var(--muted)]">· {s.tables} bord</span>
            </button>
          );
        })}
        <button type="button" onClick={addFloor} className="rounded-full border border-dashed border-[color:var(--outline)]/60 px-3.5 py-1.5 text-sm text-[color:var(--muted)] hover:text-foreground">
          + Etasje
        </button>
      </div>

      {/* Toolbar */}
      <div className="space-y-2 rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-[color:var(--muted)]">Nytt bord</span>
          {TABLE_PRESETS.map((p) => (
            <button key={p.key} type="button" className={toolBtn} onClick={() => addTable(p)}>
              {p.shape === "round" ? "◯" : p.shape === "booth" ? "⊓" : "▭"} {p.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-[color:var(--muted)]">Element</span>
          <select
            value={decorKind}
            onChange={(e) => setDecorKind(e.target.value as (typeof DECOR_KINDS)[number])}
            className="h-9 rounded-md border border-[color:var(--outline)]/45 bg-[color:var(--surface-high)] px-2 text-sm"
            aria-label="Type element"
          >
            {DECOR_KINDS.map((k) => (
              <option key={k} value={k}>
                {DECOR_LABEL[k]}
              </option>
            ))}
          </select>
          <button type="button" className={toolBtn} onClick={addDecor}>
            + Legg til
          </button>
          <span className="mx-1 h-6 w-px bg-[color:var(--outline)]/40" />
          <button type="button" className={toolBtn} onClick={h.undo} disabled={!h.canUndo} title="Angre (Ctrl+Z)">
            ↶ Angre
          </button>
          <button type="button" className={toolBtn} onClick={h.redo} disabled={!h.canRedo} title="Gjør om (Ctrl+Y)">
            ↷ Gjør om
          </button>
          <span className="mx-1 h-6 w-px bg-[color:var(--outline)]/40" />
          <button type="button" className={toolBtn} onClick={duplicate} disabled={!selected} title="Dupliser (Ctrl+D)">
            ⧉ Dupliser
          </button>
          <button type="button" className={toolBtn} onClick={() => rotate(90)} disabled={!selected} title="Roter 90° (R)">
            ⟳ Roter
          </button>
          <button type="button" className={cn(toolBtn, "text-red-300")} onClick={remove} disabled={!selected} title="Slett (Delete)">
            ✕ Slett
          </button>
          <span className="mx-1 h-6 w-px bg-[color:var(--outline)]/40" />
          <button type="button" className={toolBtn} onClick={() => setZoom((z) => clamp(+(z - 0.25).toFixed(2), 0.5, 3))} title="Zoom ut">
            −
          </button>
          <span className="w-12 text-center text-xs tabular-nums text-[color:var(--muted)]">{Math.round(zoom * 100)}%</span>
          <button type="button" className={toolBtn} onClick={() => setZoom((z) => clamp(+(z + 0.25).toFixed(2), 0.5, 3))} title="Zoom inn">
            +
          </button>
          <button type="button" className={toolBtn} onClick={() => setZoom(1)}>
            Tilpass
          </button>
          <label className="ml-1 inline-flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={grid} onChange={(e) => setGrid(e.target.checked)} />
            Rutenett
          </label>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <EditorCanvas
          floor={floor}
          selectedId={selectedId}
          dupes={dupes}
          zoom={zoom}
          grid={grid}
          onSelect={setSelectedId}
          onDragStart={h.snapshot}
          onLive={liveFloor}
        />

        {/* Properties */}
        <aside className="space-y-4">
          {selected ? (
            <div className="space-y-3 rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-4 text-sm">
              <h2 className="font-semibold">{selected.type === "table" ? "Bord" : "Element"}</h2>
              <label className="block">
                {selected.type === "table" ? "Bordnavn / nummer" : "Tekst"}
                <Input
                  value={selected.label}
                  maxLength={40}
                  onChange={(e) => updateItem(selected.id, { label: e.target.value })}
                  className={cn("mt-1", dupes.has(normalizeLabel(selected.label)) && "border-red-500")}
                />
                {selected.type === "table" && dupes.has(normalizeLabel(selected.label)) ? (
                  <span className="mt-1 block text-xs text-red-300">Navnet er brukt på et annet bord</span>
                ) : null}
              </label>
              {selected.type === "table" ? (
                <div className="grid grid-cols-2 gap-2">
                  <label>
                    Plasser
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      inputMode="numeric"
                      value={selected.seats ?? 0}
                      onChange={(e) => updateItem(selected.id, { seats: clamp(Number(e.target.value) || 0, 0, 100) })}
                      className="mt-1"
                    />
                  </label>
                  <label>
                    Form
                    <select
                      value={selected.shape}
                      onChange={(e) => updateItem(selected.id, { shape: e.target.value as FloorItem["shape"] })}
                      className="mt-1 h-10 w-full rounded-md border border-[color:var(--outline)]/50 bg-[color:var(--surface-high)] px-2"
                    >
                      <option value="booth">Sofa / bås</option>
                      <option value="rect">Firkantet</option>
                      <option value="round">Rundt</option>
                    </select>
                  </label>
                </div>
              ) : (
                <label className="block">
                  Type
                  <select
                    value={selected.decor ?? "annet"}
                    onChange={(e) => {
                      const decor = e.target.value as (typeof DECOR_KINDS)[number];
                      updateItem(selected.id, { decor, label: DECOR_LABEL[decor] });
                    }}
                    className="mt-1 h-10 w-full rounded-md border border-[color:var(--outline)]/50 bg-[color:var(--surface-high)] px-2"
                  >
                    {DECOR_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {DECOR_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["x", "X", 0, floor.width - selected.w],
                    ["y", "Y", 0, floor.height - selected.h],
                    ["w", "Bredde", 20, floor.width - selected.x],
                    ["h", "Høyde", 20, floor.height - selected.y],
                  ] as const
                ).map(([key, label, min, max]) => (
                  <label key={key}>
                    {label}
                    <Input
                      type="number"
                      inputMode="numeric"
                      value={selected[key]}
                      onChange={(e) => updateItem(selected.id, { [key]: clamp(Number(e.target.value) || 0, min, max) })}
                      className="mt-1"
                    />
                  </label>
                ))}
              </div>
              <label className="block">
                Rotasjon ({selected.rotation || 0}°)
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={15}
                  value={selected.rotation || 0}
                  onChange={(e) => updateItem(selected.id, { rotation: Number(e.target.value) })}
                  className="mt-1 w-full"
                />
              </label>
              <p className="text-xs text-[color:var(--muted)]">
                Piltaster flytter (Shift = 50, Alt = 1) · R roterer · Ctrl+D dupliserer · Delete sletter
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[color:var(--outline)]/50 p-4 text-sm text-[color:var(--muted)]">
              Trykk på et bord eller element for å endre det. Dra for å flytte, og bruk den blå firkanten for å endre størrelse.
            </div>
          )}

          <div className="space-y-3 rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-4 text-sm">
            <h2 className="font-semibold">Etasje</h2>
            <label className="block">
              Navn
              <Input value={floor.name} maxLength={60} onChange={(e) => updateFloor((f) => ({ ...f, name: e.target.value || f.name }))} className="mt-1" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label>
                Bredde
                <Input
                  type="number"
                  value={floor.width}
                  onChange={(e) => updateFloor((f) => ({ ...f, width: clamp(Number(e.target.value) || 200, 200, 5000) }))}
                  className="mt-1"
                />
              </label>
              <label>
                Høyde
                <Input
                  type="number"
                  value={floor.height}
                  onChange={(e) => updateFloor((f) => ({ ...f, height: clamp(Number(e.target.value) || 200, 200, 5000) }))}
                  className="mt-1"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={toolBtn} onClick={() => moveFloor(-1)} disabled={floorIdx === 0}>
                ← Flytt
              </button>
              <button type="button" className={toolBtn} onClick={() => moveFloor(1)} disabled={floorIdx === plan.floors.length - 1}>
                Flytt →
              </button>
              <button type="button" className={cn(toolBtn, "text-red-300")} onClick={removeFloor} disabled={plan.floors.length <= 1}>
                Slett etasje
              </button>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-[color:var(--outline)]/35 bg-[color:var(--surface-container)] p-4 text-sm">
            <h2 className="font-semibold">Mal</h2>
            <button
              type="button"
              className={toolBtn}
              onClick={() => {
                if (confirm("Erstatte hele kartet med XO-forslaget (3 etasjer)? Du kan angre.")) {
                  h.commit(DEFAULT_FLOOR_PLAN);
                  setFloorIdx(0);
                  setSelectedId(null);
                }
              }}
            >
              Start fra XO-forslaget
            </button>
            <button
              type="button"
              className={toolBtn}
              onClick={() => {
                if (confirm(`Fjerne alt på «${floor.name}»? Du kan angre.`)) {
                  updateFloor((f) => ({ ...f, items: [] }));
                  setSelectedId(null);
                }
              }}
            >
              Tøm etasjen
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
