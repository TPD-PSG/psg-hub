"use client";

// Group H&S stage 3 (board 2, 10 Dec 2026): every risk assessment in the group in one register, the
// highest score before and after controls, review date and status; the ones still to write; adding
// one; importing the TWS Word files.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { alertDialog } from "@/components/Dialogs";
import { bandOf, BAND_COLOUR, BAND_LABEL } from "@/lib/hsCore";
import { DISPLAY_LABEL, type DisplayStatus } from "@/lib/hsRaCore";
import type { RaRegister } from "@/lib/hsRa";
import { RaImportExcel } from "@/components/RaImportExcel";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
const TONE: Record<DisplayStatus, { background: string; color: string }> = {
  signed: { background: "#123B2C", color: "#7FE0A8" }, assessed: { background: "#2A2410", color: "#F2C46B" }, draft: { background: "#1E2A55", color: "#C9D2F0" },
  to_write: { background: "#3A1820", color: "#FFB4A8" }, still_high: { background: "#3A1820", color: "#FFB4A8" }, review_due: { background: "#3A1820", color: "#FFB4A8" }, archived: { background: "#22273A", color: "#9AA3BF" },
};
type Tab = "all" | "review" | "to_write" | "high";
const month = (d: string | Date | null) => (d ? new Date(d).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "—");

function Score({ n, bands }: { n: number | null; bands: RaRegister["bands"] }) {
  if (n === null) return <span style={muted}>—</span>;
  const b = bandOf(n, bands), c = BAND_COLOUR[b];
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><strong className="text-white">{n}</strong><span className="text-[11px] font-bold px-1.5" style={{ background: c.bg, color: c.fg }}>{BAND_LABEL[b].toUpperCase()}</span></span>;
}

export default function RaRegisterView({ data, code }: { data: RaRegister; code: string | null }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("all");
  const [showArchived, setShowArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importingXlsx, setImportingXlsx] = useState(false);
  const inCompany = useMemo(() => data.ras.filter(r => !code || r.company.code === code), [data.ras, code]);
  const live = inCompany.filter(r => r.status !== "archived");
  const counts = { all: live.length, review: live.filter(r => r.display === "review_due").length, to_write: live.filter(r => r.status === "to_write").length, high: live.filter(r => r.display === "still_high").length };
  const shown = (showArchived ? inCompany : live).filter(r => tab === "all" || (tab === "review" ? r.display === "review_due" : tab === "to_write" ? r.status === "to_write" : r.display === "still_high"));
  const canAdd = data.me.editCompanyIds.length > 0;
  const toRead = inCompany.filter(r => r.toRead);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm m-0 mr-auto" style={muted}>Every risk assessment in the group, in one format and one scale: likelihood × severity, before and after the control measures.</p>
        {canAdd && <button type="button" onClick={() => setImporting(true)} className="text-sm font-bold px-3 py-1.5" style={outline}>Import from Word</button>}
        {canAdd && <button type="button" onClick={() => setImportingXlsx(true)} className="text-sm font-bold px-3 py-1.5" style={outline}>Import Excel or PDF</button>}
        {canAdd && <button type="button" onClick={() => setAdding(true)} className="text-sm font-bold px-3 py-1.5" style={primary}>New risk assessment</button>}
      </div>

      {toRead.length > 0 && (
        <div className="rounded-xl border px-4 py-3 text-sm" style={{ ...card, borderColor: "#F2C46B" }} role="status">
          <strong className="text-white">You&apos;re asked to read and sign:</strong>{" "}
          {toRead.map((r, i) => <span key={r.id}>{i ? ", " : ""}<Link href={`/health-safety/risk-assessments/${r.id}`} className="text-blue-300 hover:underline">{r.ref} {r.title}</Link></span>)}
        </div>
      )}

      <section className="rounded-xl border px-4 py-3" style={card} aria-label="Register">
        <div className="flex flex-wrap items-center gap-1 mb-3" role="tablist" aria-label="Show">
          {([["all", "All"], ["review", "Due for review"], ["to_write", "To write"], ["high", "Still HIGH"]] as [Tab, string][]).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className="text-sm px-3 py-1 font-semibold"
              style={tab === k ? primary : { color: "var(--psg-muted)" }}>{label} <span className="opacity-80">{counts[k]}</span></button>
          ))}
          <label className="ml-auto text-xs flex items-center gap-1.5" style={muted}><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />Show archived</label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead><tr className="text-left text-[11px]" style={muted}>{["Ref", "Activity", "Company", "Before", "After", "Review", "Status"].map(h => <th key={h} className="font-bold py-1.5 pr-3">{h}</th>)}</tr></thead>
            <tbody>
              {shown.map(r => (
                <tr key={r.id} style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                  <td className="py-2 pr-3 whitespace-nowrap"><Link href={`/health-safety/risk-assessments/${r.id}`} className="font-bold text-blue-300 hover:underline">{r.ref}</Link></td>
                  <td className="py-2 pr-3 text-white">{r.title}{r.reviewReason && <span className="block text-xs" style={{ color: "#FFB4A8" }}>Reopened: {r.reviewReason}</span>}{r.readers > 0 && r.status === "current" && <span className="block text-xs" style={muted}>{r.read} of {r.readers} read</span>}</td>
                  <td className="py-2 pr-3" style={muted}>{r.company.name}</td>
                  <td className="py-2 pr-3"><Score n={r.before} bands={data.bands} /></td>
                  <td className="py-2 pr-3"><Score n={r.after} bands={data.bands} /></td>
                  <td className="py-2 pr-3 whitespace-nowrap" style={muted}>{month(r.reviewDue)}</td>
                  <td className="py-2"><span className="text-xs font-bold px-2 py-0.5 whitespace-nowrap" style={TONE[r.display]}>{DISPLAY_LABEL[r.display]}</span></td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={7} className="py-6 text-center" style={muted}>{tab === "all" ? "No risk assessments here yet." : "None."}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="text-xs m-0 mt-2" style={muted}>Ratings work themselves out from likelihood × severity: Low 1–{data.bands.lowMax}, Medium to {data.bands.mediumMax}, High above. Countersign means signed by the assessor (or on paper before the Hub) and waiting for a countersignature.</p>
      </section>

      {adding && <AddRa data={data} code={code} onClose={() => setAdding(false)} onDone={id => { setAdding(false); if (id) router.push(`/health-safety/risk-assessments/${id}`); else router.refresh(); }} />}
      {importing && <ImportRas data={data} code={code} onClose={() => { setImporting(false); router.refresh(); }} />}
      {importingXlsx && <RaImportExcel target="register" companies={data.companies.filter(c => data.me.editCompanyIds.includes(c.id))} startCompanyId={startCompany(data, code, "PSG")} onClose={() => setImportingXlsx(false)} onDone={() => router.refresh()} />}
    </div>
  );
}

function CompanyPick({ data, value, onChange }: { data: RaRegister; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-xs" style={muted}>Company
      <select className={`${field} mt-1`} style={fieldStyle} value={value} onChange={e => onChange(e.target.value)} required>
        <option value="">Pick one</option>
        {data.companies.filter(c => data.me.editCompanyIds.includes(c.id)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>
  );
}
const startCompany = (data: RaRegister, code: string | null, fallback?: string) => {
  const ok = data.companies.filter(c => data.me.editCompanyIds.includes(c.id));
  return String((ok.find(c => c.code === code) ?? ok.find(c => c.code === fallback) ?? (ok.length === 1 ? ok[0] : null))?.id ?? "");
};

function AddRa({ data, code, onClose, onDone }: { data: RaRegister; code: string | null; onClose: () => void; onDone: (id: number | null) => void }) {
  const [companyId, setCompanyId] = useState(() => startCompany(data, code));
  const [title, setTitle] = useState("");
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    const r = await fetch("/api/hs/ras", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ companyId: Number(companyId), title, toWrite: later }) }).catch(() => null);
    setBusy(false);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) return alertDialog(d?.error ?? "That didn't save");
    onDone(later ? null : d.id);
  }
  return (
    <Modal title="New risk assessment" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <CompanyPick data={data} value={companyId} onChange={setCompanyId} />
        <label className="block text-xs" style={muted}>The activity<input className={`${field} mt-1`} style={fieldStyle} value={title} maxLength={160} required onChange={e => setTitle(e.target.value)} placeholder="e.g. Container stacking and de-stacking" /></label>
        <label className="flex gap-2 items-center text-sm text-white"><input type="checkbox" checked={later} onChange={e => setLater(e.target.checked)} />Just list it as one to write</label>
        <p className="text-xs m-0" style={muted}>It gets the next number for that company (for example TWS 37.01).</p>
        <button type="submit" disabled={busy} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={primary}>{busy ? "Adding…" : later ? "Add to the list" : "Start writing"}</button>
      </form>
    </Modal>
  );
}

