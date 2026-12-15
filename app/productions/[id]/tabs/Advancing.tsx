"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { sendJson, useList, type Production, type TabProps, type TourStop } from "../shared";
import AdvancingChecklist from "./AdvancingChecklist";

export default function AdvancingTab({ prod, setProd }: TabProps) {
  const id = String(prod.id);
  const [tourStops, , reloadTourStops] = useList<TourStop>(`/api/productions/${id}/tour-stops`);
  // Production riders stage 5 (14 Dec 2026): each venue's answers to the rider, flagged on its card
  const [riderFlags, setRiderFlags] = useState<Record<string, RiderFlag>>({});
  useEffect(() => {
    fetch(`/api/productions/${id}/rider/venues`).then(r => (r.ok ? r.json() : [])).then((rows: (RiderFlag & { tourStopId: number | null })[]) => {
      setRiderFlags(Object.fromEntries(rows.map(r => [String(r.tourStopId ?? "show"), { problems: r.problems, unread: r.unread, sentVersion: r.sentVersion }])));
    }).catch(() => {});
  }, [id]);

  return (
    <AdvancingBoard tourStops={tourStops} riderFlags={riderFlags}
      onTicked={(key, done) => {
        if (key !== "contra_settled") return;
        if (prod.isTour) reloadTourStops();
        else setProd(p => p ? { ...p, advancingStatus: done ? "settled" : p.advancingStatus === "settled" ? "closed" : p.advancingStatus } : p);
      }}
      production={prod.isTour ? null : prod}
      onStatusChange={async (stopId, status) => {
        await sendJson(`/api/tour-stops/${stopId}`, "PUT", { advancingStatus: status });
        reloadTourStops();
      }}
      onContraChange={async (stopId, field, value) => {
        await sendJson(`/api/tour-stops/${stopId}`, "PUT", { [field]: value === "" ? null : Number(value) });
        reloadTourStops();
      }}
      onProdStatusChange={async (status) => {
        await sendJson(`/api/productions/${prod.id}`, "PATCH", { advancingStatus: status });
        setProd(p => p ? { ...p, advancingStatus: status } : p);
      }}
      onProdContraChange={async (field, value) => {
        await sendJson(`/api/productions/${prod.id}`, "PATCH", { [field]: value === "" ? null : Number(value) });
        setProd(p => p ? { ...p, [field]: value === "" ? null : Number(value) } : p);
      }}
    />
  );
}

// Light shades, so the labels read on the Hub's navy (the darker ones were hard to read)
const ADVANCING_COLUMNS = [
  { key: "triage",           label: "Triage",              color: "#9ca3af" },
  { key: "rider_released",   label: "Rider Released",      color: "#fbbf24" },
  { key: "contra_in",        label: "Contra Estimate In",  color: "#93c5fd" },
  { key: "plans_drawn",      label: "Plans Drawn",         color: "#c4b5fd" },
  { key: "plans_released",   label: "Plans Released",      color: "#ff5fd2" }, // shocking pink (15 Dec 2026)
  { key: "email_released",   label: "Full Email Released", color: "#67e8f9" },
  { key: "in_venue",         label: "In Venue",            color: "#86efac" },
  { key: "closed",           label: "Closed / Pre Contra", color: "#fca5a5" },
  { key: "settled",          label: "Settled",             color: "#d9f99d" }, // "Contra settled" ticked (15 Dec 2026)
];

type RiderFlag = { problems: number; unread: number; sentVersion: number | null };

