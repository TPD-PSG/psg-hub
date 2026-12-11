"use client";

// Group H&S import (11 Dec 2026): bring risk assessments in from PSG's Excel RAMS workbook, or from a PDF
// read by the AI reader (in the background: the page waits for it). Pick the file, check what was read
// (tick which to add and, for a show or the library, the phase of each), then add. Used by the register,
// a show's H&S pack and the library of show RAs.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Modal } from "@/components/Modal";
import { alertDialog } from "@/components/Dialogs";
import { PHASES } from "@/lib/hsShowCore";
import type { ImportedRa, ImportTarget } from "@/lib/hsRaImportCore";

const muted = { color: "var(--psg-muted)" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const line = { borderTop: "1px solid var(--psg-card-border)" };

type Read = { fileName: string; show: string | null; venue: string | null; note?: string | null; fromPdf?: boolean; skipped: { source: string; reason: string }[]; ras: (ImportedRa & { phase: string; problems: string[] })[] };
type Result = { source: string; title: string; ok: boolean; id?: number; ref?: string; note: string };
const WHERE: Record<ImportTarget, string> = { register: "the register", pack: "the show's pack", library: "the library" };

const top = (ra: ImportedRa, after: boolean) => {
  const s = ra.hazards.map(h => (after ? (h.revisedLikelihood ?? 0) * (h.revisedSeverity ?? 0) : (h.likelihood ?? 0) * (h.severity ?? 0)));
  const m = Math.max(0, ...s);
  return m || "—";
};

export function RaImportExcel({ target, packId, companies, startCompanyId = "", onClose, onDone }: {
  target: ImportTarget; packId?: number; companies?: { id: number; name: string }[]; startCompanyId?: string;
  onClose: () => void; onDone: () => void;
}) {
  const [companyId, setCompanyId] = useState(startCompanyId);
  const [busy, setBusy] = useState(false);
  const [read, setRead] = useState<Read | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [phases, setPhases] = useState<Record<number, string>>({});
  const [results, setResults] = useState<Result[] | null>(null);
  const [readId, setReadId] = useState<number | null>(null);
  const showPhase = target !== "register";

  function got(d: Read) {
    setRead(d);
    setPicked(new Set(d.ras.map((ra, i) => (ra.hazards.length ? i : -1)).filter(i => i >= 0)));
    setPhases(Object.fromEntries(d.ras.map((ra, i) => [i, ra.phase])));
  }

  // A PDF is read in the background: ask every few seconds until it's done.
  useEffect(() => {
    if (readId === null) return;
    let stop = false;
    const tick = async () => {
      const r = await fetch(`/api/hs/ras/import/read?readId=${readId}`).catch(() => null);
      const d = await r?.json().catch(() => null);
      if (stop) return;
      if (d?.status === "reading" || !r) { setTimeout(tick, 4000); return; }
      setReadId(null);
      if (!r.ok || d?.status === "failed") { alertDialog(d?.error ?? "The PDF couldn't be read"); return; }
      if (!d.ras?.length) { alertDialog(d.note ?? "No risk assessments found in that PDF"); return; }
      got(d);
    };
    const t = setTimeout(tick, 4000);
    return () => { stop = true; clearTimeout(t); };
  }, [readId]);

  async function readFile(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true);
    const r = await fetch("/api/hs/ras/import/read", { method: "POST", body: new FormData(e.currentTarget) }).catch(() => null);
    setBusy(false);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) return alertDialog(d?.error ?? "Couldn't read that file");
    if (d?.readId) { setReadId(d.readId); return; }
    got(d);
  }

  async function save() {
    if (!read) return;
    setBusy(true);
    const ras = read.ras.map((ra, i) => ({ ...ra, phase: phases[i] })).filter((_, i) => picked.has(i));
    const r = await fetch("/api/hs/ras/import/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target, packId, companyId: Number(companyId) || undefined, fileName: read.fileName, ras }) }).catch(() => null);
    setBusy(false);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) return alertDialog(d?.error ?? "That didn't save");
    setResults(d.results);
    onDone();
  }

  const toggle = (i: number) => setPicked(s => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });

  return (
    <Modal title="Import risk assessments" onClose={onClose}>
      {results ? (
        <div className="space-y-2">
          <p className="text-sm m-0 text-white">{results.filter(r => r.ok).length} of {results.length} added to {WHERE[target]}.</p>
          <ul className="m-0 p-0 list-none max-h-80 overflow-y-auto">
            {results.map((r, i) => (
              <li key={i} className="py-1.5 text-sm" style={line}>
                <span style={{ color: r.ok ? "#7FE0A8" : "#F2C46B" }}>{r.ok ? "Added" : "Skipped"}</span>{" "}
                {r.id ? <Link href={`/health-safety/risk-assessments/${r.id}`} className="text-blue-300 hover:underline">{r.ref} {r.title}</Link> : <span className="text-white">{r.title}</span>}
                <span className="block text-xs" style={muted}>{r.source}: {r.note}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs m-0" style={muted}>Read each one through before it&apos;s signed: anything blank in the file is still blank here.</p>
          <button type="button" onClick={onClose} className="text-sm font-bold px-3 py-1.5" style={primary}>Done</button>
        </div>
      ) : read ? (
        <div className="space-y-3">
          <p className="text-sm m-0" style={muted}>
            {read.fileName}{read.show ? ` · ${read.show}` : ""}{read.venue ? `, ${read.venue}` : ""}: {read.ras.length} risk assessment{read.ras.length === 1 ? "" : "s"} found.
            Untick any you don&apos;t want{showPhase ? ", and check the phase of each" : ""}.
          </p>
          {read.fromPdf && <p className="text-xs m-0 rounded px-2 py-1.5" role="status" style={{ background: "#2A2410", color: "#F2C46B" }}>Read from the PDF by the AI reader. Check every score and control measure against the PDF before it&apos;s signed: anything it couldn&apos;t read clearly is left blank.</p>}
          {read.note && <p className="text-xs m-0" style={muted}>Note from the reader: {read.note}</p>}
          <div className="flex gap-3 text-xs">
            <button type="button" className="text-blue-300 hover:underline bg-transparent" onClick={() => setPicked(new Set(read.ras.map((ra, i) => (ra.hazards.length ? i : -1)).filter(i => i >= 0)))}>Tick all</button>
            <button type="button" className="text-blue-300 hover:underline bg-transparent" onClick={() => setPicked(new Set())}>Untick all</button>
          </div>
          <ul className="m-0 p-0 list-none max-h-96 overflow-y-auto">
            {read.ras.map((ra, i) => (
              <li key={i} className="py-2 text-sm" style={line}>
                <label className="flex gap-2 items-start text-white">
                  <input type="checkbox" className="mt-1" checked={picked.has(i)} disabled={!ra.hazards.length} onChange={() => toggle(i)} />
                  <span className="flex-1">
                    {ra.number && <span style={muted}>{ra.number} </span>}{ra.title}
                    <span className="block text-xs" style={muted}>
                      {ra.hazards.length} hazard{ra.hazards.length === 1 ? "" : "s"} · highest {top(ra, false)} before, {top(ra, true)} after{ra.location ? ` · ${ra.location}` : ""}{ra.assessedName ? ` · assessed by ${ra.assessedName}` : ""}
                    </span>
                    {ra.problems.map(p => <span key={p} className="block text-xs" style={{ color: "#F2C46B" }}>{p}</span>)}
                  </span>
                </label>
                {showPhase && (
                  <label className="flex items-center gap-2 text-xs mt-1 ml-6" style={muted}>Phase
                    <select className="text-xs rounded px-1.5 py-1 border" style={fieldStyle} value={phases[i]} onChange={e => setPhases(p => ({ ...p, [i]: e.target.value }))}>
                      {PHASES.map(ph => <option key={ph.key} value={ph.key}>{ph.label}</option>)}
                    </select>
                  </label>
                )}
              </li>
            ))}
          </ul>
          {read.skipped.length > 0 && (
            <details className="text-xs" style={muted}>
              <summary>{read.skipped.length} sheet{read.skipped.length === 1 ? "" : "s"} left out</summary>
              <ul className="m-0 mt-1 pl-4">{read.skipped.map(s => <li key={s.source}>{s.source}: {s.reason}</li>)}</ul>
            </details>
          )}
          <p className="text-xs m-0" style={muted}>
            {target === "register" ? "Ones signed in the workbook come in as in force, waiting for a countersign in the Hub; the rest as drafts. One with the same title already in the register is left alone."
              : target === "pack" ? "They come in as drafts in the pack, so its sign-off comes off. One with the same title already in the pack is left alone."
                : "They come in as library drafts to review before shows copy them. One with the same title already in the library is left alone."}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={save} disabled={busy || !picked.size} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={primary}>{busy ? "Adding…" : `Add ${picked.size} to ${WHERE[target]}`}</button>
            <button type="button" onClick={() => setRead(null)} disabled={busy} className="text-sm px-3 py-1.5 text-blue-300 bg-transparent">Pick another file</button>
          </div>
        </div>
      ) : readId !== null ? (
        <div className="space-y-2" role="status">
          <p className="text-sm m-0 text-white">Reading the PDF…</p>
          <p className="text-xs m-0" style={muted}>The AI reader is going through it page by page. A long RAMS file takes a minute or two. Keep this open: you&apos;ll check what it read before anything is added.</p>
        </div>
      ) : (
        <form onSubmit={readFile} className="space-y-3">
          <p className="text-sm m-0" style={muted}>Pick a RAMS workbook in PSG&apos;s Excel layout (for example GENERIC PRODUCTION RAs or a show&apos;s RAMS workbook), where each sheet is one risk assessment. Or pick a PDF of risk assessments from anyone: the AI reader reads it, taking only what it states. You&apos;ll see what was read before anything is added.</p>
          {target === "register" && companies && (
            <label className="block text-xs" style={muted}>Company
              <select className="text-sm rounded px-2 py-1.5 border w-full mt-1" style={fieldStyle} value={companyId} onChange={e => setCompanyId(e.target.value)} required>
                <option value="">Pick one</option>
                {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
          <label className="block text-xs" style={muted}>Excel (.xlsx) or PDF, up to 60 pages<input name="file" type="file" required accept=".xlsx,.pdf" className="mt-1 block text-sm text-white" /></label>
          <button type="submit" disabled={busy || (target === "register" && !companyId)} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={primary}>{busy ? "Opening the file…" : "Read it"}</button>
        </form>
      )}
    </Modal>
  );
}