type ImportResult = { file: string; ok: boolean; ref?: string; id?: number; note: string };
function ImportRas({ data, code, onClose }: { data: RaRegister; code: string | null; onClose: () => void }) {
  const [companyId, setCompanyId] = useState(() => startCompany(data, code, "TWS"));
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<ImportResult[] | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true);
    const form = new FormData(e.currentTarget);
    const r = await fetch("/api/hs/ras/import", { method: "POST", body: form }).catch(() => null);
    setBusy(false);
    const d = await r?.json().catch(() => null);
    if (!r?.ok) return alertDialog(d?.error ?? "That didn't import");
    setResults(d.results);
  }
  return (
    <Modal title="Import risk assessments from Word" onClose={onClose}>
      {results ? (
        <div className="space-y-2">
          <p className="text-sm m-0 text-white">{results.filter(r => r.ok).length} of {results.length} added.</p>
          <ul className="m-0 p-0 list-none max-h-80 overflow-y-auto">
            {results.map((r, i) => (
              <li key={i} className="py-1.5 text-sm" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                <span style={{ color: r.ok ? "#7FE0A8" : "#F2C46B" }}>{r.ok ? "Added" : "Skipped"}</span>{" "}
                {r.id ? <Link href={`/health-safety/risk-assessments/${r.id}`} className="text-blue-300 hover:underline">{r.ref}</Link> : <span className="text-white">{r.ref ?? r.file}</span>}
                <span className="block text-xs" style={muted}>{r.file}: {r.note}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs m-0" style={muted}>Each one comes in as a single hazard row, as in the Word file. Before countersigning, fill in the possible harm and anything left blank, and split the hazards into rows if you want.</p>
          <button type="button" onClick={onClose} className="text-sm font-bold px-3 py-1.5" style={primary}>Done</button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <p className="text-sm m-0" style={muted}>Pick the TWS risk assessment Word files (TWS H&amp;S FILES 2026 › RAMS 26); you can pick them all at once. Ones already in the register are left alone. Anything blank in a file stays blank for you to fill in.</p>
          <CompanyPick data={data} value={companyId} onChange={setCompanyId} />
          <input type="hidden" name="companyId" value={companyId} />
          <label className="block text-xs" style={muted}>Word files (.docx)<input name="files" type="file" multiple required accept=".docx" className="mt-1 block text-sm text-white" /></label>
          <button type="submit" disabled={busy || !companyId} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={primary}>{busy ? "Reading the files…" : "Import"}</button>
        </form>
      )}
    </Modal>
  );
}
