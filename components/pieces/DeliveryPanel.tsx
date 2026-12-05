"use client";

// Delivery (TWS stage rework step 6): the dashboard for getting the build out. A countdown to the
// next trailer arriving or leaving; the to-be-loaded list, kept up to date (refreshes every 30
// seconds); the loading crew with contact and call time; each trailer's haulier, driver, vehicle
// and times; and a calendar of it all. PSG staff change the crew and trailers; everyone on the
// build sees it and ticks pieces off as they're loaded.
import { useCallback, useEffect, useMemo, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { countdownText, monthWeeks, type DeliveryEvent } from "@/lib/delivery";
import { card, darkCard, h2, muted, input, label as lbl, btnSolid, btnLine } from "@/lib/twsUi";

type Load = { partId: number; itemNumber: number | null; piece: string; packed: string; weightKg: number | null; location: string | null; trailer: string | null; loadingPosition: string | null; loadingAt: string | null; loadedAt: string | null };
type Crew = { id: number; name: string; role: string | null; phone: string | null; email: string | null; callAt: string | null; notes: string | null };
type Trailer = { id: number; trailer: string; haulier: string | null; haulierPhone: string | null; driverName: string | null; driverPhone: string | null; vehicleReg: string | null; arriveAt: string | null; departAt: string | null; deliverAt: string | null; notes: string | null };
type Data = {
  me: { staff: boolean; pm: boolean }; toLoad: Load[]; totalKg: number; crew: Crew[]; trailers: Trailer[];
  hauliers: { id: number; name: string; company: string | null; phone: string | null; email: string | null }[]; staff: { id: number; name: string; phone: string | null; email: string | null }[];
  dueOut: string | null; deliveryMethod: string | null; deliveryNotes: string | null; events: DeliveryEvent[]; next: DeliveryEvent | null;
};

const localDT = (iso: string | null) => { if (!iso) return ""; const d = new Date(iso); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const toIso = (v: string) => (v ? new Date(v).toISOString() : null);
const whenDT = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const ymdLocal = (iso: string) => { const d = new Date(iso); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const KIND: Record<DeliveryEvent["kind"], { tag: string; style: React.CSSProperties }> = {
  arrive: { tag: "Arrives", style: { background: "var(--tws-accent)", color: "var(--tws-ink)" } },
  depart: { tag: "Leaves", style: { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" } },
  deliver: { tag: "At venue", style: { background: "var(--tws-accent-light)", color: "var(--tws-ink)" } },
  call: { tag: "Crew call", style: { background: "var(--tws-tint)", color: "var(--tws-ink)" } },
  loading: { tag: "Loading", style: { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" } },
  due: { tag: "Due out", style: { border: "1px solid var(--tws-char)", color: "var(--tws-ink)" } },
};
const blankCrew = { profileId: "", name: "", role: "", phone: "", email: "", callAt: "" };
const blankTrailer = { trailer: "", haulier: "", haulierPhone: "", driverName: "", driverPhone: "", vehicleReg: "", arriveAt: "", departAt: "", deliverAt: "", notes: "" };

export default function DeliveryPanel({ jobId }: { jobId: number }) {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [crewForm, setCrewForm] = useState<typeof blankCrew | null>(null);
  const [trailerForm, setTrailerForm] = useState<(typeof blankTrailer & { id?: number }) | null>(null);
  const [month, setMonth] = useState<{ y: number; m: number } | null>(null);

  const load = useCallback(async () => { const r = await fetch(`/api/build-delivery/${jobId}`); if (r.ok) setData(await r.json()); }, [jobId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the dashboard, then keeps it live
    load();
    const poll = setInterval(load, 30000), tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [load]);

  async function call(url: string, method: string, body?: unknown) {
    setBusy(true);
    // finally: the busy flag always resets, even if the network drops
    let r: Response;
    try { r = await fetch(url, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { alertDialog("Couldn't reach the Hub. Check your connection and try again."); return false; }
    finally { setBusy(false); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(d.error ?? "That didn't work"); return false; }
    if (url.startsWith("/api/piece-packages")) await load(); else setData(d);
    return true;
  }

  const byDay = useMemo(() => { const m = new Map<string, DeliveryEvent[]>(); for (const e of data?.events ?? []) { const k = ymdLocal(e.at); m.set(k, [...(m.get(k) ?? []), e]); } return m; }, [data]);
  if (!data) return <section style={card} aria-label="Delivery"><h2 style={h2}>Delivery</h2><p className="text-sm" style={muted}>Loading…</p></section>;

  // The next trailer move, counted down live (the server's pick can go stale between refreshes)
  const next = data.events.find(e => (e.kind === "arrive" || e.kind === "depart") && new Date(e.at).getTime() > now) ?? null;
  const shown = month ?? (() => { const d = new Date(next?.at ?? data.events[0]?.at ?? now); return { y: d.getFullYear(), m: d.getMonth() }; })();
  const weeks = monthWeeks(shown.y, shown.m);
  const loaded = data.toLoad.filter(x => x.loadedAt).length;
  const setC = (k: keyof typeof blankCrew) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setCrewForm(f => (f ? { ...f, [k]: e.target.value } : f));
  const setT = (k: keyof typeof blankTrailer) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setTrailerForm(f => (f ? { ...f, [k]: e.target.value } : f));
  async function saveCrew() {
    if (!crewForm) return;
    if (await call(`/api/build-delivery/${jobId}`, "POST", { kind: "crew", ...crewForm, profileId: crewForm.profileId || null, callAt: toIso(crewForm.callAt) })) setCrewForm(null);
  }
  async function saveTrailer() {
    if (!trailerForm) return;
    const { id, ...f } = trailerForm;
    const body = { ...f, arriveAt: toIso(f.arriveAt), departAt: toIso(f.departAt), deliverAt: toIso(f.deliverAt) };
    if (await (id ? call(`/api/delivery-trailers/${id}`, "PATCH", body) : call(`/api/build-delivery/${jobId}`, "POST", { kind: "trailer", ...body }))) setTrailerForm(null);
  }

  return (
    <section className="flex flex-col gap-4 min-w-0" aria-label="Delivery">
      {/* Countdown */}
      <div style={darkCard} className="flex flex-col gap-1" aria-live="polite">
        <span className="text-xs font-bold uppercase" style={{ letterSpacing: "0.2em", opacity: 0.8 }}>Delivery</span>
        {next ? <>
          <span style={{ fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>{next.label} in {countdownText(new Date(next.at).getTime() - now)}</span>
          <span className="text-sm" style={{ opacity: 0.85 }}>{whenDT(next.at)}</span>
        </> : <span style={{ fontSize: 22, fontWeight: 800 }}>{data.trailers.length ? "No trailer movements still to come" : "No trailers booked yet"}</span>}
        <span className="text-sm" style={{ opacity: 0.85 }}>
          {[data.dueOut ? `Due out ${new Date(data.dueOut).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : null, data.deliveryMethod === "collection" ? "Collected by the client" : data.deliveryMethod === "delivery" ? "We deliver" : null, `${loaded} of ${data.toLoad.length} loaded`].filter(Boolean).join(" · ")}
        </span>
        {data.deliveryNotes && <span className="text-sm" style={{ opacity: 0.85, whiteSpace: "pre-wrap" }}>{data.deliveryNotes}</span>}
      </div>

      {/* To be loaded */}
      <div style={card} className="flex flex-col gap-2 min-w-0">
        <div className="flex justify-between gap-2 flex-wrap items-baseline">
          <h2 style={h2}>To be loaded</h2>
          <span className="text-xs" style={muted}>{loaded} of {data.toLoad.length} loaded · {data.totalKg.toLocaleString("en-GB")} kg in all · updates every 30 seconds</span>
        </div>
        {data.toLoad.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing yet: pieces join the list once they&apos;re packaged.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 640 }}>
              <thead><tr style={{ textAlign: "left", borderBottom: "2px solid var(--tws-char)" }}>{["Loaded", "Item", "Piece", "Weight", "Stored", "Trailer", "Position", "Loading"].map(h => <th key={h} className="py-1.5 pr-3 text-xs">{h}</th>)}</tr></thead>
              <tbody>{data.toLoad.map(x => (
                <tr key={x.partId} style={{ borderBottom: "1px solid var(--tws-line)", opacity: x.loadedAt ? 0.6 : 1 }}>
                  <td className="py-1.5 pr-3"><input type="checkbox" aria-label={`${x.piece} loaded`} checked={!!x.loadedAt} disabled={busy} onChange={e => call(`/api/piece-packages/${x.partId}`, "POST", { action: e.target.checked ? "loaded" : "unloaded" })} /></td>
                  <td className="py-1.5 pr-3 font-bold">{x.itemNumber ?? "–"}</td>
                  <td className="py-1.5 pr-3">{x.piece}{x.packed ? <span className="block text-xs" style={muted}>{x.packed}</span> : null}</td>
                  <td className="py-1.5 pr-3">{x.weightKg != null ? `${x.weightKg.toLocaleString("en-GB")} kg` : "–"}</td>
                  <td className="py-1.5 pr-3">{x.location ?? "–"}</td>
                  <td className="py-1.5 pr-3">{x.trailer ?? "–"}</td>
                  <td className="py-1.5 pr-3">{x.loadingPosition ?? "–"}</td>
                  <td className="py-1.5 pr-3">{whenDT(x.loadingAt) || "–"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        {/* Loading crew */}
        <div style={card} className="flex flex-col gap-3 min-w-0" aria-label="Loading crew">
          <div className="flex justify-between gap-2 items-baseline"><h2 style={h2}>Loading crew</h2>
            {data.me.staff && !crewForm && <button type="button" className="text-xs font-bold px-2.5 py-1" style={{ border: "1px solid var(--tws-line)" }} onClick={() => setCrewForm({ ...blankCrew })}>+ Add</button>}</div>
          {data.crew.length === 0 && !crewForm && <p className="text-sm m-0" style={muted}>No loading crew yet.</p>}
          <ul className="m-0 p-0 list-none flex flex-col">
            {data.crew.map(c => (
              <li key={c.id} className="py-2 flex justify-between gap-2 flex-wrap" style={{ borderBottom: "1px solid var(--tws-line)" }}>
                <span className="flex flex-col text-sm min-w-0"><strong>{c.name}{c.role ? <span className="font-normal" style={muted}> · {c.role}</span> : null}</strong>
                  <span style={{ overflowWrap: "anywhere" }}>{[c.phone, c.email].filter(Boolean).join(" · ") || <span style={muted}>No contact details</span>}</span></span>
                <span className="flex gap-2 items-start text-sm"><span className="font-semibold">{c.callAt ? `Call ${whenDT(c.callAt)}` : <span style={muted}>No call time</span>}</span>
                  {data.me.staff && <button type="button" className="text-xs underline" disabled={busy} onClick={() => call(`/api/delivery-crew/${c.id}`, "DELETE")} aria-label={`Remove ${c.name}`}>Remove</button>}</span>
              </li>
            ))}
          </ul>
          {crewForm && (
            <div className="grid gap-2 grid-cols-2 p-3" style={{ background: "var(--tws-tint)" }}>
              {data.staff.length > 0 && <span className="col-span-2"><label style={lbl} htmlFor="dc-staff">From the staff list</label>
                <select id="dc-staff" style={input} value={crewForm.profileId} onChange={setC("profileId")}><option value="">Someone else…</option>{data.staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></span>}
              {!crewForm.profileId && <span className="col-span-2"><label style={lbl} htmlFor="dc-name">Name</label><input id="dc-name" style={input} maxLength={120} value={crewForm.name} onChange={setC("name")} /></span>}
              <span><label style={lbl} htmlFor="dc-role">Role</label><input id="dc-role" style={input} maxLength={60} value={crewForm.role} placeholder="e.g. Forklift" onChange={setC("role")} /></span>
              <span><label style={lbl} htmlFor="dc-call">Call time</label><input id="dc-call" type="datetime-local" style={input} value={crewForm.callAt} onChange={setC("callAt")} /></span>
              {!crewForm.profileId && <>
                <span><label style={lbl} htmlFor="dc-phone">Phone</label><input id="dc-phone" style={input} maxLength={40} value={crewForm.phone} onChange={setC("phone")} /></span>
                <span><label style={lbl} htmlFor="dc-email">Email</label><input id="dc-email" type="email" style={input} maxLength={200} value={crewForm.email} onChange={setC("email")} /></span>
              </>}
              <span className="col-span-2 flex gap-2"><button type="button" style={btnSolid} disabled={busy} onClick={saveCrew}>Add to the crew</button><button type="button" style={btnLine} onClick={() => setCrewForm(null)}>Cancel</button></span>
            </div>
          )}
        </div>

        {/* Trailers: haulier and driver */}
        <div style={card} className="flex flex-col gap-3 min-w-0" aria-label="Trailers, hauliers and drivers">
          <div className="flex justify-between gap-2 items-baseline"><h2 style={h2}>Trailers and drivers</h2>
            {data.me.staff && !trailerForm && <button type="button" className="text-xs font-bold px-2.5 py-1" style={{ border: "1px solid var(--tws-line)" }} onClick={() => setTrailerForm({ ...blankTrailer, trailer: String(data.trailers.length + 1), haulier: data.hauliers[0]?.company ?? data.hauliers[0]?.name ?? "", haulierPhone: data.hauliers[0]?.phone ?? "" })}>+ Add a trailer</button>}</div>
          {data.trailers.length === 0 && !trailerForm && <p className="text-sm m-0" style={muted}>No trailers booked yet.{data.hauliers.length ? ` Haulier on the build: ${data.hauliers.map(h => h.company ?? h.name).join(", ")}.` : ""}</p>}
          {data.trailers.map(t => (
            <div key={t.id} className="flex flex-col gap-1 text-sm pb-3" style={{ borderBottom: "1px solid var(--tws-line)" }}>
              <div className="flex justify-between gap-2 flex-wrap"><strong>Trailer {t.trailer}{t.vehicleReg ? <span className="font-normal" style={muted}> · {t.vehicleReg}</span> : null}</strong>
                {data.me.staff && <span className="flex gap-2"><button type="button" className="text-xs underline" onClick={() => setTrailerForm({ id: t.id, trailer: t.trailer, haulier: t.haulier ?? "", haulierPhone: t.haulierPhone ?? "", driverName: t.driverName ?? "", driverPhone: t.driverPhone ?? "", vehicleReg: t.vehicleReg ?? "", arriveAt: localDT(t.arriveAt), departAt: localDT(t.departAt), deliverAt: localDT(t.deliverAt), notes: t.notes ?? "" })}>Change</button>
                  <button type="button" className="text-xs underline" disabled={busy} onClick={() => call(`/api/delivery-trailers/${t.id}`, "DELETE")}>Remove</button></span>}</div>
              <span>Haulier: {t.haulier ?? "–"}{t.haulierPhone ? ` · ${t.haulierPhone}` : ""}</span>
              <span>Driver: {t.driverName ?? "–"}{t.driverPhone ? ` · ${t.driverPhone}` : ""}</span>
              <span>{[t.arriveAt ? `Arrives ${whenDT(t.arriveAt)}` : null, t.departAt ? `Leaves ${whenDT(t.departAt)}` : null, t.deliverAt ? `At the venue ${whenDT(t.deliverAt)}` : null].filter(Boolean).join(" · ") || <span style={muted}>No times yet</span>}</span>
              {t.notes && <span style={muted}>{t.notes}</span>}
            </div>
          ))}
          {trailerForm && (
            <div className="grid gap-2 grid-cols-2 p-3" style={{ background: "var(--tws-tint)" }}>
              <span><label style={lbl} htmlFor="dt-n">Trailer number</label><input id="dt-n" style={input} maxLength={40} value={trailerForm.trailer} onChange={setT("trailer")} /></span>
              <span><label style={lbl} htmlFor="dt-reg">Vehicle reg</label><input id="dt-reg" style={input} maxLength={20} value={trailerForm.vehicleReg} onChange={setT("vehicleReg")} /></span>
              <span><label style={lbl} htmlFor="dt-h">Haulier</label><input id="dt-h" style={input} maxLength={120} value={trailerForm.haulier} onChange={setT("haulier")} /></span>
              <span><label style={lbl} htmlFor="dt-hp">Haulier phone</label><input id="dt-hp" style={input} maxLength={40} value={trailerForm.haulierPhone} onChange={setT("haulierPhone")} /></span>
              <span><label style={lbl} htmlFor="dt-d">Driver</label><input id="dt-d" style={input} maxLength={120} value={trailerForm.driverName} onChange={setT("driverName")} /></span>
              <span><label style={lbl} htmlFor="dt-dp">Driver phone</label><input id="dt-dp" style={input} maxLength={40} value={trailerForm.driverPhone} onChange={setT("driverPhone")} /></span>
              <span><label style={lbl} htmlFor="dt-a">Arrives to load</label><input id="dt-a" type="datetime-local" style={input} value={trailerForm.arriveAt} onChange={setT("arriveAt")} /></span>
              <span><label style={lbl} htmlFor="dt-l">Leaves</label><input id="dt-l" type="datetime-local" style={input} value={trailerForm.departAt} onChange={setT("departAt")} /></span>
              <span className="col-span-2"><label style={lbl} htmlFor="dt-v">Due at the venue</label><input id="dt-v" type="datetime-local" style={input} value={trailerForm.deliverAt} onChange={setT("deliverAt")} /></span>
              <span className="col-span-2"><label style={lbl} htmlFor="dt-notes">Notes</label><textarea id="dt-notes" rows={2} style={input} maxLength={1000} value={trailerForm.notes} onChange={setT("notes")} /></span>
              <span className="col-span-2 flex gap-2"><button type="button" style={btnSolid} disabled={busy} onClick={saveTrailer}>{trailerForm.id ? "Save" : "Add the trailer"}</button><button type="button" style={btnLine} onClick={() => setTrailerForm(null)}>Cancel</button></span>
            </div>
          )}
        </div>
      </div>

      {/* Calendar */}
      <div style={card} className="flex flex-col gap-3 min-w-0" aria-label="Delivery calendar">
        <div className="flex justify-between gap-2 items-center">
          <h2 style={h2}>{new Date(shown.y, shown.m, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</h2>
          <span className="flex gap-1">
            <button type="button" className="px-2.5 py-1 text-sm font-bold" style={{ border: "1px solid var(--tws-line)" }} aria-label="Previous month" onClick={() => setMonth({ y: shown.m ? shown.y : shown.y - 1, m: (shown.m + 11) % 12 })}>‹</button>
            <button type="button" className="px-2.5 py-1 text-sm font-bold" style={{ border: "1px solid var(--tws-line)" }} aria-label="Next month" onClick={() => setMonth({ y: shown.m === 11 ? shown.y + 1 : shown.y, m: (shown.m + 1) % 12 })}>›</button>
          </span>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="w-full text-xs" style={{ borderCollapse: "collapse", tableLayout: "fixed", minWidth: 560 }}>
            <thead><tr>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => <th key={d} className="py-1 text-left font-bold" style={muted}>{d}</th>)}</tr></thead>
            <tbody>{weeks.map((w, i) => (
              <tr key={i}>{w.map((day, j) => {
                const evs = day ? byDay.get(day) ?? [] : [];
                const isToday = day === ymdLocal(new Date(now).toISOString());
                return (
                  <td key={j} className="align-top p-1" style={{ border: "1px solid var(--tws-line)", height: 72, background: day ? undefined : "var(--tws-tint)" }}>
                    {day && <span className="font-bold" style={isToday ? { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)", padding: "0 4px" } : undefined}>{Number(day.slice(8))}</span>}
                    <span className="flex flex-col gap-0.5 mt-0.5">{evs.map((e, k) => (
                      <span key={k} className="px-1 leading-tight" style={KIND[e.kind].style} title={`${e.label}, ${whenDT(e.at)}`}>{new Date(e.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} {e.label}</span>
                    ))}</span>
                  </td>
                );
              })}</tr>
            ))}</tbody>
          </table>
        </div>
        <span className="flex gap-2 flex-wrap text-[11px]">{(Object.keys(KIND) as DeliveryEvent["kind"][]).map(k => <span key={k} className="px-1.5" style={KIND[k].style}>{KIND[k].tag}</span>)}</span>
      </div>
    </section>
  );
}
