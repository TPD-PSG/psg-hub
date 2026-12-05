"use client";

// Stock (PSG Rentals & Crew, 3 Dec 2026): where kit lives and counting it. Places: sites, each with a
// set list of bays and shelves, every one with a QR label. Move kit: scan a place, then the kit going
// there. Counts: count a place, a site, a category or everything by scanning; kit found somewhere
// else moves to where it was found; what wasn't found goes on a review list a lead closes.
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { confirmDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { card, h2, muted, btnSolid, btnLine, input, label as lbl } from "@/lib/twsUi";
import { RentalsHeader, Chip, api, th, td } from "@/components/rentals/shared";
import type { RentalsData } from "@/components/rentals/format";

const CameraScanner = dynamic(() => import("@/components/rentals/CameraScanner"), { ssr: false });

type Place = { id: number; name: string; code: string; archived: boolean; units: number };
type Site = { id: number; name: string; address: string | null; archived: boolean; locations: Place[] };
type Places = { sites: Site[]; oldShelves: { text: string; units: number }[]; noPlace: number };
type CountRow = { id: number; title: string; scope: string; status: Status; note: string | null; scanned: number; startedBy: string | null; closedBy: string | null; createdAt: string; closedAt: string | null; missing: number | null; lost: number | null };
type Status = "counting" | "review" | "closed" | "cancelled";
type UnitLite = { id: number; barcode: string; status?: string; location?: string | null; product: { name: string; category: string | null } };
type CountView = {
  count: { id: number; title: string; scope: string; status: Status; note: string | null; startedBy: string | null; closedBy: string | null; closedAt: string | null; createdAt: string; location: { id: number } | null };
  progress: { expected: number; found: number; missing: number; scanned: number; moved: number; extra: number };
  missing: UnitLite[]; away: (UnitLite & { reason: string })[];
  scans: { id: number; unitId: number; barcode: string; product: { name: string }; at: string | null; movedFrom: string | null; inCase: boolean; note: string | null; by: string | null; extra: boolean }[];
  result: { expected: number; found: number; moved: number; missing: { unitId: number; barcode: string; product: string; location: string | null; decision: "lost" | "left" }[] } | null;
  isLead: boolean;
};
type Flash = { ok: boolean; text: string; notes?: string[] };

const STATUS_LABEL: Record<Status, string> = { counting: "Counting", review: "To review", closed: "Closed", cancelled: "Cancelled" };
const STATUS_TONE: Record<Status, React.CSSProperties> = {
  counting: { background: "var(--tws-accent-light)", color: "var(--tws-accent-ink)" },
  review: { background: "var(--tws-warn-bg, #fff4d6)", color: "var(--tws-warn-ink, #7a5200)" },
  closed: { background: "var(--tws-line)", color: "var(--tws-ink)" },
  cancelled: { background: "transparent", color: "var(--tws-muted)", border: "1px solid var(--tws-line)" },
};
const linkStyle = { color: "var(--tws-accent-ink)" } as const;
const mono = { fontFamily: "ui-monospace, monospace", fontWeight: 700 } as const;

export default function Stock({ initial, tab: tab0, countId }: { initial: RentalsData; tab: "counts" | "places" | "move"; countId: number | null }) {
  const { space } = initial;
  const S = `/api/spaces/${space.slug}/rentals`;
  const [tab, setTab] = useState(tab0);
  const [open, setOpen] = useState<number | null>(countId);
  const [places, setPlaces] = useState<Places | null>(null);
  const loadPlaces = useCallback(async () => { const d = await api<Places>(`${S}/locations`); if (d) setPlaces(d); }, [S]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the places when the page opens
  useEffect(() => { loadPlaces(); }, [loadPlaces]);

  const go = (t: typeof tab, count: number | null = null) => {
    setTab(t); setOpen(count);
    const u = new URL(window.location.href);
    u.searchParams.set("tab", t);
    if (count) u.searchParams.set("count", String(count)); else u.searchParams.delete("count");
    window.history.replaceState(null, "", u);
  };

  if (open) return <CountScreen slug={space.slug} id={open} places={places} back={() => { go("counts"); loadPlaces(); }} header={(t, line, kids) => <RentalsHeader space={space} title={t} line={line}>{kids}</RentalsHeader>} />;

  return (
    <>
      <RentalsHeader space={space} title="Stock" line="Where the kit lives, moving it, and counting it" />
      <div className="px-4 sm:px-10 pt-6 pb-10 flex flex-col gap-5">
        <div className="flex gap-2 flex-wrap">
          <Chip on={tab === "counts"} onClick={() => go("counts")}>Counts</Chip>
          <Chip on={tab === "places"} onClick={() => go("places")}>Places{places ? ` (${places.sites.reduce((a, s) => a + s.locations.filter(l => !l.archived).length, 0)})` : ""}</Chip>
          <Chip on={tab === "move"} onClick={() => go("move")}>Move kit</Chip>
        </div>
        {tab === "counts" && <Counts S={S} places={places} openCount={id => go("counts", id)} />}
        {tab === "places" && <PlacesTab S={S} slug={space.slug} places={places} reload={loadPlaces} />}
        {tab === "move" && <MoveKit S={S} places={places} reload={loadPlaces} />}
      </div>
    </>
  );
}

/** A place picker, sites as groups */
function PlacePicker({ places, value, onChange, id, empty = "Pick a place" }: { places: Places | null; value: number | ""; onChange: (v: number | "") => void; id: string; empty?: string }) {
  return (
    <select id={id} style={input} value={value} onChange={e => onChange(e.target.value ? Number(e.target.value) : "")}>
      <option value="">{empty}</option>
      {places?.sites.filter(s => !s.archived).map(s => <optgroup key={s.id} label={s.name}>{s.locations.filter(l => !l.archived).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>)}
    </select>
  );
}

function FlashBox({ flash }: { flash: Flash | null }) {
  if (!flash) return null;
  return (
    <div role="status" className="text-sm font-semibold px-3 py-2" style={flash.ok ? { background: "var(--tws-accent-light)", color: "var(--tws-accent-ink)" } : { background: "var(--tws-bad-bg, #fde8e8)", color: "var(--tws-bad-ink)" }}>
      {flash.text}
      {flash.notes?.map(n => <div key={n} className="font-normal mt-1">{n}</div>)}
    </div>
  );
}

/** A scan box that a handheld scanner types into, with the phone camera as well */
function ScanBox({ onScan, placeholder, disabled }: { onScan: (code: string) => Promise<void>; placeholder: string; disabled?: boolean }) {
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const send = async (c: string) => { if (!c.trim() || busy) return; setBusy(true); try { await onScan(c.trim()); } finally { setBusy(false); } setCode(""); box.current?.focus(); };
  return (
    <div className="flex flex-col gap-2">
      <form onSubmit={e => { e.preventDefault(); send(code); }} className="flex gap-2">
        <label htmlFor="stock-scan" className="sr-only">Barcode</label>
        <input id="stock-scan" ref={box} autoFocus style={{ ...input, fontSize: 20, padding: "12px 12px", fontFamily: "ui-monospace, monospace" }} value={code} onChange={e => setCode(e.target.value)}
          placeholder={placeholder} autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={disabled} />
        <button type="submit" disabled={busy || disabled} style={btnSolid}>Scan</button>
      </form>
      {camera ? <CameraScanner onCode={c => send(c)} onClose={() => setCamera(false)} />
        : <button type="button" style={btnLine} disabled={disabled} onClick={() => setCamera(true)}>Scan with the camera</button>}
    </div>
  );
}

// ── Counts list ──────────────────────────────────────────────────────────────────────────────

type CountsData = { counts: CountRow[]; categories: string[]; isLead: boolean; isAdmin: boolean; team: { id: number; name: string; lead: boolean }[] };

function Counts({ S, places, openCount }: { S: string; places: Places | null; openCount: (id: number) => void }) {
  const [data, setData] = useState<CountsData | null>(null);
  const [start, setStart] = useState<{ scope: string; siteId: number | ""; locationId: number | ""; category: string; note: string } | null>(null);
  const load = useCallback(async () => { const d = await api<CountsData>(`${S}/counts`); if (d) setData(d); }, [S]);
  async function setLead(userId: number, lead: boolean) {
    if (await api(`${S.replace(/\/rentals$/, "")}/managers`, "PATCH", { userId, manager: lead })) load();
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the counts when the tab opens
  useEffect(() => { load(); }, [load]);

  async function begin(e: React.FormEvent) {
    e.preventDefault();
    if (!start) return;
    const r = await api<{ id: number }>(`${S}/counts`, "POST", { ...start, siteId: start.siteId || undefined, locationId: start.locationId || undefined });
    if (r) openCount(r.id);
  }
  const openOnes = data?.counts.filter(c => c.status === "counting" || c.status === "review") ?? [];
  const past = data?.counts.filter(c => c.status === "closed" || c.status === "cancelled") ?? [];
  return (
    <>
      {!start ? <div><button type="button" style={btnSolid} onClick={() => setStart({ scope: "location", siteId: "", locationId: "", category: "", note: "" })}>+ Start a count</button></div> : (
        <form onSubmit={begin} style={card} className="flex flex-col gap-3" aria-label="Start a count">
          <h2 style={h2}>Start a count</h2>
          <p className="text-sm" style={muted}>Scan everything you find. Kit out on a hire or away for repair isn&apos;t expected. Anything found somewhere else moves to where you found it.</p>
          <div className="flex gap-3 flex-wrap items-end">
            <div><label style={lbl} htmlFor="ct-scope">Count</label>
              <select id="ct-scope" style={{ ...input, width: "auto" }} value={start.scope} onChange={e => setStart({ ...start, scope: e.target.value })}>
                <option value="location">One place</option><option value="site">A whole site</option><option value="category">A category</option><option value="all">Everything</option>
              </select></div>
            {start.scope === "location" && <div className="min-w-[220px]"><label style={lbl} htmlFor="ct-place">Place</label><PlacePicker id="ct-place" places={places} value={start.locationId} onChange={v => setStart({ ...start, locationId: v })} /></div>}
            {start.scope === "site" && <div className="min-w-[200px]"><label style={lbl} htmlFor="ct-site">Site</label>
              <select id="ct-site" style={input} value={start.siteId} onChange={e => setStart({ ...start, siteId: e.target.value ? Number(e.target.value) : "" })}>
                <option value="">Pick a site</option>{places?.sites.filter(s => !s.archived).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>}
            {start.scope === "category" && <div className="min-w-[180px]"><label style={lbl} htmlFor="ct-cat">Category</label>
              <select id="ct-cat" style={input} value={start.category} onChange={e => setStart({ ...start, category: e.target.value })}>
                <option value="">Pick a category</option>{data?.categories.map(c => <option key={c}>{c}</option>)}</select></div>}
            <div className="flex-1 min-w-[200px]"><label style={lbl} htmlFor="ct-note">Note (optional)</label><input id="ct-note" style={input} maxLength={300} value={start.note} onChange={e => setStart({ ...start, note: e.target.value })} placeholder="e.g. Year-end stock take" /></div>
            <button type="submit" style={btnSolid}>Start counting</button><button type="button" style={btnLine} onClick={() => setStart(null)}>Cancel</button>
          </div>
          {start.scope !== "category" && start.scope !== "all" && places && !places.sites.some(s => s.locations.length) && <p className="text-sm" style={muted}>Set up your sites and places on the Places tab first.</p>}
        </form>
      )}
      <section style={card} className="flex flex-col gap-3 min-w-0">
        <h2 style={h2}>Open counts</h2>
        {!data ? <p className="text-sm" style={muted}>Loading…</p> : openOnes.length === 0 ? <p className="text-sm" style={muted}>No counts going on.</p> : <CountTable rows={openOnes} openCount={openCount} />}
      </section>
      {past.length > 0 && (
        <section style={card} className="flex flex-col gap-3 min-w-0">
          <h2 style={h2}>Past counts</h2>
          <CountTable rows={past} openCount={openCount} />
        </section>
      )}
      {data && (
        <section style={card} className="flex flex-col gap-2" aria-label="Count leads">
          <h2 style={h2}>Count leads</h2>
          <p className="text-sm" style={muted}>Leads close counts and decide what&apos;s lost. {data.team.some(t => t.lead) ? "" : "None ticked yet, so Hub admins do."}{data.isAdmin ? "" : " Admins choose them."}</p>
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {(data.isAdmin ? data.team : data.team.filter(t => t.lead)).map(t => (
              <label key={t.id} className="flex items-center gap-1.5">
                {data.isAdmin && <input type="checkbox" checked={t.lead} onChange={e => setLead(t.id, e.target.checked)} />}{t.name}
              </label>))}
            {data.isAdmin && data.team.length === 0 && <span style={muted}>No one has this company as their own yet (Admin → Users).</span>}
          </div>
        </section>
      )}
    </>
  );
}

function CountTable({ rows, openCount }: { rows: CountRow[]; openCount: (id: number) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full" style={{ borderCollapse: "collapse" }}>
        <thead><tr><th style={th}>Count</th><th style={th}>Started</th><th style={th}>Status</th><th style={{ ...th, textAlign: "right" }}>Scanned</th><th style={th}>Not found</th></tr></thead>
        <tbody>{rows.map(c => (
          <tr key={c.id}>
            <td style={td}><button type="button" className="font-bold text-left" style={linkStyle} onClick={() => openCount(c.id)}>{c.title}</button>{c.note && <div className="text-xs" style={muted}>{c.note}</div>}</td>
            <td style={td}>{fmtDate(c.createdAt)}{c.startedBy && <div className="text-xs" style={muted}>{c.startedBy}</div>}</td>
            <td style={td}><span className="text-[11px] font-bold px-2 py-0.5" style={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</span></td>
            <td style={{ ...td, textAlign: "right" }}>{c.scanned}</td>
            <td style={td}>{c.missing == null ? "—" : c.missing === 0 ? "None" : `${c.missing}${c.lost ? ` (${c.lost} marked lost)` : ""}`}</td>
          </tr>))}
        </tbody>
      </table>
    </div>
  );
}

// ── One count ────────────────────────────────────────────────────────────────────────────────

function CountScreen({ slug, id, places, back, header }: { slug: string; id: number; places: Places | null; back: () => void; header: (title: string, line: string, kids: React.ReactNode) => React.ReactNode }) {
  const U = `/api/rentals/counts/${id}`;
  const [v, setV] = useState<CountView | null>(null);
  const [at, setAt] = useState<number | "">("");
  const [flash, setFlash] = useState<Flash | null>(null);
  const [lost, setLost] = useState<Set<number>>(new Set());
  const load = useCallback(async () => { const d = await api<CountView>(U); if (d) { setV(d); setAt(a => a || d.count.location?.id || ""); } }, [U]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the count when it opens
  useEffect(() => { load(); }, [load]);

  async function scan(code: string) {
    const r = await fetch(`${U}/scan`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ barcode: code, place: at || undefined }) }).catch(() => null);
    if (!r) { setFlash({ ok: false, text: "Couldn't reach the Hub. Check your connection and try again." }); return; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setFlash({ ok: false, text: j.error ?? "That didn't scan" }); return; }
    if (j.place) { setAt(j.place.id); setFlash({ ok: true, text: j.message }); return; }
    setFlash({ ok: !j.repeat, text: j.message, notes: j.notes });
    if (j.view) setV(x => (x ? { ...j.view, isLead: x.isLead } : x));
  }
  async function undo(unitId: number, barcode: string) {
    if (!(await confirmDialog(`Take back the scan of ${barcode}? If it was moved here it goes back where it was.`, { confirmLabel: "Take back" }))) return;
    const d = await api<{ view: CountView }>(`${U}/scan?unit=${unitId}`, "DELETE");
    if (d) setV(x => (x ? { ...d.view, isLead: x.isLead } : x));
  }
  async function act(action: string, extra?: Record<string, unknown>) {
    const d = await api<CountView>(U, "PATCH", { action, ...extra });
    if (d) setV(d);
  }
  async function close() {
    if (!v) return;
    const n = lost.size;
    if (!(await confirmDialog(n ? `Close the count and mark ${n} unit${n === 1 ? "" : "s"} as lost? Lost kit can't go out on hires until it's found.` : "Close the count? Nothing will be marked lost.", { confirmLabel: "Close count" }))) return;
    act("close", { decisions: Object.fromEntries([...lost].map(i => [i, "lost"])) });
  }
  async function cancel() {
    if (!(await confirmDialog("Cancel this count? What's been scanned stays recorded, and any kit moved stays where it was found.", { danger: true, confirmLabel: "Cancel count" }))) return;
    act("cancel");
  }

  if (!v) return <>{header("Count", "Loading…", <button type="button" style={btnLine} onClick={back}>← All counts</button>)}</>;
  const { count, progress } = v;
  const byPlace = new Map<string, UnitLite[]>();
  for (const m of v.missing) { const k = m.location ?? "No place"; byPlace.set(k, [...(byPlace.get(k) ?? []), m]); }
  const pct = progress.expected ? Math.round((progress.found / progress.expected) * 100) : 100;
  return (
    <>
      {header(`Count: ${count.title}`, `${STATUS_LABEL[count.status]} · started ${fmtDate(count.createdAt)}${count.startedBy ? ` by ${count.startedBy}` : ""}${count.note ? ` · ${count.note}` : ""}`,
        <button type="button" style={btnLine} onClick={back}>← All counts</button>)}
      <div className="px-4 sm:px-10 pt-6 pb-10 grid gap-6 xl:grid-cols-5 items-start">
        <div className="xl:col-span-2 flex flex-col gap-4 min-w-0">
          <section style={{ ...card, borderTop: "6px solid var(--tws-accent)" }} className="flex flex-col gap-3" aria-label="Progress">
            <div className="flex justify-between items-baseline gap-2 flex-wrap">
              <h2 style={h2}>{progress.found} of {progress.expected} found</h2>
              <span className="text-sm" style={muted}>{progress.scanned} scanned{progress.moved ? ` · ${progress.moved} moved` : ""}{progress.extra ? ` · ${progress.extra} not expected here` : ""}</span>
            </div>
            <div style={{ height: 8, background: "var(--tws-line)" }} aria-hidden="true"><div style={{ width: `${pct}%`, height: 8, background: "var(--tws-accent)" }} /></div>
          </section>
          {count.status === "counting" && (
            <section style={card} className="flex flex-col gap-3" aria-label="Scan">
              <div><label style={lbl} htmlFor="ct-at">Counting at</label><PlacePicker id="ct-at" places={places} value={at} onChange={setAt} empty="Where you are (or scan the place's label)" /></div>
              <ScanBox onScan={scan} placeholder="Scan the kit you find" />
              <FlashBox flash={flash} />
              <p className="text-xs" style={muted}>Scan a place&apos;s label to say where you are. Kit the Hub has somewhere else moves here. Scanning a case counts everything packed in it.</p>
              <div className="flex gap-2 flex-wrap"><button type="button" style={btnSolid} onClick={() => act("finish")}>Finish counting</button><button type="button" style={btnLine} onClick={cancel}>Cancel count</button></div>
            </section>
          )}
          {count.status === "review" && (
            <section style={card} className="flex flex-col gap-3" aria-label="Review">
              <h2 style={h2}>Review</h2>
              {v.missing.length === 0 ? <p className="text-sm">Everything expected was found.</p>
                : <p className="text-sm">{v.missing.length} not found. {v.isLead ? "Tick any that are lost; the rest stay as they are." : "A lead ticks which are lost and closes the count."}</p>}
              <div className="flex gap-2 flex-wrap">
                {v.isLead && <button type="button" style={btnSolid} onClick={close}>Close count{lost.size ? ` (${lost.size} lost)` : ""}</button>}
                <button type="button" style={btnLine} onClick={() => act("reopen")}>Back to counting</button>
                <button type="button" style={btnLine} onClick={cancel}>Cancel count</button>
              </div>
            </section>
          )}
          {count.status === "closed" && v.result && (
            <section style={card} className="flex flex-col gap-2" aria-label="Result">
              <h2 style={h2}>Closed</h2>
              <p className="text-sm">{v.result.found} of {v.result.expected} found{v.result.moved ? `, ${v.result.moved} moved to where they were found` : ""}. {v.result.missing.length ? `${v.result.missing.filter(m => m.decision === "lost").length} marked lost, ${v.result.missing.filter(m => m.decision === "left").length} left as they were.` : "Nothing missing."}</p>
              <p className="text-xs" style={muted}>Closed {fmtDate(count.closedAt)}{count.closedBy ? ` by ${count.closedBy}` : ""}</p>
            </section>
          )}
          {v.away.length > 0 && count.status !== "closed" && (
            <section style={card} className="flex flex-col gap-2" aria-label="Away">
              <h2 style={h2}>Not expected on the shelf ({v.away.length})</h2>
              <ul className="text-sm flex flex-col gap-1">{v.away.map(a => <li key={a.id}><span style={mono}>{a.barcode}</span> {a.product.name} · <span style={muted}>{a.reason}</span></li>)}</ul>
            </section>
          )}
        </div>

        <div className="xl:col-span-3 flex flex-col gap-6 min-w-0">
          {count.status !== "closed" && count.status !== "cancelled" && (
            <section style={card} className="flex flex-col gap-3 min-w-0" aria-label="Not found yet">
              <h2 style={h2}>{count.status === "review" ? "Not found" : "Not found yet"} ({v.missing.length})</h2>
              {v.missing.length === 0 ? <p className="text-sm" style={muted}>Nothing: everything expected has been found.</p> : [...byPlace.entries()].map(([place, list]) => (
                <div key={place} className="flex flex-col gap-1">
                  <h3 className="text-xs font-bold uppercase tracking-wider" style={muted}>{place}</h3>
                  <ul className="flex flex-col">{list.map(m => (
                    <li key={m.id} className="flex gap-3 items-center py-1.5 text-sm" style={{ borderBottom: "1px solid var(--tws-line)" }}>
                      {count.status === "review" && v.isLead && <label className="flex gap-1.5 items-center text-xs font-bold" style={{ color: "var(--tws-bad-ink)" }}>
                        <input type="checkbox" checked={lost.has(m.id)} onChange={e => setLost(s => { const n = new Set(s); if (e.target.checked) n.add(m.id); else n.delete(m.id); return n; })} aria-label={`Mark ${m.barcode} lost`} />Lost</label>}
                      <span style={mono}>{m.barcode}</span><span className="min-w-0">{m.product.name}</span>
                      {m.status === "repair" && <span className="text-xs" style={muted}>In repair (in-house)</span>}
                    </li>))}
                  </ul>
                </div>
              ))}
            </section>
          )}
          {count.status === "closed" && v.result && v.result.missing.length > 0 && (
            <section style={card} className="flex flex-col gap-3 min-w-0" aria-label="Not found">
              <h2 style={h2}>Not found ({v.result.missing.length})</h2>
              <div className="overflow-x-auto"><table className="w-full" style={{ borderCollapse: "collapse" }}>
                <thead><tr><th style={th}>Barcode</th><th style={th}>Kit</th><th style={th}>Was at</th><th style={th}>Decided</th></tr></thead>
                <tbody>{v.result.missing.map(m => <tr key={m.unitId}><td style={{ ...td, ...mono }}>{m.barcode}</td><td style={td}>{m.product}</td><td style={td}>{m.location ?? "—"}</td><td style={td}>{m.decision === "lost" ? <strong style={{ color: "var(--tws-bad-ink)" }}>Marked lost</strong> : "Left as it was"}</td></tr>)}</tbody>
              </table></div>
            </section>
          )}
          <section style={card} className="flex flex-col gap-3 min-w-0" aria-label="Scanned">
            <h2 style={h2}>Scanned ({v.scans.length})</h2>
            {v.scans.length === 0 ? <p className="text-sm" style={muted}>Nothing scanned yet.</p> : (
              <div className="overflow-x-auto"><table className="w-full" style={{ borderCollapse: "collapse" }}>
                <thead><tr><th style={th}>Barcode</th><th style={th}>Kit</th><th style={th}>Found at</th><th style={th}>Notes</th>{count.status === "counting" && <th style={th}><span className="sr-only">Take back</span></th>}</tr></thead>
                <tbody>{v.scans.map(s => (
                  <tr key={s.id}>
                    <td style={{ ...td, ...mono }}>{s.barcode}</td>
                    <td style={td}>{s.product.name}{s.inCase && <span className="text-xs" style={muted}> · in its case</span>}</td>
                    <td style={td}>{s.at ?? "—"}</td>
                    <td style={td} className="text-xs">
                      {s.movedFrom && <div className="font-bold" style={{ color: "var(--tws-accent-ink)" }}>Found somewhere else: moved from {s.movedFrom}</div>}
                      {s.extra && !s.movedFrom && <div className="font-bold">Not expected in this count</div>}
                      {s.note && <div>{s.note}</div>}
                      {s.by && <div style={muted}>{s.by}</div>}
                    </td>
                    {count.status === "counting" && <td style={td}><button type="button" className="text-xs font-semibold" style={{ color: "var(--tws-bad-ink)" }} onClick={() => undo(s.unitId, s.barcode)}>Take back</button></td>}
                  </tr>))}
                </tbody>
              </table></div>
            )}
          </section>
          <p className="text-xs" style={muted}><Link href={`/spaces/${slug}/kit`} style={linkStyle}>Kit</Link> shows every unit&apos;s place; a unit marked lost that turns up in a count goes back in stock.</p>
        </div>
      </div>
    </>
  );
}

// ── Places ───────────────────────────────────────────────────────────────────────────────────

function PlacesTab({ S, slug, places, reload }: { S: string; slug: string; places: Places | null; reload: () => void }) {
  const [site, setSite] = useState<{ name: string; address: string } | null>(null);
  const [adding, setAdding] = useState<Record<number, string>>({});
  const [old, setOld] = useState<{ siteId: number | ""; picked: Set<string> }>({ siteId: "", picked: new Set() });
  const [showOld, setShowOld] = useState(false);

  async function addSite(e: React.FormEvent) {
    e.preventDefault();
    if (site && await api(`${S}/locations`, "POST", site)) { setSite(null); reload(); }
  }
  async function addPlaces(siteId: number) {
    const r = await api<{ added: Place[]; skipped: string[] }>(`${S}/locations`, "POST", { siteId, names: adding[siteId] ?? "" });
    if (r) { setAdding(a => ({ ...a, [siteId]: "" })); reload(); }
  }
  // Renames and stops say they're saving and saved (round 4 audit: they gave no sign)
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const patchAny = async (url: string, what: string, body: Record<string, unknown>) => {
    setSaveNote(`Saving ${what}…`);
    const ok = await api(url, "PATCH", body);
    setSaveNote(ok ? `✓ Saved ${what}` : null);
    if (ok) reload();
  };
  const patchSite = (s: Site, body: Record<string, unknown>) => patchAny(`/api/rentals/sites/${s.id}`, s.name, body);
  const patchPlace = (l: Place, body: Record<string, unknown>) => patchAny(`/api/rentals/locations/${l.id}`, l.name, body);
  async function delPlace(l: Place) {
    if (!(await confirmDialog(`Delete ${l.name}? This can't be undone. Places used in past counts can only be stopped.`, { danger: true, confirmLabel: "Delete" }))) return;
    if (await api(`/api/rentals/locations/${l.id}`, "DELETE")) reload();
  }
  async function delSite(s: Site) {
    if (!(await confirmDialog(`Delete the site ${s.name} and its places? This can't be undone.`, { danger: true, confirmLabel: "Delete" }))) return;
    if (await api(`/api/rentals/sites/${s.id}`, "DELETE")) reload();
  }
  async function convert() {
    if (!old.siteId || !old.picked.size) return;
    const r = await api<{ places: number; units: number }>(`${S}/locations/old-shelves`, "POST", { siteId: old.siteId, texts: [...old.picked] });
    if (r) { setOld({ siteId: old.siteId, picked: new Set() }); reload(); }
  }

  if (!places) return <p className="text-sm" style={muted}>Loading…</p>;
  const live = places.sites.filter(s => !s.archived), stopped = places.sites.filter(s => s.archived);
  return (
    <>
      <div className="flex gap-3 flex-wrap items-center">
        <button type="button" style={btnSolid} onClick={() => setSite({ name: "", address: "" })}>+ Add a site</button>
        {places.noPlace > 0 && <span className="text-sm" style={muted}>{places.noPlace} unit{places.noPlace === 1 ? " has" : "s have"} no place yet: set them on Kit, or with Move kit.</span>}
        <span role="status" className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }}>{saveNote ?? ""}</span>
      </div>
      {site && (
        <form onSubmit={addSite} style={card} className="flex gap-3 flex-wrap items-end" aria-label="Add a site">
          <div className="min-w-[200px]"><label style={lbl} htmlFor="st-name">Site name</label><input id="st-name" autoFocus style={input} maxLength={80} value={site.name} onChange={e => setSite({ ...site, name: e.target.value })} placeholder="e.g. Main warehouse" /></div>
          <div className="flex-1 min-w-[220px]"><label style={lbl} htmlFor="st-addr">Address (optional)</label><input id="st-addr" style={input} maxLength={300} value={site.address} onChange={e => setSite({ ...site, address: e.target.value })} /></div>
          <button type="submit" style={btnSolid}>Add site</button><button type="button" style={btnLine} onClick={() => setSite(null)}>Cancel</button>
        </form>
      )}
      {places.oldShelves.length > 0 && live.length > 0 && (
        <section style={card} className="flex flex-col gap-3" aria-label="Typed shelves">
          <div className="flex justify-between gap-2 flex-wrap items-baseline">
            <h2 style={h2}>Shelves typed on units ({places.oldShelves.length})</h2>
            <button type="button" className="text-sm font-semibold" style={linkStyle} onClick={() => setShowOld(x => !x)}>{showOld ? "Hide" : "Turn them into places"}</button>
          </div>
          {showOld && <>
            <p className="text-sm" style={muted}>Pick the shelves and a site: each becomes a place there, and its units go in it.</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1">{places.oldShelves.map(o => (
              <label key={o.text} className="text-sm flex gap-1.5 items-center"><input type="checkbox" checked={old.picked.has(o.text)} onChange={e => setOld(x => { const p = new Set(x.picked); if (e.target.checked) p.add(o.text); else p.delete(o.text); return { ...x, picked: p }; })} />{o.text} <span style={muted}>({o.units})</span></label>))}
            </div>
            <div className="flex gap-2 flex-wrap items-end">
              <div><label style={lbl} htmlFor="old-site">Into site</label><select id="old-site" style={{ ...input, width: "auto" }} value={old.siteId} onChange={e => setOld({ ...old, siteId: e.target.value ? Number(e.target.value) : "" })}><option value="">Pick a site</option>{live.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
              <button type="button" style={btnSolid} disabled={!old.siteId || !old.picked.size} onClick={convert}>Make {old.picked.size || ""} place{old.picked.size === 1 ? "" : "s"}</button>
            </div>
          </>}
        </section>
      )}
      {live.length === 0 && !site && <section style={card}><p className="text-sm" style={muted}>No sites yet. Add the warehouse (and any other store), then its bays and shelves.</p></section>}
      {live.map(s => (
        <section key={s.id} style={card} className="flex flex-col gap-3 min-w-0" aria-label={s.name}>
          <div className="flex justify-between gap-3 flex-wrap items-end">
            <div className="flex flex-col gap-1 min-w-0">
              <input aria-label="Site name" defaultValue={s.name} maxLength={80} onBlur={e => e.target.value.trim() && e.target.value.trim() !== s.name && patchSite(s, { name: e.target.value })} style={{ ...input, fontSize: 18, fontWeight: 800, border: "1px solid transparent", padding: "2px 4px" }} />
              <input aria-label={`Address of ${s.name}`} defaultValue={s.address ?? ""} maxLength={300} placeholder="Address" onBlur={e => e.target.value !== (s.address ?? "") && patchSite(s, { address: e.target.value })} style={{ ...input, fontSize: 13, border: "1px solid transparent", padding: "2px 4px" }} />
            </div>
            <div className="flex gap-3 flex-wrap items-center text-sm">
              <Link href={`/spaces/${slug}/stock/labels?site=${s.id}`} style={btnLine}>Print labels</Link>
              <button type="button" className="font-semibold" style={muted} onClick={() => patchSite(s, { archived: true })}>Stop using</button>
              <button type="button" className="font-semibold" style={{ color: "var(--tws-bad-ink)" }} onClick={() => delSite(s)}>Delete</button>
            </div>
          </div>
          {s.locations.length > 0 && (
            <div className="overflow-x-auto"><table className="w-full" style={{ borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Place</th><th style={th}>Label</th><th style={{ ...th, textAlign: "right" }}>Units</th><th style={th}><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{s.locations.map(l => (
                <tr key={l.id} style={l.archived ? { opacity: 0.55 } : undefined}>
                  <td style={td}><input aria-label={`Name of ${l.name}`} defaultValue={l.name} maxLength={80} onBlur={e => e.target.value.trim() && e.target.value.trim() !== l.name && patchPlace(l, { name: e.target.value })} style={{ ...input, padding: "4px 6px" }} /></td>
                  <td style={{ ...td, ...mono }}>{l.code}</td>
                  <td style={{ ...td, textAlign: "right" }}>{l.units}</td>
                  <td style={td} className="whitespace-nowrap text-xs">
                    {l.archived ? <button type="button" className="font-semibold" style={linkStyle} onClick={() => patchPlace(l, { archived: false })}>Use again</button>
                      : <button type="button" className="font-semibold" style={muted} onClick={() => patchPlace(l, { archived: true })}>Stop using</button>}
                    {l.units === 0 && <button type="button" className="font-semibold ml-3" style={{ color: "var(--tws-bad-ink)" }} onClick={() => delPlace(l)}>Delete</button>}
                  </td>
                </tr>))}
              </tbody>
            </table></div>
          )}
          <div className="flex gap-2 flex-wrap items-end">
            <div className="flex-1 min-w-[240px]"><label style={lbl} htmlFor={`add-${s.id}`}>Add places, one a line</label>
              <textarea id={`add-${s.id}`} rows={2} style={input} value={adding[s.id] ?? ""} onChange={e => setAdding(a => ({ ...a, [s.id]: e.target.value }))} placeholder={"Bay A · Shelf 1\nBay A · Shelf 2"} /></div>
            <button type="button" style={btnLine} disabled={!(adding[s.id] ?? "").trim()} onClick={() => addPlaces(s.id)}>Add</button>
          </div>
        </section>
      ))}
      {stopped.length > 0 && (
        <section style={card} className="flex flex-col gap-2" aria-label="Sites not in use">
          <h2 style={h2}>Sites not in use</h2>
          <ul className="text-sm flex flex-col gap-1">{stopped.map(s => <li key={s.id} className="flex gap-3">{s.name}<button type="button" className="font-semibold" style={linkStyle} onClick={() => patchSite(s, { archived: false })}>Use again</button></li>)}</ul>
        </section>
      )}
    </>
  );
}

// ── Move kit ─────────────────────────────────────────────────────────────────────────────────

function MoveKit({ S, places, reload }: { S: string; places: Places | null; reload: () => void }) {
  const [to, setTo] = useState<number | "">("");
  const [log, setLog] = useState<Flash[]>([]);
  async function scan(code: string) {
    const r = await fetch(`${S}/move`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ barcode: code, place: to || undefined }) }).catch(() => null);
    if (!r) { setLog(l => [{ ok: false, text: "Couldn't reach the Hub. Check your connection and try again." }, ...l].slice(0, 30)); return; }
    const j = await r.json().catch(() => ({}));
    if (j.place) setTo(j.place.id);
    setLog(l => [{ ok: r.ok, text: r.ok ? j.message : (j.error ?? "That didn't move") }, ...l].slice(0, 30));
    if (r.ok && !j.place) reload();
  }
  return (
    <section style={{ ...card, borderTop: "6px solid var(--tws-accent)" }} className="flex flex-col gap-3 max-w-2xl" aria-label="Move kit">
      <h2 style={h2}>Move kit</h2>
      <p className="text-sm" style={muted}>Scan the place&apos;s label (or pick it), then scan each thing going there. A case brings everything packed in it.</p>
      <div><label style={lbl} htmlFor="mv-to">Moving to</label><PlacePicker id="mv-to" places={places} value={to} onChange={setTo} empty="Scan or pick a place" /></div>
      <ScanBox onScan={scan} placeholder={to ? "Scan kit going here" : "Scan a place's label"} />
      {log.length > 0 && <ul className="flex flex-col gap-1" aria-live="polite">{log.map((f, i) => <li key={i}><FlashBox flash={f} /></li>)}</ul>}
    </section>
  );
}
