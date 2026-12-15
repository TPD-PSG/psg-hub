"use client";

// Assets stage 7 (15 Dec 2026): on an asset's page. Report a fault (the warranty is checked first) and
// follow the repair; ask to dispose of it (a director approves; IT kit needs its data-wipe certificate;
// Finance closes it in Sage); report it lost or stolen and work through the steps.
import { useEffect, useState } from "react";
import { fmtDate, fmtDateTime, fmtMoney } from "@/lib/format";
import { BREACH, DISPOSAL_METHODS, LOSS_KINDS, REPAIR_STATUS, repairOpen } from "@/lib/assetCareCore";
import { londonToday } from "@/lib/today";
import { promptDialog } from "@/components/Dialogs";
import { btn, btnMain, card, fileAsDataUrl, inp, lbl, muted, send, type AssetRow } from "./ui";

type Repair = { id: number; fault: string; reportedAt: string; reportedByName: string | null; underWarranty: boolean; warrantyClaim: boolean; fixer: string | null; cost: number | null; status: string; closedAt: string | null; notes: string | null };
type Disposal = { id: number; method: string; reason: string; saleValue: number | null; recycler: string | null; status: string; requestedAt: string; requestedByName: string | null; decidedAt: string | null; decidedByName: string | null; decisionNote: string | null; wipeName: string | null; wipeAt: string | null; sageClosedAt: string | null; sageClosedBy: string | null };
type Loss = { id: number; kind: string; happenedAt: string; place: string | null; details: string; personalData: boolean; reportedAt: string; reportedByName: string | null; breach: string | null; breachNote: string | null; breachByName: string | null; policeRef: string | null; insuranceRef: string | null; lockedAt: string | null; accessCutAt: string | null; closedAt: string | null; foundAt: string | null; breachDue: string | null; steps: { key: string; label: string; done: boolean }[] };
type Care = { asset: AssetRow | null; repairs: { list: Repair[]; total: number }; disposals: Disposal[]; losses: Loss[]; inWarranty: boolean; needsWipe: boolean; isDirector: boolean; isFinance: boolean };

