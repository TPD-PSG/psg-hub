"use client";

// Assets stage 8 (15 Dec 2026): scan kit out to a show or site and back; what's out now; and moves
// between Assets and Kit and stock.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import CameraScanner from "@/components/rentals/CameraScanner";
import { promptDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { ASSET_TYPES } from "@/lib/assetsCore";
import { MOVE_DIRECTIONS } from "@/lib/assetOutsCore";
import { btn, btnMain, card, inp, lbl, muted, send } from "../ui";

type Out = { id: number; where: string; outAt: string; outByName: string | null; dueBack: string | null; backAt: string | null; overdue: boolean; production: { id: number; name: string } | null; asset: { id: number; number: string; name: string } };
type Move = { id: number; direction: string; label: string; reason: string; status: string; requestedAt: string; requestedByName: string | null; decidedByName: string | null; decisionNote: string | null; financeNeeded: boolean; financeDoneAt: string | null };
type Data = { out: Out[]; shows: { id: number; name: string; startDate: string | null; endDate: string | null }[]; products: { id: number; name: string; entityId: number }[]; moves: { list: Move[]; isDirector: boolean; isFinance: boolean } };
type Result = { number: string; ok: boolean; name?: string; message: string };

export default function OutView() {
  const show = useSearchParams().get("show");
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<"out" | "back">("out");
  const [target, setTarget] = useState({ productionId: show ?? "", site: "", dueBack: "" });
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    const r = await fetch(`/api/assets/out${show ? `?show=${encodeURIComponent(show)}` : ""}`);
    if (!r.ok) throw new Error();
    return (await r.json()) as Data;
  }, [show]);
  useEffect(() => {
    let live = true;
    load().then(j => { if (live) setD(j); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [load]);
  const reload = async () => setD(await load().catch(() => d));

  async function scan(raw: string) {
    const numbers = raw.trim();
    if (!numbers) return;
    setBusy(true);
    try {
      const j = await send("/api/assets/out", "POST", mode === "out" ? { action: "out", numbers, ...target } : { action: "back", numbers });
      if (j) { setResults(r => [...(j.results as Result[]), ...r].slice(0, 50)); setCode(""); await reload(); }
    } finally { setBusy(false); box.current?.focus(); }
  }
  async function decide(m: Move, approve: boolean) {
    const note = approve ? null : await promptDialog("Why not?");
    if (!approve && !note) return;
    const j = await send(`/api/assets/moves/${m.id}`, "POST", { decide: { approve, note } });
    if (j) await reload();
  }
  async function sageDone(m: Move) { if (await send(`/api/assets/moves/${m.id}`, "POST", { financeDone: true })) await reload(); }

  if (failed) return <p className="text-sm" style={{ color: "#FFB4A8" }}>This page didn&apos;t load. Refresh to try again.</p>;
  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const ready = mode === "back" || !!target.productionId || !!target.site.trim();
  const groups = new Map<string, Out[]>();
  for (const o of d.out) groups.set(o.where, [...(groups.get(o.where) ?? []), o]);
  const showName = show ? d.shows.find(s => String(s.id) === show)?.name : null;

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Scan kit out or back">
        <div className="flex gap-2" role="group" aria-label="Out or back">
          {(["out", "back"] as const).map(m => <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} style={mode === m ? btnMain : btn}>{m === "out" ? "Scan out" : "Scan back"}</button>)}
        </div>
        {mode === "out" && (
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
            <label className={lbl}>To the show
              <select value={target.productionId} onChange={e => setTarget(t => ({ ...t, productionId: e.target.value, site: "" }))} style={inp}>
                <option value="">Not one of our shows…</option>
                {d.shows.map(s => <option key={s.id} value={s.id}>{s.name}{s.endDate ? ` (get-out ${fmtDate(s.endDate)})` : ""}</option>)}
              </select>
            </label>
            {!target.productionId && <label className={lbl}>Or where it&apos;s going<input value={target.site} onChange={e => setTarget(t => ({ ...t, site: e.target.value }))} placeholder="e.g. Unit 2, a client's site" style={inp} maxLength={160} /></label>}
            <label className={lbl}>Due back{target.productionId ? " (blank = the show's last day)" : ""}<input type="date" value={target.dueBack} onChange={e => setTarget(t => ({ ...t, dueBack: e.target.value }))} style={inp} /></label>
          </div>
        )}
        <form onSubmit={e => { e.preventDefault(); void scan(code); }} className="flex flex-wrap gap-2 items-end">
          <label className={lbl} style={{ flex: "1 1 16rem" }}>{mode === "out" ? "Scan a QR label, or type asset numbers" : "Scan it back, or type asset numbers"}
            <input ref={box} value={code} onChange={e => setCode(e.target.value)} disabled={!ready} autoComplete="off" inputMode="search" placeholder="e.g. A-0012" style={{ ...inp, fontSize: 16 }} />
          </label>
          <button type="submit" disabled={busy || !ready || !code.trim()} style={btnMain}>{mode === "out" ? "Send out" : "Mark back"}</button>
          {!camera && <button type="button" disabled={!ready} onClick={() => setCamera(true)} style={btn}>Use camera</button>}
        </form>
        {!ready && <span className="text-xs" style={muted}>Pick the show, or type where it&apos;s going, first.</span>}
        {camera && <CameraScanner kind="qr" onCode={c => void scan(c.split("/").pop() ?? c)} onClose={() => setCamera(false)} />}
        {results.length > 0 && (
          <ul className="m-0 pl-0 list-none text-sm space-y-1" aria-live="polite">
            {results.map((r, i) => <li key={i} style={{ color: r.ok ? "#7FE0A8" : "#FFB4A8" }}>{r.number}{r.name ? ` ${r.name}` : ""}: {r.message}</li>)}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2" aria-label="Kit out now">
        <div className="flex justify-between items-baseline gap-2 flex-wrap">
          <h2 className="text-lg font-bold text-white m-0">{showName ? `${showName}: company kit` : "Out now"}</h2>
          {show && <Link href="/assets/out" className="text-sm" style={{ color: "#C9D2F0" }}>Everything out</Link>}
        </div>
        {!d.out.length && <p className="text-sm m-0" style={muted}>Nothing out{showName ? " on this show" : ""}.</p>}
        {[...groups.entries()].map(([where, list]) => (
          <div key={where} className="rounded-lg border p-3" style={card}>
            <strong className="text-white">{where}</strong> <span className="text-sm" style={muted}>· {list.filter(o => !o.backAt).length} out</span>
            <ul className="m-0 mt-1 pl-0 list-none text-sm space-y-1">
              {list.map(o => (
                <li key={o.id} style={{ color: o.backAt ? "var(--psg-muted)" : o.overdue ? "#FFB4A8" : "white" }}>
                  <Link href={`/assets/${encodeURIComponent(o.asset.number)}`} style={{ color: "inherit" }}>{o.asset.number} {o.asset.name}</Link>
                  <span style={muted}> · out {fmtDate(o.outAt)}{o.outByName ? ` by ${o.outByName}` : ""}</span>
                  {o.backAt ? <span> · back {fmtDate(o.backAt)}</span> : o.overdue ? <strong> · not back: due {fmtDate(o.dueBack!)}</strong> : o.dueBack ? <span style={muted}> · due back {fmtDate(o.dueBack)}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <Moves d={d} onDone={reload} decide={decide} sageDone={sageDone} />
    </div>
  );
}

function Moves({ d, onDone, decide, sageDone }: { d: Data; onDone: () => Promise<void>; decide: (m: Move, ok: boolean) => Promise<void>; sageDone: (m: Move) => Promise<void> }) {
  const [f, setF] = useState({ barcode: "", type: "power_tool", reason: "" });
  const [busy, setBusy] = useState(false);
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try { if (await send("/api/assets/moves", "POST", { toAsset: f })) { setF({ barcode: "", type: "power_tool", reason: "" }); await onDone(); } } finally { setBusy(false); }
  }
  const open = d.moves.list.filter(m => m.status === "pending" || (m.status === "approved" && m.financeNeeded && !m.financeDoneAt));
  return (
    <section id="moves" className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Moving kit">
      <h2 className="text-lg font-bold text-white m-0">Moving kit between Assets and Kit and stock</h2>
      <p className="text-sm m-0" style={muted}>The item keeps its QR label and its history. A director approves the move; Finance is told if its Sage fixed asset needs changing. To move an asset into Kit and stock, use Move to Kit and stock on the asset&apos;s page.</p>
      <form onSubmit={ask} className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <label className={lbl}>Kit barcode<input value={f.barcode} onChange={e => setF(x => ({ ...x, barcode: e.target.value }))} required style={inp} maxLength={40} /></label>
        <label className={lbl}>Asset type<select value={f.type} onChange={e => setF(x => ({ ...x, type: e.target.value }))} style={inp}>{Object.entries(ASSET_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className={lbl}>Why<input value={f.reason} onChange={e => setF(x => ({ ...x, reason: e.target.value }))} required placeholder="e.g. no longer hired out, used in the workshop" style={inp} maxLength={1000} /></label>
        <span className="flex items-end"><button type="submit" disabled={busy} style={btn}>Ask to move it into Assets</button></span>
      </form>
      {open.map(m => (
        <div key={m.id} className="rounded p-2 flex flex-wrap justify-between gap-2" style={{ background: "rgba(255,255,255,0.04)" }}>
          <span className="text-sm text-white"><strong>{m.label}</strong><span className="block text-xs" style={muted}>{MOVE_DIRECTIONS[m.direction as keyof typeof MOVE_DIRECTIONS]} · {m.reason} · asked by {m.requestedByName ?? "—"} {fmtDate(m.requestedAt)}{m.status === "approved" ? ` · approved by ${m.decidedByName}: Sage to update` : ""}</span></span>
          <span className="flex gap-2">
            {m.status === "pending" && d.moves.isDirector && <><button type="button" onClick={() => void decide(m, true)} style={btnMain}>Approve</button><button type="button" onClick={() => void decide(m, false)} style={btn}>Turn it down</button></>}
            {m.status === "pending" && !d.moves.isDirector && <span className="text-xs" style={muted}>Waiting for a director</span>}
            {m.status === "approved" && d.moves.isFinance && <button type="button" onClick={() => void sageDone(m)} style={btn}>Sage updated</button>}
          </span>
        </div>
      ))}
      {d.moves.list.filter(m => !open.includes(m)).slice(0, 10).map(m => (
        <span key={m.id} className="text-xs" style={muted}>{m.label}: {m.status === "approved" ? `moved, approved by ${m.decidedByName}` : `turned down by ${m.decidedByName}${m.decisionNote ? ` (${m.decisionNote})` : ""}`}</span>
      ))}
    </section>
  );
}
