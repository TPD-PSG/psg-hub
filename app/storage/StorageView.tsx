"use client";

// Storage, stage 1 (9 Dec 2026): the site map of PSG's yard and Unit 2. Click a space to see it; admins
// switch on "Arrange the map" to add spaces, drag them (and the building and planned area) into place,
// turn containers end-on and stack one container on another (two high, the top one a "high unit").
// Bookings (stage 2) and contents (stage 4) fill in the details panel later.
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import StorageTabs from "./StorageTabs";
import {
  DEFAULT_AREAS, footprint, isContainer, KIND_LIST, KINDS, MAP_H, MAP_W, stackProblem, statusOf, tierOf,
  type MapArea, type SpaceRow,
} from "@/lib/storageCore";

export type MapPlan = { id: number; areaId: string; name: string; width: number; height: number; opacity: number; updatedAt: string };
export type StorageData = { spaces: SpaceRow[]; areas: MapArea[]; plans?: MapPlan[]; canEdit: boolean };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp: React.CSSProperties = { width: "100%", padding: "7px 9px", border: "1px solid var(--psg-card-border)", borderRadius: 6, fontSize: 13, color: "#fff", backgroundColor: "rgba(255,255,255,0.04)", boxSizing: "border-box" };
const lbl = "block text-[11px] font-semibold uppercase tracking-wider mb-1";
// Fill, edge and text for each status (as the mock-up); contents (stage 4) add Part later
const TONE: Record<string, { bg: string; edge: string }> = {
  Free: { bg: "#0A1045", edge: "#AEB7E0" },
  Full: { bg: "#1E5C3F", edge: "#7FE0A8" },
  Reserved: { bg: "#5B4A12", edge: "#F2C46B" },
  Pencilled: { bg: "#22307A", edge: "#C9D2F0" },
  "Out of use": { bg: "#3A1420", edge: "#F49AA8" },
  Planned: { bg: "transparent", edge: "#F2C46B" },
};
const pct = (n: number, of: number) => `${(n / of) * 100}%`;

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
  const json = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok) { await alertDialog(json.error ?? "That didn't save. Try again."); return null; }
  return json;
}

