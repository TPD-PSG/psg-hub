"use client";

// Assets stage 10 (15 Dec 2026): drafts from supplier bills to confirm or dismiss, assets waiting for their
// Sage ref, and reading in book values from Sage's Fixed Asset Register report.
import Link from "next/link";
import { useEffect, useState } from "react";
import { promptDialog } from "@/components/Dialogs";
import { fmtDate, fmtMoney } from "@/lib/format";
import { ASSET_TYPES } from "@/lib/assetsCore";
import { btn, btnMain, card, fileAsDataUrl, inp, lbl, muted, send } from "../ui";

type Draft = { id: number; description: string; quantity: number; cost: number | null; supplierName: string | null; invoiceRef: string | null; boughtAt: string | null; nominalCode: string | null; nominalName: string | null; typeGuess: string; status: string; decidedByName: string | null; decidedAt: string | null; note: string | null; assetIds: number[] };
type Data = { drafts: Draft[]; recent: Draft[]; needSageRef: { id: number; number: string; name: string; cost: number | null; boughtAt: string | null }[]; canRun: boolean; isFinance: boolean };

function DraftRow({ d, canRun, onData }: { d: Draft; canRun: boolean; onData: (x: Data) => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ type: d.typeGuess, name: d.description.slice(0, 160), location: "", serials: Array.from({ length: d.quantity }, () => "") });
  const [busy, setBusy] = useState(false);
  async function make(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try { const j = await send("/api/assets/sage", "POST", { make: { id: d.id, ...f } }); if (j) onData(j); } finally { setBusy(false); }
  }
  async function dismiss() {
    const note = await promptDialog("Why isn't it an asset? (e.g. a repair, a consumable, or it's already on the register)");
    if (!note) return;
    const j = await send("/api/assets/sage", "POST", { dismiss: { id: d.id, note } });
    if (j) onData(j);
  }
  return (
    <div className="rounded-lg border p-3 flex flex-col gap-2" style={card}>
      <div className="flex flex-wrap justify-between gap-2">
        <span className="text-white"><strong>{d.quantity > 1 ? `${d.quantity} × ` : ""}{d.description}</strong>
          <span className="block text-xs" style={muted}>{d.supplierName ?? "Supplier"}{d.invoiceRef ? ` · bill ${d.invoiceRef}` : ""}{d.boughtAt ? ` · ${fmtDate(d.boughtAt)}` : ""}{d.cost != null ? ` · ${fmtMoney(d.cost)} each` : ""} · {d.nominalCode} {d.nominalName}</span>
        </span>
        {canRun && !open && <span className="flex gap-2"><button type="button" onClick={() => setOpen(true)} style={btnMain}>Add to the register</button><button type="button" onClick={() => void dismiss()} style={btn}>Not an asset</button></span>}
      </div>
      {open && (
        <form onSubmit={make} className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
          <label className={lbl}>Type<select value={f.type} onChange={e => setF(x => ({ ...x, type: e.target.value }))} style={inp}>{Object.entries(ASSET_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className={lbl}>Name<input value={f.name} onChange={e => setF(x => ({ ...x, name: e.target.value }))} required style={inp} maxLength={160} /></label>
          <label className={lbl}>Where it lives<input value={f.location} onChange={e => setF(x => ({ ...x, location: e.target.value }))} style={inp} maxLength={160} /></label>
          {f.serials.map((s, i) => <label key={i} className={lbl}>Serial{d.quantity > 1 ? ` (${i + 1})` : ""}<input value={s} onChange={e => setF(x => ({ ...x, serials: x.serials.map((y, j) => (j === i ? e.target.value : y)) }))} style={inp} maxLength={80} /></label>)}
          <span className="flex gap-2 items-end" style={{ gridColumn: "1 / -1" }}><button type="submit" disabled={busy} style={btnMain}>{busy ? "Adding…" : `Add ${d.quantity > 1 ? `${d.quantity} assets` : "it"}`}</button><button type="button" onClick={() => setOpen(false)} style={btn}>Cancel</button></span>
          <span className="text-xs" style={{ ...muted, gridColumn: "1 / -1" }}>It gets an asset number (print its label from the register), with the cost, supplier and date from the bill. Finance is then asked to put the number on the Sage fixed asset.</span>
        </form>
      )}
    </div>
  );
}

export default function SageView() {
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [read, setRead] = useState<{ rows: number; matched: number; unmatched: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/assets/sage").then(r => (r.ok ? r.json() : Promise.reject())).then(j => { if (live) setD(j); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);
  async function upload(file: File) {
    setBusy(true);
    try { const j = await send("/api/assets/sage", "POST", { bookValues: { name: file.name, dataUrl: await fileAsDataUrl(file) } }); if (j) { setD(j); setRead(j.read); } } finally { setBusy(false); }
  }
  if (failed) return <p className="text-sm" style={{ color: "#FFB4A8" }}>This page didn&apos;t load. Refresh to try again.</p>;
  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2" aria-label="Bought on supplier bills">
        <h2 className="text-lg font-bold text-white m-0">Bought on supplier bills ({d.drafts.length})</h2>
        {!d.drafts.length && <p className="text-sm m-0" style={muted}>Nothing waiting. New bills coded to a fixed-asset nominal show up here.</p>}
        {!d.canRun && d.drafts.length > 0 && <p className="text-sm m-0" style={muted}>The asset keepers and admins add these to the register.</p>}
        {d.drafts.map(x => <DraftRow key={x.id} d={x} canRun={d.canRun} onData={setD} />)}
      </section>

      {d.needSageRef.length > 0 && (
        <section className="rounded-lg border p-3 flex flex-col gap-1" style={card} aria-label="Sage refs to add">
          <strong className="text-white">Waiting for their Sage fixed-asset ref ({d.needSageRef.length})</strong>
          <span className="text-xs" style={muted}>{d.isFinance ? "Add each in Sage's Fixed Asset Register with the asset number as its reference, then type its Sage ref on the asset (Edit)." : "Finance adds these in Sage."}</span>
          {d.needSageRef.map(a => <Link key={a.id} href={`/assets/${encodeURIComponent(a.number)}`} className="text-sm" style={{ color: "#C9D2F0" }}>{a.number} {a.name}{a.cost != null ? ` · ${fmtMoney(a.cost)}` : ""}{a.boughtAt ? ` · bought ${fmtDate(a.boughtAt)}` : ""}</Link>)}
        </section>
      )}

      {d.isFinance && (
        <section className="rounded-lg border p-3 flex flex-col gap-2" style={card} aria-label="Book values">
          <strong className="text-white">Book values from Sage</strong>
          <span className="text-sm" style={muted}>In Sage 50, run the Fixed Asset Register report and export it (CSV or Excel). The Hub matches each row by its reference (the Sage ref or the asset number) and shows the net book value to Finance and directors.</span>
          <label className="text-sm text-white">Sage&apos;s Fixed Asset Register: <input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ""; }} /></label>
          {read && <span className="text-sm" style={{ color: read.matched ? "#7FE0A8" : "#F2C46B" }}>{read.matched} of {read.rows} matched and updated.{read.unmatched.length ? ` Not on the register: ${read.unmatched.join(", ")}.` : ""}</span>}
        </section>
      )}

      {d.recent.length > 0 && (
        <section className="flex flex-col gap-1" aria-label="Done">
          <strong className="text-white text-sm">Recently dealt with</strong>
          {d.recent.map(x => <span key={x.id} className="text-xs" style={muted}>{x.description}: {x.status === "made" ? `added (${x.assetIds.length})` : `not an asset (${x.note})`} by {x.decidedByName ?? "—"}{x.decidedAt ? ` ${fmtDate(x.decidedAt)}` : ""}</span>)}
        </section>
      )}
    </div>
  );
}