export default function AssetCare({ asset, onAsset }: { asset: AssetRow; onAsset: (a: AssetRow) => void }) {
  const [c, setC] = useState<Care | null>(null);
  const [mode, setMode] = useState<null | "repair" | "dispose" | "loss">(null);
  const [busy, setBusy] = useState(false);
  const [rf, setRf] = useState({ fault: "", fixer: "", warrantyClaim: false });
  const [df, setDf] = useState({ method: "recycle", reason: "", recycler: "", saleValue: "" });
  const [lf, setLf] = useState({ kind: "lost", details: "", place: "", happenedAt: londonToday(), personalData: "" as "" | "yes" | "no", policeRef: "" });
  useEffect(() => {
    let live = true;
    fetch(`/api/assets/${asset.id}/care`).then(r => (r.ok ? r.json() : null)).then(j => { if (live && j) setC(j); }).catch(() => {});
    return () => { live = false; };
  }, [asset.id]);
  if (!c) return null;

  const take = (j: Care | null) => { if (j) { setC(j); if (j.asset) onAsset(j.asset); setMode(null); } return j; };
  async function go(url: string, method: string, body: unknown) { setBusy(true); try { return take(await send(url, method, body)); } finally { setBusy(false); } }
  async function wipe(d: Disposal, f: File) { await go(`/api/assets/disposals/${d.id}`, "POST", { wipe: { name: f.name, dataUrl: await fileAsDataUrl(f) } }); }
  const openRepairs = c.repairs.list.filter(r => repairOpen(r.status));
  const pending = c.disposals.find(d => d.status === "pending");
  const openLoss = c.losses.find(l => !l.closedAt);
  const gone = asset.status === "disposed";

  return (
    <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Repairs, disposal, lost or stolen">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h2 className="text-lg font-bold text-white m-0">Repairs, disposal, lost or stolen</h2>
        {!mode && !gone && (
          <span className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setMode("repair")} style={btn}>Report a fault</button>
            {!pending && <button type="button" onClick={() => setMode("dispose")} style={btn}>Dispose of it</button>}
            {!openLoss && asset.status !== "lost" && <button type="button" onClick={() => setMode("loss")} style={{ ...btn, borderColor: "#FFB4A8", color: "#FFB4A8" }}>Lost or stolen</button>}
          </span>
        )}
      </div>

      {mode === "repair" && (
        <form onSubmit={e => { e.preventDefault(); void go(`/api/assets/${asset.id}/care`, "POST", { repair: rf }); }} className="flex flex-col gap-2 p-3 rounded-lg" style={{ background: "rgba(255,255,255,0.04)" }}>
          {c.inWarranty ? <p className="text-sm m-0 font-bold" style={{ color: "#7FE0A8" }}>It&apos;s under warranty until {fmtDate(asset.warrantyEnd!)}: claim it from {asset.supplierName ?? "the supplier"} before paying for a repair.</p>
            : <p className="text-sm m-0" style={muted}>{asset.warrantyEnd ? `The warranty ended on ${fmtDate(asset.warrantyEnd)}.` : "No warranty date on it."}</p>}
          <label className={lbl}>What&apos;s wrong<input value={rf.fault} onChange={e => setRf(x => ({ ...x, fault: e.target.value }))} style={inp} required maxLength={1000} /></label>
          <label className={lbl}>Who&apos;s fixing it (optional)<input value={rf.fixer} onChange={e => setRf(x => ({ ...x, fixer: e.target.value }))} placeholder={c.inWarranty ? asset.supplierName ?? "The supplier" : "e.g. a repairer, or us"} style={inp} maxLength={120} /></label>
          {c.inWarranty && <label className="text-sm flex items-center gap-2 text-white"><input type="checkbox" checked={rf.warrantyClaim} onChange={e => setRf(x => ({ ...x, warrantyClaim: e.target.checked }))} />Claiming it under the warranty</label>}
          <span className="flex gap-2"><button type="submit" disabled={busy} style={btnMain}>Report it</button><button type="button" onClick={() => setMode(null)} style={btn}>Cancel</button></span>
          <span className="text-xs" style={muted}>It goes to In repair until it&apos;s fixed.</span>
        </form>
      )}

      {mode === "dispose" && (
        <form onSubmit={e => { e.preventDefault(); void go(`/api/assets/${asset.id}/care`, "POST", { dispose: df }); }} className="grid gap-2 p-3 rounded-lg" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", background: "rgba(255,255,255,0.04)" }}>
          <label className={lbl}>How<select value={df.method} onChange={e => setDf(x => ({ ...x, method: e.target.value }))} style={inp}>{Object.entries(DISPOSAL_METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className={lbl}>Why<input value={df.reason} onChange={e => setDf(x => ({ ...x, reason: e.target.value }))} placeholder="e.g. beyond repair, replaced" style={inp} required maxLength={1000} /></label>
          {(df.method === "recycle" || df.method === "scrap") && <label className={lbl}>Who&apos;s taking it<input value={df.recycler} onChange={e => setDf(x => ({ ...x, recycler: e.target.value }))} placeholder="Recycler or scrap dealer" style={inp} required maxLength={160} /></label>}
          {df.method === "sell" && <label className={lbl}>Sold for (£)<input value={df.saleValue} onChange={e => setDf(x => ({ ...x, saleValue: e.target.value }))} inputMode="decimal" style={inp} /></label>}
          <span className="text-xs" style={{ ...muted, gridColumn: "1 / -1" }}>A director approves it in Waiting on you.{c.needsWipe ? " IT kit needs its data-wipe certificate first." : ""} Then Finance closes it in Sage, and it comes off the insurance list.</span>
          <span className="flex gap-2" style={{ gridColumn: "1 / -1" }}><button type="submit" disabled={busy} style={btnMain}>Ask a director</button><button type="button" onClick={() => setMode(null)} style={btn}>Cancel</button></span>
        </form>
      )}

      {mode === "loss" && (
        <form onSubmit={e => { e.preventDefault(); void go(`/api/assets/${asset.id}/care`, "POST", { loss: { ...lf, personalData: lf.personalData === "yes" ? true : lf.personalData === "no" ? false : null } }); }} className="grid gap-2 p-3 rounded-lg" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", background: "rgba(255,255,255,0.04)" }}>
          <label className={lbl}>Lost or stolen<select value={lf.kind} onChange={e => setLf(x => ({ ...x, kind: e.target.value }))} style={inp}>{Object.entries(LOSS_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className={lbl}>When<input type="date" value={lf.happenedAt} onChange={e => setLf(x => ({ ...x, happenedAt: e.target.value }))} style={inp} /></label>
          <label className={lbl}>Where<input value={lf.place} onChange={e => setLf(x => ({ ...x, place: e.target.value }))} style={inp} maxLength={200} /></label>
          {lf.kind === "stolen" && <label className={lbl}>Police crime reference (if you have it)<input value={lf.policeRef} onChange={e => setLf(x => ({ ...x, policeRef: e.target.value }))} style={inp} maxLength={80} /></label>}
          <label className={lbl} style={{ gridColumn: "1 / -1" }}>What happened<input value={lf.details} onChange={e => setLf(x => ({ ...x, details: e.target.value }))} style={inp} required maxLength={2000} /></label>
          <fieldset className="text-sm text-white flex gap-4 items-center" style={{ gridColumn: "1 / -1", border: 0, padding: 0 }}>
            <legend className="mb-1">Could personal data have been on it (emails, files, contacts)?</legend>
            <label className="flex gap-1 items-center"><input type="radio" name="pd" checked={lf.personalData === "yes"} onChange={() => setLf(x => ({ ...x, personalData: "yes" }))} required />Yes</label>
            <label className="flex gap-1 items-center"><input type="radio" name="pd" checked={lf.personalData === "no"} onChange={() => setLf(x => ({ ...x, personalData: "no" }))} />No</label>
          </fieldset>
          <span className="text-xs" style={{ ...muted, gridColumn: "1 / -1" }}>Tell your manager and the office now too. If personal data could have been on it, a director has 72 hours to decide whether it has to be reported.</span>
          <span className="flex gap-2" style={{ gridColumn: "1 / -1" }}><button type="submit" disabled={busy} style={{ ...btnMain, background: "#FFB4A8" }}>Report it</button><button type="button" onClick={() => setMode(null)} style={btn}>Cancel</button></span>
        </form>
      )}

      {openLoss && (
        <div className="flex flex-col gap-2 p-3 rounded-lg" style={{ border: "1px solid #FFB4A8" }}>
          <strong className="text-white">{LOSS_KINDS[openLoss.kind as keyof typeof LOSS_KINDS]} on {fmtDate(openLoss.happenedAt)}{openLoss.place ? ` at ${openLoss.place}` : ""}</strong>
          <span className="text-sm" style={muted}>{openLoss.details} · reported by {openLoss.reportedByName ?? "—"} {fmtDateTime(openLoss.reportedAt)}</span>
          {openLoss.breachDue && <span className="text-sm font-bold" style={{ color: "#F2C46B" }}>Breach decision due by {fmtDateTime(openLoss.breachDue)}</span>}
          <ul className="m-0 pl-4 text-sm">{openLoss.steps.map(s => <li key={s.key} style={{ color: s.done ? "#7FE0A8" : "#FFF3D6" }}>{s.done ? "Done: " : "To do: "}{s.label}</li>)}</ul>
          <span className="flex flex-wrap gap-2">
            {openLoss.steps.some(s => s.key === "locked" && !s.done) && <button type="button" disabled={busy} onClick={() => void go(`/api/assets/losses/${openLoss.id}`, "PATCH", { locked: true })} style={btn}>Locked and wiped</button>}
            {openLoss.steps.some(s => s.key === "access" && !s.done) && <button type="button" disabled={busy} onClick={() => void go(`/api/assets/losses/${openLoss.id}`, "PATCH", { accessCut: true })} style={btn}>Access cut</button>}
            {openLoss.steps.some(s => s.key === "police" && !s.done) && <button type="button" disabled={busy} onClick={async () => { const t = await promptDialog("Police crime reference"); if (t) void go(`/api/assets/losses/${openLoss.id}`, "PATCH", { policeRef: t }); }} style={btn}>Add police reference</button>}
            {openLoss.steps.some(s => s.key === "insurance" && !s.done) && <button type="button" disabled={busy} onClick={async () => { const t = await promptDialog("Insurance claim reference (or \"No claim\")"); if (t) void go(`/api/assets/losses/${openLoss.id}`, "PATCH", { insuranceRef: t }); }} style={btn}>Insurance claim</button>}
            {c.isDirector && openLoss.steps.some(s => s.key === "breach" && !s.done) && (["reportable", "not_reportable"] as const).map(k => (
              <button key={k} type="button" disabled={busy} onClick={async () => { const n = await promptDialog(`${BREACH[k]}: note why (what data, and who could see it)`); if (n) void go(`/api/assets/losses/${openLoss.id}`, "PATCH", { breach: k, breachNote: n }); }} style={btn}>{BREACH[k]}</button>
            ))}
            <button type="button" disabled={busy} onClick={() => void go(`/api/assets/losses/${openLoss.id}`, "PATCH", { found: true })} style={btn}>It&apos;s turned up</button>
            {openLoss.steps.every(s => s.done) && <button type="button" disabled={busy} onClick={() => void go(`/api/assets/losses/${openLoss.id}`, "PATCH", { close: true })} style={btnMain}>Close the report</button>}
          </span>
        </div>
      )}

      {pending && (
        <div className="flex flex-col gap-2 p-3 rounded-lg" style={{ border: "1px solid #F2C46B" }}>
          <strong className="text-white">Waiting for a director: {DISPOSAL_METHODS[pending.method as keyof typeof DISPOSAL_METHODS].toLowerCase()} it</strong>
          <span className="text-sm" style={muted}>{pending.reason}{pending.recycler ? ` · to ${pending.recycler}` : ""}{pending.saleValue != null ? ` · ${fmtMoney(pending.saleValue)}` : ""} · asked by {pending.requestedByName ?? "—"} {fmtDate(pending.requestedAt)}</span>
          {c.needsWipe && (pending.wipeAt ? <a href={`/api/assets/disposals/${pending.id}/wipe`} target="_blank" rel="noreferrer" className="text-sm" style={{ color: "#7FE0A8" }}>Data-wipe certificate: {pending.wipeName}</a> : (
            <label className="text-sm text-white">Data-wipe certificate (PDF or photo), needed first: <input type="file" accept="application/pdf,image/*" onChange={e => { const f = e.target.files?.[0]; if (f) void wipe(pending, f); }} /></label>
          ))}
          {c.isDirector && (
            <span className="flex gap-2">
              <button type="button" disabled={busy || (c.needsWipe && !pending.wipeAt)} onClick={() => void go(`/api/assets/disposals/${pending.id}`, "POST", { decide: { approve: true } })} style={btnMain}>Approve</button>
              <button type="button" disabled={busy} onClick={async () => { const n = await promptDialog("Why not?"); if (n) void go(`/api/assets/disposals/${pending.id}`, "POST", { decide: { approve: false, note: n } }); }} style={btn}>Turn it down</button>
            </span>
          )}
        </div>
      )}

      {c.disposals.filter(d => d.status === "approved").map(d => (
        <div key={d.id} className="text-sm flex flex-wrap gap-2 items-center">
          <span className="text-white">Disposed of ({DISPOSAL_METHODS[d.method as keyof typeof DISPOSAL_METHODS].toLowerCase()}{d.recycler ? `, ${d.recycler}` : ""}) on {fmtDate(d.decidedAt!)}, approved by {d.decidedByName}. Off the insurance list.</span>
          {d.wipeAt && <a href={`/api/assets/disposals/${d.id}/wipe`} target="_blank" rel="noreferrer" style={{ color: "#C9D2F0" }}>Data-wipe certificate</a>}
          {d.sageClosedAt ? <span style={muted}>Closed in Sage {fmtDate(d.sageClosedAt)}{d.sageClosedBy ? ` by ${d.sageClosedBy}` : ""}.</span>
            : c.isFinance ? <button type="button" disabled={busy} onClick={() => void go(`/api/assets/disposals/${d.id}`, "POST", { sageClosed: true })} style={btn}>Closed in Sage</button>
            : <span style={{ color: "#F2C46B" }}>Finance to close it in Sage.</span>}
        </div>
      ))}

      {c.repairs.list.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-sm" style={muted}>{c.repairs.list.length} repair{c.repairs.list.length === 1 ? "" : "s"}{c.repairs.total ? ` · ${fmtMoney(c.repairs.total)} spent on repairs` : ""}{openRepairs.length ? ` · ${openRepairs.length} open` : ""}</span>
          {c.repairs.list.map(r => <RepairRow key={r.id} r={r} busy={busy} onSave={body => go(`/api/assets/repairs/${r.id}`, "PATCH", body)} />)}
        </div>
      )}
      {!c.repairs.list.length && !c.disposals.length && !c.losses.length && !mode && <p className="text-sm m-0" style={muted}>No faults, disposals or losses.</p>}
    </section>
  );
}

function RepairRow({ r, busy, onSave }: { r: Repair; busy: boolean; onSave: (b: Record<string, unknown>) => Promise<unknown> }) {
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ status: r.status, fixer: r.fixer ?? "", cost: r.cost != null ? String(r.cost) : "", notes: r.notes ?? "" });
  return (
    <div className="rounded p-2 flex flex-col gap-1" style={{ background: "rgba(255,255,255,0.04)" }}>
      <span className="text-sm text-white"><strong>{r.fault}</strong> · {REPAIR_STATUS[r.status as keyof typeof REPAIR_STATUS] ?? r.status}{r.underWarranty ? (r.warrantyClaim ? " · warranty claim" : " · under warranty") : ""}{r.fixer ? ` · ${r.fixer}` : ""}{r.cost != null ? ` · ${fmtMoney(r.cost)}` : ""}</span>
      <span className="text-xs" style={muted}>Reported {fmtDate(r.reportedAt)}{r.reportedByName ? ` by ${r.reportedByName}` : ""}{r.closedAt ? ` · closed ${fmtDate(r.closedAt)}` : ""}{r.notes ? ` · ${r.notes}` : ""}</span>
      {edit ? (
        <span className="flex flex-wrap gap-2 items-end">
          <select value={f.status} onChange={e => setF(x => ({ ...x, status: e.target.value }))} style={{ ...inp, width: 160 }} aria-label="Repair status">{Object.entries(REPAIR_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input value={f.fixer} onChange={e => setF(x => ({ ...x, fixer: e.target.value }))} placeholder="Who's fixing it" style={{ ...inp, width: 180 }} aria-label="Who's fixing it" />
          <input value={f.cost} onChange={e => setF(x => ({ ...x, cost: e.target.value }))} placeholder="Cost £" inputMode="decimal" style={{ ...inp, width: 100 }} aria-label="Cost" />
          <input value={f.notes} onChange={e => setF(x => ({ ...x, notes: e.target.value }))} placeholder="Notes" style={{ ...inp, width: 220 }} aria-label="Notes" />
          <button type="button" disabled={busy} onClick={() => void onSave(f).then(() => setEdit(false))} style={btnMain}>Save</button>
          <button type="button" onClick={() => setEdit(false)} style={btn}>Cancel</button>
        </span>
      ) : repairOpen(r.status) && <span><button type="button" onClick={() => setEdit(true)} style={btn}>Update</button></span>}
    </div>
  );
}
