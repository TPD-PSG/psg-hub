"use client";

// Assets stage 9 (15 Dec 2026): the stock check on a phone. Pick the location you're standing in, scan
// every label (camera or scanner), see what's still to find there, then the next location. Admins and
// keepers start and close it; on closing, what's missing is listed with Found buttons.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import CameraScanner from "@/components/rentals/CameraScanner";
import { confirmDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { NO_PLACE, OUT_ON_SHOWS, WITH_PEOPLE, type CountResult } from "@/lib/assetCountCore";
import { btn, btnMain, card, inp, lbl, muted, send } from "../ui";

type Group = { name: string; expected: number; found: number; items: { id: number; number: string; name: string; found: boolean; note: string | null }[] };
type View = {
  count: { id: number; name: string; status: string; startedAt: string; startedByName: string | null; closedAt: string | null; closedByName: string | null };
  expected: number; found: number; groups: Group[]; extra: number; result: CountResult | null; missing: { id: number; number: string; name: string; location: string | null; status: string; found: boolean }[]; canRun: boolean;
};
type List = { list: { id: number; name: string; status: string; startedAt: string; closedAt: string | null }[]; canRun: boolean; companies: { id: number; name: string }[] };
type Scan = { ok: boolean; number: string; name?: string; message: string; wrongPlace?: string | null };
const HELD = new Set([WITH_PEOPLE, OUT_ON_SHOWS]);

export default function CountView() {
  const router = useRouter();
  const cParam = useSearchParams().get("c");
  const [list, setList] = useState<List | null>(null);
  const [v, setV] = useState<View | null>(null);
  const [failed, setFailed] = useState(false);
  const [place, setPlace] = useState("");
  const [other, setOther] = useState("");
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const [log, setLog] = useState<Scan[]>([]);
  const [busy, setBusy] = useState(false);
  const [start, setStart] = useState({ entityId: "", name: "" });
  const box = useRef<HTMLInputElement>(null);

  const loadList = useCallback(async () => { const r = await fetch("/api/assets/count"); if (!r.ok) throw new Error(); return (await r.json()) as List; }, []);
  const loadView = useCallback(async (id: number) => { const r = await fetch(`/api/assets/count/${id}`); if (!r.ok) throw new Error(); return (await r.json()) as View; }, []);
  useEffect(() => {
    let live = true;
    loadList().then(async l => {
      if (!live) return;
      setList(l);
      const id = cParam ? Number(cParam) : l.list.find(c => c.status === "counting")?.id;
      if (id) { const d = await loadView(id); if (live) setV(d); }
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [cParam, loadList, loadView]);

  const where = place === "__other" ? other.trim() : place === NO_PLACE ? "" : place;
  async function scan(raw: string, moveHere = false) {
    if (!v || !raw.trim()) return;
    setBusy(true);
    try {
      const j = await send(`/api/assets/count/${v.count.id}`, "POST", { scan: { number: raw, location: where, moveHere } });
      if (j) { setLog(l => [j.scan as Scan, ...l].slice(0, 30)); setCode(""); setV(await loadView(v.count.id)); }
    } finally { setBusy(false); box.current?.focus(); }
  }
  async function begin(e: React.FormEvent) {
    e.preventDefault();
    const j = await send("/api/assets/count", "POST", start);
    if (j) router.push(`/assets/count?c=${j.count.id}`);
  }
  async function close() {
    if (!v) return;
    const left = v.groups.filter(g => !HELD.has(g.name)).reduce((t, g) => t + g.expected - g.found, 0);
    if (!(await confirmDialog(left ? `${left} item${left === 1 ? " hasn't" : "s haven't"} been found. Close the check and flag ${left === 1 ? "it" : "them"} to the keepers?` : "Close the stock check?", { confirmLabel: "Close it" }))) return;
    const j = await send(`/api/assets/count/${v.count.id}`, "POST", { close: true });
    if (j) setV(j);
  }
  async function found(id: number) { if (!v) return; const j = await send(`/api/assets/count/${v.count.id}`, "POST", { found: id }); if (j) setV(j); }

  if (failed) return <p className="text-sm" style={{ color: "#FFB4A8" }}>The stock check didn&apos;t load. Refresh to try again.</p>;
  if (!list) return <p className="text-sm" style={muted}>Loading…</p>;

  if (!v) return (
    <div className="flex flex-col gap-3">
      {list.canRun ? (
        <form onSubmit={begin} className="rounded-lg border p-4 flex flex-col gap-2" style={card}>
          <strong className="text-white">Start a stock check</strong>
          <label className={lbl}>Company<select value={start.entityId} onChange={e => setStart(s => ({ ...s, entityId: e.target.value }))} style={inp}><option value="">Both companies</option>{list.companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className={lbl}>Name (optional)<input value={start.name} onChange={e => setStart(s => ({ ...s, name: e.target.value }))} placeholder="e.g. Stock check March 2027" style={inp} maxLength={120} /></label>
          <span><button type="submit" style={btnMain}>Start</button></span>
        </form>
      ) : <p className="text-sm m-0" style={muted}>No stock check going at the moment. Admins and the asset keepers start one.</p>}
      {list.list.length > 0 && (
        <div className="flex flex-col gap-1">
          <strong className="text-white text-sm">Past checks</strong>
          {list.list.map(c => <button key={c.id} type="button" onClick={() => router.push(`/assets/count?c=${c.id}`)} className="text-left text-sm underline" style={{ background: "none", border: 0, color: "#C9D2F0", padding: 0 }}>{c.name} · {c.status === "counting" ? "going now" : `closed ${fmtDate(c.closedAt!)}`}</button>)}
        </div>
      )}
    </div>
  );

  const counting = v.count.status === "counting";
  const places = v.groups.filter(g => !HELD.has(g.name));
  const here = v.groups.find(g => g.name === (place === "__other" ? other.trim() : place));
  const pct = v.expected ? Math.round((v.found / v.expected) * 100) : 0;
  return (
    <div className="flex flex-col gap-3" style={{ maxWidth: 720 }}>
      <section className="rounded-lg border p-3 flex flex-col gap-2" style={card}>
        <div className="flex justify-between gap-2 flex-wrap items-baseline">
          <strong className="text-white">{v.count.name}</strong>
          <span className="text-sm" style={muted}>{v.found} of {v.expected} found{v.extra ? ` · ${v.extra} extra` : ""}</span>
        </div>
        <div style={{ height: 8, borderRadius: 4, background: "rgba(255,255,255,0.1)" }} aria-hidden><div style={{ width: `${pct}%`, height: 8, borderRadius: 4, background: "#7FE0A8" }} /></div>
        {!counting && <span className="text-sm" style={muted}>Closed {fmtDate(v.count.closedAt!)}{v.count.closedByName ? ` by ${v.count.closedByName}` : ""}.</span>}
      </section>

      {counting && (
        <section className="rounded-lg border p-3 flex flex-col gap-2" style={card} aria-label="Scan">
          <label className={lbl}>Where you are
            <select value={place} onChange={e => setPlace(e.target.value)} style={{ ...inp, fontSize: 16 }}>
              <option value="">Pick the location…</option>
              {places.map(g => <option key={g.name} value={g.name}>{g.name} ({g.found}/{g.expected})</option>)}
              <option value="__other">Somewhere else…</option>
            </select>
          </label>
          {place === "__other" && <input value={other} onChange={e => setOther(e.target.value)} placeholder="Type the location" style={{ ...inp, fontSize: 16 }} aria-label="Location" maxLength={160} />}
          <form onSubmit={e => { e.preventDefault(); void scan(code); }} className="flex gap-2 flex-wrap items-end">
            <input ref={box} value={code} onChange={e => setCode(e.target.value)} disabled={!place} autoComplete="off" inputMode="search" placeholder="Scan a label or type its number" aria-label="Asset number" style={{ ...inp, fontSize: 18, flex: "1 1 12rem" }} />
            <button type="submit" disabled={busy || !place || !code.trim()} style={btnMain}>Count</button>
            {!camera && <button type="button" disabled={!place} onClick={() => setCamera(true)} style={{ ...btn, fontSize: 16 }}>Camera</button>}
          </form>
          {camera && <CameraScanner kind="qr" onCode={c => void scan(c)} onClose={() => setCamera(false)} />}
          {log.length > 0 && (
            <ul className="m-0 pl-0 list-none text-sm space-y-1" aria-live="polite">
              {log.map((s, i) => (
                <li key={i} style={{ color: !s.ok ? "#FFB4A8" : s.wrongPlace ? "#F2C46B" : "#7FE0A8" }}>
                  {s.number}{s.name ? ` ${s.name}` : ""}: {s.message}
                  {i === 0 && s.wrongPlace && where && <> <button type="button" onClick={() => void send(`/api/assets/count/${v.count.id}`, "POST", { scan: { number: s.number, location: where, moveHere: true } }).then(() => loadView(v.count.id).then(setV))} style={{ ...btn, padding: "2px 8px" }}>It lives here now</button></>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {counting && here && here.items.some(i => !i.found) && (
        <section className="rounded-lg border p-3" style={card} aria-label="Still to find here">
          <strong className="text-white text-sm">Still to find in {here.name}</strong>
          <ul className="m-0 mt-1 pl-0 list-none text-sm space-y-1">{here.items.filter(i => !i.found).map(i => <li key={i.id} className="text-white">{i.number} {i.name}</li>)}</ul>
        </section>
      )}

      <section className="flex flex-col gap-2" aria-label="By location">
        {v.groups.map(g => (
          <details key={g.name} className="rounded-lg border p-3" style={card}>
            <summary className="cursor-pointer text-sm"><strong className="text-white">{g.name}</strong> <span style={{ color: g.found === g.expected ? "#7FE0A8" : "var(--psg-muted)" }}>{g.found}/{g.expected}</span>{HELD.has(g.name) && <span style={muted}> · on the Hub as {g.name === WITH_PEOPLE ? "issued to someone" : "out on a show"}: scan them if you see them</span>}</summary>
            <ul className="m-0 mt-2 pl-0 list-none text-sm space-y-1">{g.items.map(i => <li key={i.id} style={{ color: i.found ? "#7FE0A8" : "white" }}>{i.found ? "✓ " : ""}{i.number} {i.name}{i.note ? <span style={muted}> · {i.note}</span> : null}</li>)}</ul>
          </details>
        ))}
      </section>

      {counting && v.canRun && <span><button type="button" onClick={() => void close()} style={btn}>Close the stock check</button></span>}

      {!counting && v.missing.length > 0 && (
        <section className="rounded-lg border p-3 flex flex-col gap-2" style={{ ...card, borderColor: "#FFB4A8" }} aria-label="Missing">
          <strong className="text-white">Not found ({v.missing.filter(m => !m.found).length})</strong>
          <span className="text-xs" style={muted}>Each is in the keepers&apos; Waiting on you until it&apos;s found, or reported lost on its page.</span>
          {v.missing.map(m => (
            <span key={m.id} className="text-sm flex flex-wrap gap-2 items-center" style={{ color: m.found ? "#7FE0A8" : "white" }}>
              <a href={`/assets/${encodeURIComponent(m.number)}`} style={{ color: "inherit" }}>{m.number} {m.name}</a>{m.location ? <span style={muted}>· {m.location}</span> : null}
              {m.found ? <span>· found</span> : m.status === "lost" ? <span style={muted}>· reported lost</span> : <button type="button" onClick={() => void found(m.id)} style={{ ...btn, padding: "2px 8px" }}>Found it</button>}
            </span>
          ))}
        </section>
      )}
      {!counting && <span><button type="button" onClick={() => router.push("/assets/count?c=")} style={btn}>All stock checks</button></span>}
    </div>
  );
}