export default function StorageView({ initial }: { initial: StorageData }) {
  const [spaces, setSpaces] = useState(initial.spaces);
  const [areas, setAreas] = useState(initial.areas);
  const [plans, setPlans] = useState(initial.plans ?? []);
  const [selId, setSelId] = useState<number | null>(initial.spaces[0]?.id ?? null);
  const [areaSel, setAreaSel] = useState<string | null>(null);
  const [arranging, setArranging] = useState(false);
  const [busy, setBusy] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: "space" | "area" | "resize"; id: string | number; dx: number; dy: number; moved: boolean } | null>(null);
  const canEdit = initial.canEdit;

  const sel = spaces.find(s => s.id === selId) ?? null;
  const topOf = (id: number) => spaces.find(s => s.stackedOnId === id) ?? null;
  // Stacks draw as one group from the bottom container; the top one isn't drawn on its own
  const grounds = spaces.filter(s => !s.stackedOnId);

  const counts = useMemo(() => {
    const real = spaces.filter(s => !s.planned);
    const inside = real.filter(s => KINDS[s.kind as keyof typeof KINDS]?.inside);
    return {
      total: real.length, containers: real.length - inside.length, inside: inside.length,
      free: real.filter(s => !s.outOfUse && (!s.booking || s.booking.state === "Pencilled")),
      full: real.filter(s => s.booking?.state === "Full").length, reserved: real.filter(s => s.booking?.state === "Reserved").length, outOfUse: real.filter(s => s.outOfUse).length,
      planned: spaces.filter(s => s.planned).length, stacks: spaces.filter(s => s.stackedOnId).length,
    };
  }, [spaces]);

  // ── Map coordinates ────────────────────────────────────────────────────────────────────────────
  const toMap = (e: React.PointerEvent) => {
    const r = mapRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * MAP_W, y: ((e.clientY - r.top) / r.height) * MAP_H };
  };
  const startDrag = (e: React.PointerEvent, kind: "space" | "area" | "resize", id: string | number, x: number, y: number) => {
    if (!arranging) return;
    e.preventDefault(); e.stopPropagation();
    const p = toMap(e);
    drag.current = { kind, id, dx: p.x - x, dy: p.y - y, moved: false };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toMap(e);
    d.moved = true;
    if (d.kind === "space") {
      const me = spaces.find(s => s.id === d.id)!;
      const { w, h } = footprint(me);
      const x = Math.round(Math.min(Math.max(0, p.x - d.dx), MAP_W - w));
      const y = Math.round(Math.min(Math.max(0, p.y - d.dy), MAP_H - h));
      setSpaces(ss => ss.map(s => (s.id === me.id || s.stackedOnId === me.id ? { ...s, x, y } : s)));
    } else if (d.kind === "area") {
      setAreas(as => as.map(a => (a.id === d.id ? { ...a, x: Math.round(Math.min(Math.max(0, p.x - d.dx), MAP_W - a.w)), y: Math.round(Math.min(Math.max(0, p.y - d.dy), MAP_H - a.h)) } : a)));
    } else {
      setAreas(as => as.map(a => (a.id === d.id ? { ...a, w: Math.round(Math.min(Math.max(20, p.x - a.x), MAP_W - a.x)), h: Math.round(Math.min(Math.max(a.kind === "fence" ? 2 : 20, p.y - a.y), MAP_H - a.y)) } : a)));
    }
  };
  const endDrag = async () => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    if (d.kind === "space") {
      const me = spaces.find(s => s.id === d.id);
      if (me) await saveSpace(me.id, { x: me.x, y: me.y });
    } else {
      await saveAreas(areas);
    }
  };

  // ── Saving ──────────────────────────────────────────────────────────────────────────────────
  async function saveSpace(id: number, body: Record<string, unknown>) {
    setBusy(true);
    const json = await send(`/api/storage/spaces/${id}`, "PATCH", body);
    setBusy(false);
    if (json?.spaces) setSpaces(json.spaces);
    else { const fresh = await fetch("/api/storage/spaces").then(r => r.json()).catch(() => null); if (fresh?.spaces) setSpaces(fresh.spaces); }
    return !!json;
  }
  // Put the building, yard, road, parking and planned area back to the site layout (spaces stay where they are)
  async function applySiteLayout() {
    if (!(await confirmDialog("Lay the map's areas out like the site: yard at the top, access road, parking, Unit 2 as a full-width strip and the rear yard behind it, with the planned plots on the right. Areas you've added or renamed go back to these. Spaces don't move, so drag them into place afterwards.", { confirmLabel: "Use the site layout" }))) return;
    await saveAreas(DEFAULT_AREAS.map(a => ({ ...a })));
  }

  async function saveAreas(next: MapArea[]) {
    const json = await send("/api/storage/areas", "PUT", { areas: next });
    if (json?.areas) setAreas(json.areas);
  }
  // Map areas (14 Dec 2026): add, change kind or remove the building, yard, road, parking, fence and planned areas
  async function addArea(kind: MapArea["kind"]) {
    if (areas.length >= 30) { await alertDialog("Thirty areas at most. Remove one first."); return; }
    let n = 1; while (areas.some(x => x.id === `area-${n}`)) n++;
    const id = `area-${n}`;
    const a: MapArea = { id, kind, label: AREA_KIND_LABEL[kind], x: 20, y: 20, w: kind === "fence" ? 200 : 160, h: kind === "fence" ? 2 : 100 };
    await saveAreas([...areas, a]);
    setAreaSel(id); setSelId(null);
  }
  async function removeArea(a: MapArea) {
    const plan = plans.find(p => p.areaId === a.id);
    if (!(await confirmDialog(`Remove ${a.label || "this area"} from the map?${plan ? " Its ground plan picture is deleted too." : ""} Spaces on it stay where they are.`, { danger: true, confirmLabel: "Remove it" }))) return;
    if (plan && !(await send(`/api/storage/plans?areaId=${encodeURIComponent(a.id)}`, "DELETE"))) return;
    setPlans(ps => ps.filter(p => p.areaId !== a.id));
    await saveAreas(areas.filter(x => x.id !== a.id));
    setAreaSel(null);
  }
  async function addSpace(kind: string, planned: boolean) {
    setBusy(true);
    const json = await send("/api/storage/spaces", "POST", { kind, planned });
    setBusy(false);
    if (json?.id) { setSpaces(ss => [...ss, json].sort((a, b) => a.code.localeCompare(b.code))); setSelId(json.id); setAreaSel(null); }
  }
  async function startingYard() {
    setBusy(true);
    const json = await send("/api/storage/spaces", "POST", { startingYard: true });
    setBusy(false);
    if (json?.spaces) { setSpaces(json.spaces); setSelId(json.spaces[0]?.id ?? null); setArranging(true); }
  }
  async function remove(s: SpaceRow) {
    if (!(await confirmDialog(`Remove ${s.code} from the map?`))) return;
    const json = await send(`/api/storage/spaces/${s.id}`, "DELETE");
    if (json?.spaces) { setSpaces(json.spaces); setSelId(null); }
  }
  // Arrow keys nudge the chosen space while arranging (Shift for bigger steps)
  const nudge = (e: React.KeyboardEvent, s: SpaceRow) => {
    if (!arranging) return;
    const step = e.shiftKey ? 20 : 5;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    const base = s.stackedOnId ? spaces.find(o => o.id === s.stackedOnId)! : s;
    void saveSpace(base.id, { x: base.x + d[0], y: base.y + d[1] });
  };

  // ── Drawing ─────────────────────────────────────────────────────────────────────────────────
  const box = (s: SpaceRow, extra: React.CSSProperties, label: string) => {
    const st = statusOf(s);
    const t = TONE[st];
    const chosen = s.id === selId;
    return (
      <button key={s.id} type="button" onClick={e => { e.stopPropagation(); if (!drag.current) { setSelId(s.id); setAreaSel(null); } }}
        onPointerDown={e => { const b = s.stackedOnId ? spaces.find(o => o.id === s.stackedOnId)! : s; startDrag(e, "space", b.id, b.x, b.y); }}
        onKeyDown={e => nudge(e, s)}
        aria-label={`${s.code}, ${KINDS[s.kind as keyof typeof KINDS]?.label ?? s.kind}, ${st}`} aria-pressed={chosen}
        className="nl-focus"
        style={{
          position: "absolute", boxSizing: "border-box", background: t.bg, color: "#fff", fontFamily: "inherit", textAlign: "left",
          border: `1px ${s.planned ? "dashed" : "solid"} ${t.edge}`, borderLeft: `3px solid ${t.edge}`, padding: "0 4px",
          fontSize: 10, fontWeight: 800, overflow: "hidden", whiteSpace: "nowrap", lineHeight: 1.2,
          cursor: arranging ? "move" : "pointer", outline: chosen ? "2px solid #fff" : undefined, outlineOffset: chosen ? 1 : undefined,
          touchAction: arranging ? "none" : undefined, opacity: s.planned ? 0.85 : 1, ...extra,
        }}>
        {label}
      </button>
    );
  };

  const drawSpace = (s: SpaceRow) => {
    const { w, h } = footprint(s);
    const kind = KINDS[s.kind as keyof typeof KINDS];
    const top = topOf(s.id);
    const pos = { left: pct(s.x, MAP_W), top: pct(s.y, MAP_H), width: pct(w, MAP_W), height: pct(h, MAP_H) };
    if (kind?.inside) {
      return box(s, { ...pos, display: "flex", flexDirection: "column", justifyContent: "center", gap: 2, fontSize: 11, padding: "4px 6px", whiteSpace: "normal" }, `${s.code} · ${kind.short}`);
    }
    // "top" and "base" only fit on a 40ft lying flat
    const label = (x: SpaceRow, part?: string) => (w >= 100 && part ? `${x.code} ${part}` : x.code);
    if (!top) return box(s, { ...pos, display: "flex", alignItems: "center" }, label(s));
    // Double stack: the top box drawn just above the bottom one, with a ×2 badge
    const lift = h + 4;
    return (
      <div key={`stack-${s.id}`} style={{ display: "contents" }}>
        {box(top, { left: pct(s.x, MAP_W), top: pct(Math.max(0, s.y - lift), MAP_H), width: pct(w, MAP_W), height: pct(h, MAP_H), display: "flex", alignItems: "center", boxShadow: "3px -3px 0 #000C3B" }, label(top, "top"))}
        {box(s, { ...pos, display: "flex", alignItems: "center" }, label(s, "base"))}
        <span aria-hidden="true" style={{ position: "absolute", left: `calc(${pct(s.x + w, MAP_W)} - 10px)`, top: `calc(${pct(Math.max(0, s.y - lift), MAP_H)} - 10px)`, width: 20, height: 20, borderRadius: "50%", background: "#F2C46B", color: "#000C3B", fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>×2</span>
      </div>
    );
  };

  const drawArea = (a: MapArea) => {
    const chosen = arranging && areaSel === a.id;
    const edge = a.kind === "building" ? "2px solid #C9D2F0" : a.kind === "planned" ? "1px dashed #F2C46B" : a.kind === "fence" ? "none" : "1px solid #22307A";
    return (
      <div key={a.id} onClick={e => e.stopPropagation()} onPointerDown={e => { setAreaSel(a.id); setSelId(null); startDrag(e, "area", a.id, a.x, a.y); }}
        style={{
          position: "absolute", left: pct(a.x, MAP_W), top: pct(a.y, MAP_H), width: pct(a.w, MAP_W), height: pct(a.h, MAP_H), boxSizing: "border-box",
          border: edge, borderTop: a.kind === "fence" ? "2px solid #AEB7E0" : undefined, background: a.kind === "building" ? "#10185A" : "transparent",
          cursor: arranging ? "move" : "default", outline: chosen ? "2px dashed #fff" : undefined, pointerEvents: arranging ? "auto" : "none",
        }}>
        {(() => { const pl = plans.find(x => x.areaId === a.id); return pl ? (
          // eslint-disable-next-line @next/next/no-img-element -- a private plan served by our own route
          <img src={`/api/storage/plans/${pl.id}?v=${encodeURIComponent(pl.updatedAt)}`} alt="" aria-hidden="true" draggable={false}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "fill", opacity: pl.opacity, pointerEvents: "none" }} />
        ) : null; })()}
        <span style={{ position: "absolute", left: 8, top: a.kind === "fence" ? 4 : 6, fontSize: 10, letterSpacing: a.kind === "fence" ? 0 : "0.2em", right: 8, lineHeight: 1.4, textTransform: a.kind === "fence" ? "none" : "uppercase", color: a.kind === "planned" ? "#F2C46B" : a.kind === "building" ? "#C9D2F0" : "#AEB7E0", whiteSpace: a.kind === "fence" ? "nowrap" : "normal", fontWeight: 700 }}>{a.label}</span>
        {chosen && <span onPointerDown={e => startDrag(e, "resize", a.id, a.x + a.w, a.y + a.h)} aria-hidden="true"
          style={{ position: "absolute", right: -6, bottom: -6, width: 12, height: 12, background: "#fff", cursor: "nwse-resize", touchAction: "none" }} />}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">Storage</h1>
          <p className="text-sm m-0" style={muted}>The container yard and inside storage in Unit 2</p>
        </div>
        {canEdit && (
          <button type="button" onClick={() => { setArranging(a => !a); setAreaSel(null); }} aria-pressed={arranging}
            className="px-4 py-2 rounded text-sm font-semibold" style={arranging ? { backgroundColor: "#C9D2F0", color: "#000C3B" } : { border: "1px solid #C9D2F0", color: "#C9D2F0" }}>
            {arranging ? "Done arranging" : "Arrange the map"}
          </button>
        )}
      </div>

      <StorageTabs on="/storage" />

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Tile label="Spaces" value={counts.total} line={`${counts.containers} ${counts.containers === 1 ? "container" : "containers"} · ${counts.inside} inside`} />
        <Tile label="Free now" value={counts.free.length} line={counts.free.length ? counts.free.slice(0, 5).map(s => s.code).join(", ") + (counts.free.length > 5 ? "…" : "") : "Nothing free"} />
        <Tile label="Booked" value={counts.full + counts.reserved} line={`${counts.full} full · ${counts.reserved} reserved`} />
        <Tile label="Planned plots" value={counts.planned} line={counts.outOfUse ? `${counts.outOfUse} out of use` : "Room to grow"} />
      </div>

      <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Site map">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-white m-0">Site map</h2>
          <div className="flex flex-wrap gap-3 text-xs" style={muted}>
            {Object.entries(TONE).map(([k, t]) => (
              <span key={k} className="inline-flex items-center gap-1.5"><span style={{ width: 12, height: 12, background: t.bg, border: `1px ${k === "Planned" ? "dashed" : "solid"} ${t.edge}` }} />{k}</span>
            ))}
            <span className="inline-flex items-center gap-1.5"><span style={{ width: 18, height: 18, borderRadius: "50%", background: "#F2C46B", color: "#000C3B", fontSize: 9, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>×2</span>Double stack: top box drawn above the bottom one</span>
          </div>
        </div>

        {arranging && (
          <div className="flex flex-wrap items-center gap-2 text-xs p-2 rounded" style={{ background: "rgba(201,210,240,0.08)", color: "#C9D2F0" }}>
            <span>Drag spaces, the building and the planned area into place; click an area to rename it, change its kind, put a ground plan behind it or remove it. Arrow keys nudge the chosen space. Add:</span>
            {KIND_LIST.map(k => <button key={k} type="button" disabled={busy} onClick={() => void addSpace(k, false)} className="px-2 py-1 rounded border" style={{ borderColor: "#C9D2F0" }}>+ {KINDS[k].label}</button>)}
            <button type="button" disabled={busy} onClick={() => void addSpace("container40", true)} className="px-2 py-1 rounded border" style={{ borderColor: "#F2C46B", color: "#F2C46B" }}>+ Planned 40ft plot</button>
            <button type="button" disabled={busy} onClick={() => void addSpace("container20", true)} className="px-2 py-1 rounded border" style={{ borderColor: "#F2C46B", color: "#F2C46B" }}>+ Planned 20ft plot</button>
            {(Object.keys(AREA_KIND_LABEL) as MapArea["kind"][]).map(k => <button key={k} type="button" disabled={busy} onClick={() => void addArea(k)} className="px-2 py-1 rounded border" style={{ borderColor: "#AEB7E0", color: "#AEB7E0" }}>+ {AREA_KIND_LABEL[k]}</button>)}
            <button type="button" disabled={busy} onClick={() => void applySiteLayout()} className="px-2 py-1 rounded border" style={{ borderColor: "#C9D2F0" }}>Use the site layout</button>
          </div>
        )}

        <div className="flex flex-wrap gap-4 items-stretch">
          <div className="min-w-0" style={{ flex: "999 1 620px", overflowX: "auto" }}>
            <div ref={mapRef} role="group" aria-label="Site plan" onPointerMove={onMove} onPointerUp={() => void endDrag()} onPointerCancel={() => void endDrag()}
              onClick={() => arranging && setAreaSel(null)}
              style={{ position: "relative", minWidth: 620, width: "100%", aspectRatio: `${MAP_W} / ${MAP_H}`, background: "#0B1240", border: "1px solid #22307A", overflow: "hidden", userSelect: "none" }}>
              <div aria-hidden="true" style={{ position: "absolute", inset: 0, backgroundImage: "linear-gradient(#141C55 1px, transparent 1px), linear-gradient(90deg, #141C55 1px, transparent 1px)", backgroundSize: "2% 3.2258%" }} />
              {areas.map(drawArea)}
              {grounds.map(drawSpace)}
              {spaces.length === 0 && !arranging && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center p-6">
                  <span className="font-bold text-white">No spaces on the map yet</span>
                  {canEdit ? (
                    <>
                      <span className="text-sm" style={muted}>Start with the 7 containers in the yard (4 × 20ft, 3 × 40ft) and drag them into their real places, then add Unit 2&apos;s bays, racking and cages.</span>
                      <button type="button" disabled={busy} onClick={() => void startingYard()} className="px-4 py-2 rounded font-semibold text-sm" style={{ backgroundColor: "#C9D2F0", color: "#000C3B" }}>Put the 7 containers on the map</button>
                    </>
                  ) : <span className="text-sm" style={muted}>An admin sets the map up.</span>}
                </div>
              )}
            </div>
          </div>

          <aside className="rounded border p-4 flex flex-col gap-3" style={{ flex: "1 1 240px", minWidth: 240, background: "#070B33", borderColor: "#22307A" }} aria-live="polite">
            {arranging && areaSel ? <AreaPanel key={areaSel} area={areas.find(a => a.id === areaSel)!} plan={plans.find(p => p.areaId === areaSel) ?? null}
                onPlan={(areaId, p) => setPlans(ps => [...ps.filter(x => x.areaId !== areaId), ...(p ? [p] : [])])}
                onSave={a => void saveAreas(areas.map(x => (x.id === a.id ? a : x)))} onRemove={() => void removeArea(areas.find(a => a.id === areaSel)!)} />
              : sel ? <SpacePanel key={sel.id} s={sel} spaces={spaces} canEdit={canEdit} busy={busy} onSave={b => saveSpace(sel.id, b)} onRemove={() => void remove(sel)} onPick={setSelId} />
              : <span className="text-sm" style={muted}>{spaces.length ? "Click any space to see it." : "Spaces show here once they're on the map."}</span>}
          </aside>
        </div>
        <p className="text-xs m-0" style={muted}>Bookings, deposits and what&apos;s stored in each space come next; for now the map shows where every space is.</p>
      </section>
    </div>
  );
}

function Tile({ label, value, line }: { label: string; value: React.ReactNode; line: string }) {
  return (
    <div className="rounded-lg border p-4 flex flex-col gap-1 min-w-0" style={card}>
      <span className="text-[11px] font-semibold uppercase tracking-wider" style={muted}>{label}</span>
      <span className="text-2xl font-extrabold text-white">{value}</span>
      <span className="text-xs truncate" style={muted}>{line}</span>
    </div>
  );
}

function SpacePanel({ s, spaces, canEdit, busy, onSave, onRemove, onPick }: {
  s: SpaceRow; spaces: SpaceRow[]; canEdit: boolean; busy: boolean; onSave: (b: Record<string, unknown>) => Promise<boolean>; onRemove: () => void; onPick: (id: number) => void;
}) {
  const kind = KINDS[s.kind as keyof typeof KINDS];
  const tier = tierOf(s, spaces);
  const st = statusOf(s);
  const below = s.stackedOnId ? spaces.find(o => o.id === s.stackedOnId) : null;
  const above = spaces.find(o => o.stackedOnId === s.id) ?? null;
  const [f, setF] = useState({ code: s.code, kind: s.kind, planned: s.planned, turned: s.turned, outOfUse: s.outOfUse, outOfUseReason: s.outOfUseReason ?? "", notes: s.notes ?? "" });
  const [stackOn, setStackOn] = useState("");
  const canGoOn = isContainer(s.kind) && !above ? spaces.filter(b => b.id !== s.id && b.id !== s.stackedOnId && !stackProblem(s, b, spaces)) : [];
  const changed = f.code !== s.code || f.kind !== s.kind || f.planned !== s.planned || f.turned !== s.turned || f.outOfUse !== s.outOfUse || (f.outOfUseReason || null) !== s.outOfUseReason || (f.notes || null) !== s.notes;

  const save = async () => {
    const b: Record<string, unknown> = {};
    if (f.code !== s.code) b.code = f.code;
    if (f.kind !== s.kind) b.kind = f.kind;
    if (f.planned !== s.planned) b.planned = f.planned;
    if (f.turned !== s.turned) b.turned = f.turned;
    if (f.outOfUse !== s.outOfUse) b.outOfUse = f.outOfUse;
    if ((f.outOfUseReason || null) !== s.outOfUseReason) b.outOfUseReason = f.outOfUseReason;
    if ((f.notes || null) !== s.notes) b.notes = f.notes;
    await onSave(b);
  };

  return (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <strong className="text-2xl text-white">{s.code}</strong>
        <span className="text-xs" style={muted}>{kind?.short ?? s.kind} · {tier}</span>
      </div>
      <span className="self-start text-xs font-bold px-2.5 py-0.5" style={{ background: TONE[st].bg === "transparent" ? "rgba(242,196,107,0.12)" : TONE[st].bg, color: TONE[st].edge, border: `1px solid ${TONE[st].edge}` }}>{st}</span>
      {s.outOfUse && s.outOfUseReason && <span className="text-sm" style={{ color: "#F49AA8" }}>{s.outOfUseReason}</span>}
      <div className="text-sm flex flex-col gap-1.5 border-t pt-2" style={{ borderColor: "#22307A" }}>
        <div className="flex justify-between gap-2"><span style={muted}>Booking</span>
          {s.booking
            ? <Link href={`/storage/bookings/${s.booking.id}`} className="font-bold text-right" style={{ color: "#C9D2F0" }}>{s.booking.number}{s.booking.who ? ` · ${s.booking.who}` : ""}</Link>
            : <strong className="text-white text-right">{s.planned ? "Not there yet" : "Not booked"}</strong>}
        </div>
        <div className="flex justify-between gap-2"><span style={muted}>Contents</span><strong className="text-white">Empty</strong></div>
      </div>
      {!s.planned && <Link href={`/storage/spaces/${s.id}`} className="self-start text-sm font-bold" style={{ color: "#C9D2F0" }}>What&apos;s in {s.code} →</Link>}
      {!s.planned && !s.outOfUse && (!s.booking || s.booking.state === "Pencilled") && (
        <Link href={`/storage/bookings/new?space=${s.id}`} className="self-start px-3 py-1.5 rounded text-sm font-bold no-underline" style={{ backgroundColor: "#C9D2F0", color: "#000C3B" }}>Book {s.code}</Link>
      )}
      {(below || above) && (
        <span className="text-xs" style={{ color: "#F2C46B" }}>
          Stacked with <button type="button" className="underline font-bold" onClick={() => onPick((below ?? above)!.id)}>{(below ?? above)!.code}</button> {below ? "(below)" : "(on top)"}.
          {" "}{below ? "This top box is reached by forklift or telehandler; only items marked OK for a high unit go in." : "The box on top is a high unit."}
        </span>
      )}
      {s.notes && !canEdit && <p className="text-sm m-0" style={muted}>{s.notes}</p>}

      {canEdit && (
        <div className="flex flex-col gap-2.5 border-t pt-3" style={{ borderColor: "#22307A" }}>
          <div className="grid grid-cols-2 gap-2">
            <label><span className={lbl} style={muted}>Number</span><input value={f.code} onChange={e => setF({ ...f, code: e.target.value.toUpperCase() })} style={inp} maxLength={12} /></label>
            <label><span className={lbl} style={muted}>Kind</span>
              <select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })} style={inp}>
                {KIND_LIST.map(k => <option key={k} value={k}>{KINDS[k].label}</option>)}
              </select>
            </label>
          </div>
          {isContainer(f.kind) && <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={f.turned} onChange={e => setF({ ...f, turned: e.target.checked })} />Turned end-on on the map</label>}
          <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={f.planned} onChange={e => setF({ ...f, planned: e.target.checked })} />Planned plot (not there yet)</label>
          <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={f.outOfUse} onChange={e => setF({ ...f, outOfUse: e.target.checked })} />Out of use</label>
          {f.outOfUse && <input value={f.outOfUseReason} onChange={e => setF({ ...f, outOfUseReason: e.target.value })} placeholder="Why (e.g. door seal leaking)" style={inp} maxLength={200} aria-label="Why it's out of use" />}
          <label><span className={lbl} style={muted}>Notes</span><textarea value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} rows={2} style={inp} maxLength={1000} /></label>
          <button type="button" disabled={!changed || busy} onClick={() => void save()} className="px-3 py-2 rounded text-sm font-bold disabled:opacity-40" style={{ backgroundColor: "#C9D2F0", color: "#000C3B" }}>Save</button>

          {isContainer(s.kind) && (
            <div className="flex flex-col gap-2 border-t pt-2.5" style={{ borderColor: "#22307A" }}>
              <span className={lbl} style={muted}>Stack</span>
              {below ? (
                <button type="button" disabled={busy} onClick={() => void onSave({ stackOn: null })} className="px-3 py-1.5 rounded text-sm border" style={{ borderColor: "#C9D2F0", color: "#C9D2F0" }}>Take {s.code} off {below.code}</button>
              ) : above ? (
                <span className="text-xs" style={muted}>{above.code} is on top. Take it off before stacking {s.code} elsewhere.</span>
              ) : canGoOn.length ? (
                <div className="flex gap-2">
                  <select value={stackOn} onChange={e => setStackOn(e.target.value)} style={inp} aria-label={`Put ${s.code} on top of`}>
                    <option value="">Put {s.code} on top of…</option>
                    {canGoOn.map(b => <option key={b.id} value={b.id}>{b.code} ({KINDS[b.kind as keyof typeof KINDS]?.short})</option>)}
                  </select>
                  <button type="button" disabled={!stackOn || busy} onClick={async () => { if (await onSave({ stackOn: Number(stackOn) })) setStackOn(""); }} className="px-3 rounded text-sm font-bold disabled:opacity-40" style={{ backgroundColor: "#C9D2F0", color: "#000C3B" }}>Stack</button>
                </div>
              ) : <span className="text-xs" style={muted}>No container it can go on (same size or longer, not already stacked).</span>}
            </div>
          )}
          <button type="button" disabled={busy || !!above} onClick={onRemove} className="self-start text-xs underline disabled:opacity-40" style={{ color: "#F49AA8" }} title={above ? `Take ${above.code} off first` : undefined}>Remove {s.code} from the map</button>
        </div>
      )}
    </>
  );
}