/** The rider line on a card: sent version, problems and new answers, linking to the Rider tab. */
function RiderLine({ flag }: { flag?: RiderFlag }) {
  if (!flag || (!flag.sentVersion && !flag.problems && !flag.unread)) return null;
  return (
    <a href="?section=rider" onMouseDown={e => e.stopPropagation()} className="block text-xs mt-1 hover:underline" style={{ color: flag.problems ? "#fca5a5" : "var(--psg-muted)" }}>
      Rider{flag.sentVersion ? ` V${flag.sentVersion} sent` : ""}{flag.problems ? ` · ⚠ ${flag.problems} ${flag.problems === 1 ? "problem" : "problems"}` : ""}{flag.unread ? ` · ${flag.unread} new ${flag.unread === 1 ? "answer" : "answers"}` : ""}
    </a>
  );
}

function AdvancingBoard({ tourStops, riderFlags, production, onTicked, onStatusChange, onContraChange, onProdStatusChange, onProdContraChange }: {
  tourStops: TourStop[];
  riderFlags: Record<string, RiderFlag>;
  production: Production | null;
  onStatusChange: (stopId: number, status: string) => Promise<void>;
  onTicked: (key: string, done: boolean) => void;
  onContraChange: (stopId: number, field: "contraEstimate" | "contraActual", value: string) => Promise<void>;
  onProdStatusChange: (status: string) => Promise<void>;
  onProdContraChange: (field: "contraEstimate" | "contraActual", value: string) => Promise<void>;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [contraEdits, setContraEdits] = useState<Record<string, string>>({});
  const [contraOpen, setContraOpen] = useState<Record<number, boolean>>({});
  const [prodContraOpen, setProdContraOpen] = useState(false);
  const [prodContraEdits, setProdContraEdits] = useState<Record<string, string>>({});

  // Non-touring: show single-venue kanban
  if (production !== null) {
    const venue = production.venueRef ?? (production.venue ? { id: 0, name: production.venue, city: null } : null);
    if (!venue) {
      return <div className="p-6 text-sm" style={{ color: "var(--psg-muted)" }}>No venue set — add one in the production details.</div>;
    }
    const currentStatus = production.advancingStatus || "triage";
    return (
      <div className="p-4 overflow-x-auto">
        <div className="flex gap-3 min-w-max">
          {ADVANCING_COLUMNS.map(col => {
            const isActive = currentStatus === col.key;
            return (
              <div
                key={col.key}
                className="flex flex-col rounded-lg w-52 shrink-0"
                style={{ backgroundColor: "rgba(255,255,255,0.03)", border: "1px solid var(--psg-card-border)" }}
                onDragOver={e => { e.preventDefault(); setDragOver(col.key); }}
                onDragLeave={() => setDragOver(null)}
                onDrop={async e => { e.preventDefault(); setDragOver(null); if (e.dataTransfer.getData("prod") === "1") await onProdStatusChange(col.key); }}
              >
                <div className="px-3 py-2.5 rounded-t-lg flex items-center justify-between"
                  style={{ backgroundColor: col.color + "22", borderBottom: `2px solid ${col.color}` }}>
                  <span className="text-xs font-semibold" style={{ color: col.color }}>{col.label}</span>
                  <span className="text-xs rounded-full px-1.5 py-0.5 font-medium" style={{ backgroundColor: col.color + "33", color: col.color }}>{isActive ? 1 : 0}</span>
                </div>
                <div className="flex-1 p-2 space-y-2 min-h-20 transition-colors rounded-b-lg"
                  style={{ backgroundColor: dragOver === col.key ? col.color + "11" : undefined }}>
                  {isActive && (
                    <div
                      draggable
                      onDragStart={e => { e.dataTransfer.setData("prod", "1"); }}
                      className="rounded-lg p-2.5 cursor-grab active:cursor-grabbing select-none"
                      style={{ backgroundColor: "var(--psg-card-bg)", border: "1px solid var(--psg-card-border)" }}
                    >
                      <div className="text-xs font-semibold text-white mb-0.5">{venue.name}</div>
                      {venue.city && <div className="text-xs" style={{ color: "var(--psg-muted)" }}>{venue.city}</div>}
                      <RiderLine flag={riderFlags.show} />
                      <AdvancingChecklist onTicked={onTicked} productionId={production.id} raw={production.advancingChecklist} auto={{ riderSent: !!riderFlags.show?.sentVersion, contraIn: production.contraEstimate != null, contraSettled: production.contraActual != null }} />
                      <div className="mt-2" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                        <button
                          className="text-xs underline"
                          style={{ color: "var(--psg-muted)" }}
                          onClick={() => setProdContraOpen(o => !o)}
                        >
                          {prodContraOpen ? "Hide contra" : `Contra${production.contraEstimate != null ? ` £${production.contraEstimate.toLocaleString()}` : ""}`}
                        </button>
                        {prodContraOpen && (
                          <div className="mt-1.5 space-y-1">
                            {(["contraEstimate", "contraActual"] as const).map(f => (
                              <div key={f} className="flex items-center gap-1">
                                <span className="text-xs w-16 shrink-0" style={{ color: "var(--psg-muted)" }}>{f === "contraEstimate" ? "Est." : "Actual"}</span>
                                <input
                                  type="number"
                                  className="flex-1 rounded px-1.5 py-0.5 text-xs"
                                  style={{ background: "var(--psg-input-bg)", border: "1px solid var(--psg-card-border)", color: "white", width: "100%" }}
                                  value={prodContraEdits[f] ?? (production[f] != null ? String(production[f]) : "")}
                                  onChange={e => setProdContraEdits(v => ({ ...v, [f]: e.target.value }))}
                                  onBlur={async () => { if (f in prodContraEdits) { await onProdContraChange(f, prodContraEdits[f] ?? ""); setProdContraEdits(v => { const n = { ...v }; delete n[f]; return n; }); } }}
                                  placeholder="£"
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (tourStops.length === 0) {
    return <div className="p-6 text-sm" style={{ color: "var(--psg-muted)" }}>No tour stops yet — add them in Tour Stops first.</div>;
  }

  function fmtDate(s: string | null) {
    if (!s) return null;
    return new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }

  return (
    <div className="p-4 overflow-x-auto">
      <div className="flex gap-3 min-w-max">
        {ADVANCING_COLUMNS.map(col => {
          const stops = tourStops.filter(s => (s.advancingStatus || "triage") === col.key);
          return (
            <div
              key={col.key}
              className="flex flex-col rounded-lg w-52 shrink-0"
              style={{ backgroundColor: "rgba(255,255,255,0.03)", border: "1px solid var(--psg-card-border)" }}
              onDragOver={e => { e.preventDefault(); setDragOver(col.key); }}
              onDragLeave={() => setDragOver(null)}
              onDrop={async e => {
                e.preventDefault();
                setDragOver(null);
                const stopId = Number(e.dataTransfer.getData("stopId"));
                if (stopId) await onStatusChange(stopId, col.key);
              }}
            >
              {/* Column header */}
              <div
                className="px-3 py-2.5 rounded-t-lg flex items-center justify-between"
                style={{ backgroundColor: col.color + "22", borderBottom: `2px solid ${col.color}` }}
              >
                <span className="text-xs font-semibold" style={{ color: col.color }}>{col.label}</span>
                <span className="text-xs rounded-full px-1.5 py-0.5 font-medium" style={{ backgroundColor: col.color + "33", color: col.color }}>{stops.length}</span>
              </div>

              {/* Drop highlight */}
              <div
                className="flex-1 p-2 space-y-2 min-h-20 transition-colors rounded-b-lg"
                style={{ backgroundColor: dragOver === col.key ? col.color + "11" : undefined }}
              >
                {stops
                  .sort((a, b) => a.stopNumber - b.stopNumber)
                  .map(stop => (
                    <div
                      key={stop.id}
                      draggable
                      onDragStart={e => { e.dataTransfer.setData("stopId", String(stop.id)); setDragging(stop.id); }}
                      onDragEnd={() => setDragging(null)}
                      className="rounded-lg p-2.5 cursor-grab active:cursor-grabbing select-none transition-opacity"
                      style={{
                        backgroundColor: "var(--psg-card-bg)",
                        border: "1px solid var(--psg-card-border)",
                        opacity: dragging === stop.id ? 0.4 : 1,
                      }}
                    >
                      <div className="text-xs font-semibold text-white mb-0.5">
                        {stop.stopNumber} ·{" "}
                        {/* 15 Dec 2026: opens this stop on Tour stops, with its notes open */}
                        <Link href={`?section=tour&stop=${stop.id}`} draggable={false} onMouseDown={e => e.stopPropagation()} className="hover:underline" title="Open this stop in Tour stops, with its notes">{stop.venue.name}</Link>
                      </div>
                      {stop.venue.city && <div className="text-xs" style={{ color: "var(--psg-muted)" }}>{stop.venue.city}</div>}
                      <RiderLine flag={riderFlags[String(stop.id)]} />
                      <AdvancingChecklist onTicked={onTicked} tourStopId={stop.id} raw={stop.advancingChecklist} auto={{ riderSent: !!riderFlags[String(stop.id)]?.sentVersion, contraIn: stop.contraEstimate != null, contraSettled: stop.contraActual != null }} />
                      {(stop.loadInDate || stop.startDate) && (
                        <div className="text-xs mt-1" style={{ color: "var(--psg-muted)" }}>
                          {fmtDate(stop.loadInDate ?? stop.startDate)}
                          {stop.endDate ? ` – ${fmtDate(stop.endDate)}` : ""}
                        </div>
                      )}
                      {/* Contra fields */}
                      <div className="mt-2" onMouseDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setContraOpen(o => ({ ...o, [stop.id]: !o[stop.id] }))}
                          className="flex items-center gap-1 text-xs transition-colors hover:text-white"
                          style={{ color: (stop.contraEstimate != null || stop.contraActual != null) ? "#fde047" : "var(--psg-muted)" }}
                        >
                          <span>{contraOpen[stop.id] ? "▾" : "▸"}</span>
                          <span>Contra{stop.contraEstimate != null ? ` £${stop.contraEstimate.toLocaleString()}` : ""}{stop.contraActual != null ? ` / £${stop.contraActual.toLocaleString()}` : ""}</span>
                        </button>
                        {contraOpen[stop.id] && (
                          <div className="mt-1.5 space-y-1">
                            {(["contraEstimate", "contraActual"] as const).map(field => {
                              const key = `${stop.id}-${field}`;
                              const label = field === "contraEstimate" ? "Est." : "Act.";
                              const color = field === "contraEstimate" ? "#fde047" : "#fb923c";
                              const stored = stop[field];
                              const editing = contraEdits[key] !== undefined;
                              return (
                                <div key={field} className="flex items-center gap-1.5">
                                  <span className="text-xs w-6 shrink-0" style={{ color: "var(--psg-muted)" }}>{label}</span>
                                  <input
                                    type="number"
                                    step="0.01"
                                    className="flex-1 text-xs rounded px-1.5 py-1 w-full"
                                    style={{ backgroundColor: "rgba(255,255,255,0.07)", border: "1px solid var(--psg-card-border)", color, outline: "none", minWidth: 0 }}
                                    value={editing ? contraEdits[key] : (stored != null ? String(stored) : "")}
                                    placeholder="—"
                                    onFocus={() => setContraEdits(c => ({ ...c, [key]: stored != null ? String(stored) : "" }))}
                                    onChange={e => setContraEdits(c => ({ ...c, [key]: e.target.value }))}
                                    onBlur={async () => {
                                      const val = contraEdits[key] ?? "";
                                      setContraEdits(c => { const n = { ...c }; delete n[key]; return n; });
                                      if (val !== (stored != null ? String(stored) : "")) {
                                        await onContraChange(stop.id, field, val);
                                      }
                                    }}
                                    onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}