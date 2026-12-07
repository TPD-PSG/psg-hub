"use client";

// Replacing TeamTrack, stage 6 (7 Dec 2026): bring people in from a TeamTrack freelancer export. Choose
// the CSV, read the dry run (who's new, who's already here, what to check), then import. Nothing is
// overwritten; importing the same file again changes nothing.
import { useState } from "react";
import Link from "next/link";
import { alertDialog, confirmDialog } from "@/components/Dialogs";

type Row = {
  line: number; teamtrackId: number; name: string; email: string | null; phone: string | null; workerType: "crew" | "freelancer"; discipline: string;
  jobs: number; lastUsed: string | null; problems: string[]; action: "new" | "update" | "same"; matchedOn: string | null; changes: string[];
};
type Summary = { skills?: number; skillsToAdd?: number; ratings?: number; rows: number; new: number; update: number; same: number; skipped: number; toCheck: number; crew: number; freelancers: number };
type Report = { summary: Summary; rows: Row[]; skipped: { line: number; why: string }[]; skills?: { name: string; skillId: number | null; addAs: string | null }[] };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;
const ACTION: Record<Row["action"], string> = { new: "New", update: "Already here: fill gaps", same: "Already here: nothing to change" };
const ON: Record<string, string> = { teamtrack: "TeamTrack ID", email: "email", name: "name" };

export default function TeamtrackImport() {
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState<"all" | "check" | "new" | "update">("all");
  const [done, setDone] = useState<{ added: number; updated: number } | null>(null);

  async function run(apply: boolean, text = csv) {
    if (!text) return;
    setBusy(true);
    try {
      const r = await fetch("/api/crew/import/teamtrack", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv: text, apply }) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) return alertDialog(x.error ?? "That didn't work");
      if (apply) { setDone({ added: x.added, updated: x.updated }); setReport(null); }
      else { setReport(x); setDone(null); }
    } catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  async function pick(f: File | undefined) {
    if (!f) return;
    const text = await f.text();
    setCsv(text); setFileName(f.name); setDone(null);
    await run(false, text);
  }

  const rows = report?.rows.filter(r => show === "all" || (show === "check" ? r.problems.length > 0 : r.action === show)) ?? [];
  const s = report?.summary;

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <Link href="/crew" className="text-sm" style={muted}>← Crew</Link>
        <h1 className="text-2xl font-bold text-white mt-1">Import from TeamTrack</h1>
        <p className="text-sm mt-1" style={muted}>Choose TeamTrack&apos;s freelancer export (CSV). You&apos;ll see a dry run first: who&apos;s new, who&apos;s already here and anything to check. &quot;Crew&quot; come in as crew; Production Carp and Production Electrics as freelancers. Nothing already in the Hub is overwritten. If the export has skills, their ratings and skill notes come too (gaps only), and skills the Hub hasn&apos;t got go in a &quot;From TeamTrack&quot; group on the <Link href="/crew/skills" className="underline">skills list</Link> to sort later. Rates come from the rate card, and tickets are added in the crew app.</p>
      </div>

      <label className="block rounded-lg border p-4 text-sm cursor-pointer" style={card}>
        <span className="font-semibold text-white">TeamTrack export</span>
        <input type="file" accept=".csv,text/csv" className="block mt-2 text-sm" style={muted} disabled={busy} onChange={e => pick(e.target.files?.[0])} />
        {fileName && <span className="block mt-1" style={muted}>{fileName}</span>}
      </label>

      {busy && <p className="text-sm" style={muted}>Reading…</p>}
      {done && (
        <div role="status" className="rounded-lg border p-4 text-sm" style={card}>
          <p className="text-white font-semibold m-0">Imported: {done.added} added, {done.updated} updated.</p>
          <p className="m-0 mt-1" style={muted}>They&apos;re in the <Link href="/crew" className="underline">crew directory</Link>. Invite people to the crew app from their profiles when you&apos;re ready.</p>
        </div>
      )}

      {report && s && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[["New", s.new, `${s.crew} crew, ${s.freelancers} freelancers`], ["Already here", s.update + s.same, `${s.update} with gaps to fill`], ["To check", s.toCheck, "flagged below"], ["Skipped", s.skipped, `of ${s.rows} rows`]].map(([k, v, line]) => (
              <div key={k as string} className="rounded-lg border p-3" style={card}><div className="text-xs" style={muted}>{k}</div><div className="text-2xl font-bold text-white">{v}</div><div className="text-xs" style={muted}>{line}</div></div>
            ))}
          </div>
          {!!s.skills && (
            <div className="rounded-lg border p-3 text-sm" style={card}>
              <p className="text-white m-0"><strong>{s.skills} skills</strong> and <strong>{s.ratings} ratings</strong> in the file. {s.skillsToAdd ? `${s.skillsToAdd} skills will be added to "From TeamTrack" for you to sort into groups:` : "Every skill is already on the Hub's list."}</p>
              {!!s.skillsToAdd && <p className="m-0 mt-1" style={muted}>{report.skills?.filter(k => !k.skillId).map(k => k.addAs ?? k.name).join(", ")}</p>}
            </div>
          )}
          {report.skipped.length > 0 && <p className="text-sm" style={{ color: "#fca5a5" }}>Skipped: {report.skipped.map(x => `line ${x.line} (${x.why})`).join("; ")}</p>}
          <div className="flex gap-2 flex-wrap items-center">
            {(["all", "check", "new", "update"] as const).map(k => (
              <button key={k} type="button" onClick={() => setShow(k)} aria-pressed={show === k} className="px-3 py-1 rounded text-xs font-semibold border" style={{ borderColor: "var(--psg-card-border)", backgroundColor: show === k ? "var(--psg-blue)" : "transparent", color: show === k ? "#fff" : "var(--psg-muted)" }}>
                {{ all: "All", check: "To check", new: "New", update: "Gaps to fill" }[k]}
              </button>
            ))}
            <span className="flex-1" />
            <button type="button" disabled={busy || s.new + s.update === 0} onClick={async () => { if (await confirmDialog(`Import now? ${s.new} new ${s.new === 1 ? "person" : "people"} added and ${s.update} updated (gaps filled only).`, { confirmLabel: "Import" })) run(true); }}
              className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90 disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>
              {s.new + s.update === 0 ? "Nothing to import" : `Import ${s.new + s.update}`}
            </button>
          </div>
          <div className="overflow-x-auto rounded-lg border" style={card}>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs" style={muted}>{["Line", "Name", "Comes in as", "Email · phone", "TeamTrack", "What happens"].map(h => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.line} className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="px-3 py-2" style={muted}>{r.line}</td>
                    <td className="px-3 py-2 text-white">{r.name}</td>
                    <td className="px-3 py-2" style={muted}>{r.workerType === "crew" ? "Crew" : "Freelancer"} · {r.discipline}</td>
                    <td className="px-3 py-2" style={muted}>{[r.email, r.phone].filter(Boolean).join(" · ") || "None"}</td>
                    <td className="px-3 py-2" style={muted}>{r.jobs ? `${r.jobs} job${r.jobs === 1 ? "" : "s"}` : "Never booked"}</td>
                    <td className="px-3 py-2">
                      <span className="text-white">{ACTION[r.action]}</span>
                      {r.matchedOn && <span style={muted}> (matched on {ON[r.matchedOn]}{r.changes.length ? `; adds ${r.changes.join(", ")}` : ""})</span>}
                      {r.problems.map((p, i) => <div key={i} className="text-xs mt-0.5" style={{ color: "#fcd34d" }}>{p}</div>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