const AREA_KIND_LABEL: Record<MapArea["kind"], string> = { building: "Building", zone: "Yard or road area", planned: "Planned area", fence: "Fence or wall" };

function AreaPanel({ area, plan, onSave, onPlan, onRemove }: { area: MapArea; plan: MapPlan | null; onSave: (a: MapArea) => void; onPlan: (areaId: string, p: MapPlan | null) => void; onRemove: () => void }) {
  const [label, setLabel] = useState(area.label);
  const [kind, setKind] = useState<MapArea["kind"]>(area.kind);
  const [opacity, setOpacity] = useState(plan?.opacity ?? 0.5);
  const [busy, setBusy] = useState(false);

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) { await alertDialog("Upload the plan as a PNG, JPG or WebP image. For a PDF, save the page as an image first."); return; }
    if (file.size > 10 * 1024 * 1024) { await alertDialog("The plan image must be under 10 MB."); return; }
    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = bad; r.readAsDataURL(file); });
      const size = await new Promise<{ w: number; h: number }>((ok, bad) => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = bad; i.src = dataUrl; });
      const j = await send("/api/storage/plans", "POST", { areaId: area.id, dataUrl, name: file.name, width: size.w, height: size.h });
      if (j?.plan) { onPlan(area.id, j.plan); setOpacity(j.plan.opacity); }
    } catch { await alertDialog("That image couldn't be read."); }
    finally { setBusy(false); }
  }
  async function saveOpacity(o: number) {
    const j = await send("/api/storage/plans", "PATCH", { areaId: area.id, opacity: o });
    if (j?.plan) onPlan(area.id, j.plan);
  }
  async function removePlan() {
    if (!(await confirmDialog(`Take the plan away from behind ${area.label || "this area"}? The image is deleted; upload it again to put it back.`, { danger: true, confirmLabel: "Take it away" }))) return;
    if (await send(`/api/storage/plans?areaId=${encodeURIComponent(area.id)}`, "DELETE")) onPlan(area.id, null);
  }
  // Give the area the plan's own shape (keeping its width), so nothing is stretched
  function fitToPlan() {
    if (!plan) return;
    let w = area.w, h = Math.round(w * plan.height / plan.width);
    if (area.y + h > MAP_H) { h = MAP_H - area.y; w = Math.round(h * plan.width / plan.height); }
    if (area.x + w > MAP_W) { w = MAP_W - area.x; h = Math.round(w * plan.height / plan.width); }
    onSave({ ...area, w, h });
  }

  return (
    <>
      <span className={lbl} style={muted}>Map area</span>
      <label><span className={lbl} style={muted}>Label</span><input value={label} onChange={e => setLabel(e.target.value)} maxLength={60} style={inp} /></label>
      <label><span className={lbl} style={muted}>Kind</span>
        <select value={kind} onChange={e => setKind(e.target.value as MapArea["kind"])} style={inp}>
          {(Object.keys(AREA_KIND_LABEL) as MapArea["kind"][]).map(k => <option key={k} value={k} style={{ color: "#000" }}>{AREA_KIND_LABEL[k]}</option>)}
        </select>
      </label>
      <button type="button" disabled={label === area.label && kind === area.kind} onClick={() => onSave({ ...area, label, kind, ...(kind === "fence" && area.kind !== "fence" ? { h: 2 } : kind !== "fence" && area.kind === "fence" ? { h: Math.max(area.h, 40) } : {}) })} className="px-3 py-2 rounded text-sm font-bold disabled:opacity-40" style={{ backgroundColor: "#C9D2F0", color: "#000C3B" }}>Save</button>
      <span className="text-xs" style={muted}>Drag the area to move it; drag the white square at its corner to change its size.</span>
      {area.kind !== "fence" && (
        <div className="flex flex-col gap-2 pt-3 mt-1" style={{ borderTop: "1px solid #22307A" }}>
          <span className={lbl} style={muted}>Ground plan behind it</span>
          {plan && <span className="text-xs" style={{ color: "#C9D2F0", overflowWrap: "anywhere" }}>{plan.name} · {plan.width} × {plan.height}</span>}
          <label className="text-xs" style={muted}>{plan ? "Replace it" : "Upload a plan or aerial photo (PNG, JPG or WebP)"}
            <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e => { void upload(e.target.files?.[0]); e.target.value = ""; }} className="text-sm mt-1 block" />
          </label>
          {busy && <span className="text-xs" style={muted}>Uploading…</span>}
          {plan && (<>
            <label className="text-xs" style={muted}>How strongly it shows: {Math.round(opacity * 100)}%
              <input type="range" min={10} max={100} step={5} value={Math.round(opacity * 100)} onChange={e => setOpacity(Number(e.target.value) / 100)} onPointerUp={() => void saveOpacity(opacity)} onKeyUp={() => void saveOpacity(opacity)} className="w-full mt-1" aria-label="How strongly the plan shows" />
            </label>
            <button type="button" onClick={fitToPlan} className="px-3 py-2 rounded text-sm font-bold" style={{ border: "1px solid #C9D2F0", color: "#C9D2F0" }}>Give the area the plan&apos;s shape</button>
            <button type="button" onClick={() => void removePlan()} className="px-3 py-2 rounded text-sm font-bold" style={{ border: "1px solid #F49AA8", color: "#F49AA8" }}>Take the plan away</button>
            <span className="text-xs" style={muted}>The plan stretches to fill the area. Size the area to the building (or use the button above), then drag the bays, racking and cages onto it.</span>
          </>)}
        </div>
      )}
      <button type="button" onClick={onRemove} className="px-3 py-2 rounded text-sm font-bold mt-2" style={{ border: "1px solid #F49AA8", color: "#F49AA8" }}>Remove this area</button>
    </>
  );
}
