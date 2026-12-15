"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import NearbyMap from "@/components/NearbyMap"; // near a stop, 14 Dec 2026
import { useSearchParams } from "next/navigation";
import { venueEmailTo, venueMailto } from "@/lib/venueEmail";
import { exportTourSchedulePDF, exportTourScheduleXLSX } from "@/lib/exports";
import { orderForTourList, isFinishedStop, firstDayOf, needsRenumber } from "@/lib/tourStops";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import TourNeeds from "./TourNeeds";
import { FitBadge, FitLines, NotesBadge, NotesList, StopFit, type FitResult } from "./FitCheck";
import { inp, inpStyle, fmtDate, sendJson, useList, type TabProps, type TourStop, type VenueRef } from "../shared";

export default function TourTab({ prod, reload, allVenues }: TabProps & { allVenues: VenueRef[] }) {
  const id = String(prod.id);
  const [tourStops, , reloadTourStops] = useList<TourStop>(`/api/productions/${id}/tour-stops`);
  const [showTourForm, setShowTourForm] = useState(false);
  const [editStop, setEditStop] = useState<TourStop | null>(null);
  const [expandedStopNotes, setExpandedStopNotes] = useState<Set<number>>(new Set());
  // From Advancing (15 Dec 2026): ?stop=<id> scrolls to that stop and opens its notes, once the stops are in
  const jumpTo = Number(useSearchParams().get("stop")) || null;
  const [jumped, setJumped] = useState<number | null>(null);
  // "Email venue" (15 Dec 2026): a new email with the venue's technical contacts in To
  const [mailing, setMailing] = useState<number | null>(null);
  async function emailVenue(stop: TourStop) {
    setMailing(stop.id);
    const v = await fetch(`/api/venues/${stop.venue.id}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
    setMailing(null);
    const to = v ? venueEmailTo(v.contacts ?? [], v.email) : [];
    if (!to.length) { await alertDialog(`${stop.venue.name} has no contacts with an email address yet. Add them in Venues, then try again.`); return; }
    const when = stop.loadInDate || stop.startDate ? ` (${fmtDate(stop.loadInDate ?? stop.startDate)}${stop.endDate ? ` – ${fmtDate(stop.endDate)}` : ""})` : "";
    window.location.href = venueMailto(to, `${prod.name}: ${stop.venue.name}${when}`);
  }
  useEffect(() => {
    if (!jumpTo || jumped === jumpTo || !tourStops.some(t => t.id === jumpTo)) return;
    setJumped(jumpTo); // eslint-disable-line react-hooks/set-state-in-effect -- once per link from Advancing
    setExpandedStopNotes(n => new Set(n).add(jumpTo));
    setTimeout(() => document.getElementById(`tour-stop-${jumpTo}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  }, [jumpTo, jumped, tourStops]);
  const [stopNoteDrafts, setStopNoteDrafts] = useState<Record<number, string>>({});
  const BLANK_STOP = { venueId: "", loadInDate: "", startDate: "", endDate: "", performanceStart: "", performanceEnd: "", notes: "" };
  const [stopForm, setStopForm] = useState(BLANK_STOP);
  const [venueSearch, setVenueSearch] = useState("");
  // Venue pack per tour stop (14 Dec 2026): dates, the venue's details and tech spec, contacts, rider notes, crew calls, hotels
  const [packing, setPacking] = useState<number | null>(null);
  const [nearOpen, setNearOpen] = useState<number | null>(null);
  async function venuePack(stopId: number) {
    setPacking(stopId);
    try {
      const r = await fetch(`/api/tour-stops/${stopId}/pack`);
      if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't make the venue pack"); return; }
      const { buildVenuePackPdf } = await import("@/lib/venuePackPdf");
      await buildVenuePackPdf(await r.json());
    } catch { await alertDialog("Couldn't make the venue pack. Try again."); }
    finally { setPacking(null); }
  }
  const [stopError, setStopError] = useState("");

  // Venue fit check (9 Dec 2026): every stop's venue against the show's needs, and a quick check
  // of the venue picked in the add/edit form
  const [fits, setFits] = useState<Record<number, FitResult>>({});
  const [fitEdit, setFitEdit] = useState(false);
  const loadFits = useCallback(async () => {
    const r = await fetch(`/api/productions/${id}/fit-check`);
    if (!r.ok) return;
    const j = await r.json() as { canEdit?: boolean; stops: (FitResult & { stopId: number })[] };
    setFits(Object.fromEntries(j.stops.map(s => [s.stopId, s])));
    setFitEdit(!!j.canEdit);
  }, [id]);
  const stopsKey = tourStops.map(s => `${s.id}:${s.venue.id}`).join(",");
  useEffect(() => { void loadFits(); }, [loadFits, stopsKey]); // eslint-disable-line react-hooks/set-state-in-effect -- reloads when a stop is added, removed or moved to another venue
  const [formFit, setFormFit] = useState<FitResult | null>(null);
  useEffect(() => {
    if (!stopForm.venueId) { setFormFit(null); return; } // eslint-disable-line react-hooks/set-state-in-effect -- clears the quick check when no venue is picked
    let gone = false;
    void fetch(`/api/productions/${id}/fit-check?venueId=${encodeURIComponent(stopForm.venueId)}`).then(r => r.ok ? r.json() : null).then(j => { if (!gone) setFormFit(j?.venue ?? null); });
    return () => { gone = true; };
  }, [id, stopForm.venueId]);
  function closeStopForm() {
    setShowTourForm(false);
    setEditStop(null);
    setStopForm(BLANK_STOP);
    setVenueSearch("");
    setStopError("");
  }

  // Adding or removing a stop also refetches the production so the header's stop count stays right
  async function saveStop(e: React.FormEvent) {
    e.preventDefault();
    setStopError("");
    const r = editStop
      ? await sendJson(`/api/tour-stops/${editStop.id}`, "PUT", stopForm)
      : await sendJson(`/api/productions/${id}/tour-stops`, "POST", stopForm);
    if (!r.ok) { setStopError((await r.json().catch(() => ({}))).error ?? "Couldn't save"); return; } // e.g. dates the wrong way round
    closeStopForm();
    reloadTourStops();
    if (!editStop) reload();
  }

  // Stop numbers follow the dates; an undated stop can be put at a number (roadmap, Tom, 7 Dec 2026)
  const [ordering, setOrdering] = useState(false);
  async function putInDateOrder() {
    setOrdering(true);
    await fetch(`/api/productions/${id}/tour-stops/order`, { method: "POST" });
    setOrdering(false);
    reloadTourStops();
  }
  async function moveStop(stopId: number, to: number) {
    await sendJson(`/api/tour-stops/${stopId}`, "PUT", { stopNumber: to });
    reloadTourStops();
  }

  async function deleteStop(stopId: number) {
    if (!await confirmDialog("Remove this tour stop?")) return;
    await fetch(`/api/tour-stops/${stopId}`, { method: "DELETE" });
    reloadTourStops();
    reload();
  }

  return (
    <div className="space-y-4">
      <TourNeeds prodId={prod.id} onSaved={() => void loadFits()} />
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-white">Tour Schedule</h3>
          <p className="text-xs mt-0.5" style={{ color: "var(--psg-muted)" }}>{tourStops.length} {tourStops.length === 1 ? "stop" : "stops"}{tourStops.length > 1 ? " · numbered by their dates" : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          {tourStops.length > 0 && (
            <>
              <button
                onClick={() => exportTourSchedulePDF(prod.name, tourStops, prod.logoUrl)}
                className="text-xs px-3 py-1.5 rounded border hover:bg-white/5 transition-colors"
                style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}
              >↓ PDF</button>
              <button
                onClick={() => void exportTourScheduleXLSX(prod.name, tourStops)}
                className="text-xs px-3 py-1.5 rounded border hover:bg-white/5 transition-colors"
                style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}
              >↓ XLSX</button>
            </>
          )}
          <button
            onClick={() => { setEditStop(null); setStopForm(BLANK_STOP); setShowTourForm(true); }}
            className="text-xs px-3 py-1.5 rounded border hover:bg-white/5 transition-colors"
            style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}
          >+ Add Stop</button>
        </div>
      </div>

      {showTourForm && (
        <form onSubmit={saveStop} className="rounded-lg border p-4 space-y-3" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-dark-bg)" }}>
          <div>
            <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Venue *</label>
            <input
              className={inp} style={inpStyle}
              placeholder="Search venues…"
              value={venueSearch}
              onChange={e => setVenueSearch(e.target.value)}
            />
            {venueSearch.length > 0 && (
              <div className="mt-1 rounded border overflow-hidden" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-card-bg)" }}>
                {allVenues.filter(v => `${v.name} ${v.city ?? ""}`.toLowerCase().includes(venueSearch.toLowerCase())).slice(0, 8).map(v => (
                  <button key={v.id} type="button"
                    className={`w-full text-left px-3 py-2 text-sm transition-colors hover:bg-white/10 ${stopForm.venueId === String(v.id) ? "bg-white/10 text-white" : ""}`}
                    style={{ color: stopForm.venueId === String(v.id) ? "white" : "var(--psg-muted)" }}
                    onClick={() => { setStopForm(f => ({ ...f, venueId: String(v.id) })); setVenueSearch(`${v.name}${v.city ? " · " + v.city : ""}`); }}
                  >
                    {v.name}{v.city ? ` · ${v.city}` : ""}{v.capacity ? ` · ${v.capacity.toLocaleString()} cap` : ""}
                  </button>
                ))}
                {allVenues.filter(v => `${v.name} ${v.city ?? ""}`.toLowerCase().includes(venueSearch.toLowerCase())).length === 0 && (
                  <p className="px-3 py-2 text-xs" style={{ color: "var(--psg-muted)" }}>No venues match</p>
                )}
              </div>
            )}
            {formFit && (formFit.result !== "none" || !!formFit.notes?.length) && (
              <div className="mt-2 space-y-2" role="status">
                <div className="flex flex-wrap gap-2">
                  <FitBadge fit={formFit} />
                  <NotesBadge count={formFit.notes?.length ?? 0} />
                </div>
                {formFit.result !== "pass" && formFit.result !== "none" && <FitLines fit={{ ...formFit, lines: formFit.lines.filter(l => l.result !== "pass") }} />}
                <NotesList notes={formFit.notes ?? []} />
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Load-in date</label>
              <input type="date" className={inp} style={inpStyle} value={stopForm.loadInDate} onChange={e => setStopForm(f => ({ ...f, loadInDate: e.target.value }))} />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Get-out date</label>
              <input type="date" className={inp} style={inpStyle} min={stopForm.performanceEnd || stopForm.performanceStart || stopForm.loadInDate || undefined} value={stopForm.endDate} onChange={e => setStopForm(f => ({ ...f, endDate: e.target.value }))} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>First performance</label>
              <input type="date" className={inp} style={inpStyle} min={stopForm.loadInDate || undefined} value={stopForm.performanceStart} onChange={e => setStopForm(f => ({ ...f, performanceStart: e.target.value }))} />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Last performance</label>
              <input type="date" className={inp} style={inpStyle} min={stopForm.performanceStart || stopForm.loadInDate || undefined} value={stopForm.performanceEnd} onChange={e => setStopForm(f => ({ ...f, performanceEnd: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Notes</label>
            <textarea rows={4} className={inp} style={inpStyle} value={stopForm.notes} onChange={e => setStopForm(f => ({ ...f, notes: e.target.value }))} placeholder="Venue-specific show information, special requirements, contacts…" />
          </div>
          {stopError && <p role="alert" className="text-sm text-red-400">{stopError}</p>}
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-2 rounded text-sm text-white font-medium" style={{ backgroundColor: "var(--psg-blue)" }} disabled={!stopForm.venueId}>
              {editStop ? "Save Changes" : "Add Stop"}
            </button>
            <button type="button" onClick={closeStopForm} className="px-4 py-2 rounded text-sm border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
          </div>
        </form>
      )}

      {needsRenumber(tourStops) && (
        <div role="status" className="rounded-lg border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm" style={{ borderColor: "rgba(251,191,36,0.4)", backgroundColor: "rgba(251,191,36,0.08)" }}>
          <span className="text-amber-200">These stops aren&apos;t numbered in date order.</span>
          <button type="button" onClick={() => void putInDateOrder()} disabled={ordering} className="text-xs px-3 py-1.5 rounded text-white font-medium disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{ordering ? "Renumbering…" : "Put them in date order"}</button>
        </div>
      )}

      {tourStops.length === 0 && !showTourForm && (
        <p className="text-sm py-6 text-center" style={{ color: "var(--psg-muted)" }}>No tour stops added yet.</p>
      )}

      <div className="space-y-2">
        {orderForTourList(tourStops).map((stop, idx, ordered) => {
          // Stops the tour has already left sit at the bottom, under a "Finished" divider, slightly faded
          const left = isFinishedStop(stop, tourStops);
          const firstFinished = left && (idx === 0 || !isFinishedStop(ordered[idx - 1], tourStops));
          const notesOpen = expandedStopNotes.has(stop.id);
          const draft = stopNoteDrafts[stop.id] ?? stop.notes ?? "";
          const toggleNotes = () => {
            setExpandedStopNotes(prev => {
              const next = new Set(prev);
              if (next.has(stop.id)) { next.delete(stop.id); } else {
                next.add(stop.id);
                setStopNoteDrafts(d => ({ ...d, [stop.id]: stop.notes ?? "" }));
              }
              return next;
            });
          };
          const saveNotes = async () => {
            const val = stopNoteDrafts[stop.id] ?? stop.notes ?? "";
            if (val === (stop.notes ?? "")) return;
            await sendJson(`/api/tour-stops/${stop.id}`, "PUT", { notes: val || null });
            reloadTourStops();
          };
          return (
            <Fragment key={stop.id}>
{firstFinished && (
  <p className="text-xs font-semibold uppercase tracking-widest pt-4 pb-1" style={{ color: "var(--psg-muted)" }}>Finished</p>
)}
<div id={`tour-stop-${stop.id}`} className="rounded-lg border overflow-hidden scroll-mt-24" style={{ borderColor: jumped === stop.id ? "var(--psg-blue)" : "var(--psg-card-border)", backgroundColor: "var(--psg-card-bg)", opacity: left ? 0.6 : 1 }}>
              {/* Main row */}
              <div className="flex items-start gap-4 p-4">
                <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 text-white" style={{ backgroundColor: "var(--psg-blue)" }}>
                  {stop.stopNumber}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-white">{stop.venue.name}</p>
                  <p className="text-xs" style={{ color: "var(--psg-muted)" }}>
                    {stop.venue.city ?? ""}
                    {stop.venue.capacity ? ` · ${stop.venue.capacity.toLocaleString()} cap` : ""}
                  </p>
                  {stop.loadInDate && (
                    <p className="text-xs mt-0.5" style={{ color: "var(--psg-muted)" }}>Load in: {fmtDate(stop.loadInDate)}</p>
                  )}
                  {(stop.performanceStart || stop.performanceEnd) && (
                    <p className="text-xs mt-0.5" style={{ color: "var(--psg-muted)" }}>
                      Performances: {stop.performanceStart ? fmtDate(stop.performanceStart) : "?"}
                      {stop.performanceEnd && stop.performanceEnd !== stop.performanceStart ? ` → ${fmtDate(stop.performanceEnd)}` : ""}
                    </p>
                  )}
                  {stop.endDate && (
                    <p className="text-xs mt-0.5" style={{ color: "var(--psg-muted)" }}>Get out: {fmtDate(stop.endDate)}</p>
                  )}
                  <StopFit fit={fits[stop.id]} prodId={prod.id} venueId={stop.venue.id} canEdit={fitEdit} onChange={() => void loadFits()} />
                </div>
                <div className="flex flex-wrap justify-end gap-2 shrink-0">
                  {firstDayOf(stop) == null && tourStops.length > 1 && (
                    <select aria-label={`Move ${stop.venue.name} to stop`} value="" onChange={e => { if (e.target.value) void moveStop(stop.id, Number(e.target.value)); }}
                      title="No dates yet: put it at the right stop number" className="text-xs px-2 py-1 rounded border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)", backgroundColor: "var(--psg-dark-bg)" }}>
                      <option value="">Move to…</option>
                      {tourStops.map((_, i) => i + 1).filter(n => n !== stop.stopNumber).map(n => <option key={n} value={n}>Stop {n}</option>)}
                    </select>
                  )}
                  <button
                    onClick={() => void venuePack(stop.id)} disabled={packing === stop.id}
                    className="text-xs px-2 py-1 rounded border hover:bg-white/5 transition-colors disabled:opacity-50"
                    style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}
                    title="Venue pack PDF: dates, venue details and tech spec, contacts, rider notes, crew calls and hotels"
                  >{packing === stop.id ? "Making…" : "↓ Venue pack"}</button>
                  <button onClick={() => void emailVenue(stop)} disabled={mailing === stop.id}
                    className="text-xs px-2 py-1 rounded border hover:bg-white/5 transition-colors disabled:opacity-50"
                    style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}
                    title="A new email in Outlook to the venue's technical contacts (from Venues)"
                  >{mailing === stop.id ? "Opening…" : "✉ Email venue"}</button>
                  <button onClick={() => setNearOpen(n => (n === stop.id ? null : stop.id))} className="text-xs px-2 py-1 rounded border hover:bg-white/5 transition-colors"
                    style={{ borderColor: "var(--psg-card-border)", color: nearOpen === stop.id ? "white" : "var(--psg-muted)" }} title="Hotels, other venues and suppliers near this venue">
                    Nearby {nearOpen === stop.id ? "▲" : "▼"}
                  </button>
                  <button
                    onClick={toggleNotes}
                    className="text-xs px-2 py-1 rounded border hover:bg-white/5 transition-colors flex items-center gap-1"
                    style={{ borderColor: "var(--psg-card-border)", color: notesOpen ? "white" : "var(--psg-muted)" }}
                    title={notesOpen ? "Close notes" : "Open notes"}
                  >
                    Notes {stop.notes ? "●" : ""} {notesOpen ? "▲" : "▼"}
                  </button>
                  <button onClick={() => {
                    setEditStop(stop);
                    setStopForm({ venueId: String(stop.venueId), loadInDate: stop.loadInDate ? stop.loadInDate.slice(0, 10) : "", startDate: stop.startDate ? stop.startDate.slice(0, 10) : "", endDate: stop.endDate ? stop.endDate.slice(0, 10) : "", performanceStart: stop.performanceStart ? stop.performanceStart.slice(0, 10) : "", performanceEnd: stop.performanceEnd ? stop.performanceEnd.slice(0, 10) : "", notes: stop.notes ?? "" });
                    setVenueSearch(`${stop.venue.name}${stop.venue.city ? " · " + stop.venue.city : ""}`);
                    setShowTourForm(true);
                  }} className="text-xs px-2 py-1 rounded border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Edit</button>
                  <button onClick={() => deleteStop(stop.id)} className="text-xs px-2 py-1 rounded border hover:bg-red-900/20 text-red-400" style={{ borderColor: "rgba(248,113,113,0.3)" }}>Remove</button>
                </div>
              </div>
              {nearOpen === stop.id && (
                <div className="px-4 pb-4 pt-3" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                  <NearbyMap venueId={stop.venue.id} title={`Near ${stop.venue.name}`} />
                </div>
              )}
              {/* Notes dropdown */}
              {notesOpen && (
                <div className="px-4 pb-4" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                  <p className="text-xs pt-3 mb-1.5 font-medium" style={{ color: "var(--psg-muted)" }}>Notes</p>
                  <textarea
                    rows={5}
                    className="w-full text-sm rounded px-3 py-2 resize-y"
                    style={{ backgroundColor: "rgba(255,255,255,0.05)", border: "1px solid var(--psg-card-border)", color: "white", outline: "none" }}
                    placeholder="Venue-specific show information, special requirements, local contacts…"
                    value={draft}
                    onChange={e => setStopNoteDrafts(d => ({ ...d, [stop.id]: e.target.value }))}
                    onBlur={saveNotes}
                  />
                  <p className="text-xs mt-1" style={{ color: "var(--psg-muted)" }}>Auto-saves when you click away</p>
                </div>
              )}
            </div>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
