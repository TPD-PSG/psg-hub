"use client";

import { useEffect, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import type { RecSagePage } from "@/lib/recruitmentSage";
import { Badge, Btn, card, day, field, fieldStyle, muted, plural } from "../recUi";

const get = () => fetch("/api/recruitment/sage", { cache: "no-store" }).then(async r => (r.ok ? r.json() : { error: (await r.json().catch(() => ({}))).error ?? "Only admins move data from Sage" }));

export default function SageView() {
  const [d, setD] = useState<RecSagePage | { error: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    get().then(x => { if (on) setD(x); });
    return () => { on = false; };
  }, []);
  const after = async (r: Response, ok: string) => {
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    setNote(r.ok ? ok : j.error ?? "That didn't work");
    setD(await get());
  };
  const post = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true); setNote(null);
    await after(await fetch("/api/recruitment/sage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), ok);
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setNote(null);
    const fd = new FormData();
    fd.append("file", f);
    await after(await fetch("/api/recruitment/sage", { method: "POST", body: fd }), "Snapshot checked");
  };
  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  if ("error" in d) return <p className="text-sm" style={muted}>{d.error}</p>;
  const v = d.done ?? d.last;
  const sec = "rounded-xl border p-4 space-y-3";
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-white m-0">Move from Sage Recruitment</h2>
        <p className="text-sm m-0 mt-1" style={muted}>A one-off move: open jobs with everyone on them, and from closed jobs only people who agreed to &quot;any position&quot; (the talent pool). Nothing in Sage is changed or deleted.</p>
      </div>
      {note && <p role="status" className="text-sm text-white m-0">{note}</p>}
      {d.done ? (
        <section className={sec} style={card} aria-label="Moved">
          <div className="flex items-center gap-2"><Badge tone="good">Moved</Badge><span className="text-sm text-white">{day(d.done.importedAt)}</span></div>
          {d.done.summary && <p className="text-sm text-white m-0">{plural(d.done.summary.jobs, "job")}, {plural(d.done.summary.applicants, "applicant")} ({d.done.summary.talentPool} in the talent pool), {plural(d.done.summary.files, "file")} and {plural(d.done.summary.comments, "comment")} moved.{d.done.summary.filesMissed ? ` ${plural(d.done.summary.filesMissed, "file")} couldn't be copied: get those from Sage by hand.` : ""}</p>}
          <p className="text-sm m-0" style={muted}>Open jobs came across as drafts: check each advert on the Jobs page, then publish it. Then switch Sage Recruitment off (see the to-do list).</p>
        </section>
      ) : (
        <section className={sec} style={card} aria-label="Read Sage">
          <h3 className="text-base font-bold text-white m-0">1 · Read what&apos;s in Sage</h3>
          <p className="text-sm m-0" style={muted}>{d.ready ? "Sage is connected. Reading only looks: nothing moves until step 3." : "Sage isn't connected yet (SAGE_HR_SUBDOMAIN and SAGE_HR_API_KEY on the live server). You can upload a snapshot file instead."}</p>
          <div className="flex flex-wrap gap-3 items-center">
            {d.ready && <Btn kind="primary" disabled={busy} onClick={() => post({ action: "check" }, "Sage read")}>{busy ? "Reading…" : d.last ? "Read Sage again" : "Read Sage"}</Btn>}
            <label className="text-sm font-bold px-3 py-1.5 cursor-pointer" style={{ border: "1px solid #C9D2F0", color: "#C9D2F0" }}>
              Upload a snapshot file
              <input type="file" accept=".json,application/json" className="sr-only" disabled={busy} onChange={e => upload(e.target.files?.[0])} />
            </label>
          </div>
        </section>
      )}
      {v && (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            {[["In Sage", `${v.totals.jobs} jobs`, `${v.totals.applicants} applicants`], ["Moving", `${v.moving.jobs} jobs`, `${v.moving.applicants} applicants`], ["Talent pool", v.moving.talentPool, "agreed to any position"], ["Left in Sage", `${v.leftBehind.applicants} applicants`, "closed, this job only (or hired)"]].map(([l, a, b]) => (
              <section key={String(l)} className="rounded-xl border px-4 py-3" style={card} aria-label={String(l)}>
                <div className="text-[11px] uppercase tracking-wider" style={muted}>{l}</div>
                <div className="text-xl font-semibold text-white mt-1">{a}</div>
                <div className="text-xs" style={muted}>{b}</div>
              </section>
            ))}
          </div>
          <section className="rounded-xl border overflow-x-auto" style={card} aria-label="Jobs in Sage">
            <h3 className="text-base font-bold text-white m-0 px-4 pt-4">2 · Check each job&apos;s company</h3>
            <p className="text-sm m-0 px-4" style={muted}>Every job sits under Production Solutions Group in Sage. Move workshop jobs to The Workshop Stoke. Read {day(v.readAt)}, {v.from === "api" ? "from Sage" : "from a file"}; {plural(v.totals.files, "file")}, {plural(v.totals.comments, "comment")}.</p>
            <table className="w-full text-sm mt-2">
              <thead><tr className="text-left text-[11px] uppercase tracking-wider" style={muted}><th className="px-4 py-2 font-normal">Job</th><th className="px-4 py-2 font-normal">In Sage</th><th className="px-4 py-2 font-normal">Moving</th><th className="px-4 py-2 font-normal">Company</th></tr></thead>
              <tbody>
                {v.jobs.map(j => (
                  <tr key={j.sageId} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="px-4 py-2 text-white font-semibold">{j.title}{j.team && <span className="text-xs font-normal" style={muted}> · {j.team}</span>}</td>
                    <td className="px-4 py-2 text-white">{j.open ? "Open" : "Closed"} · {plural(j.applicants, "applicant")}</td>
                    <td className="px-4 py-2">{j.moving ? <span className="text-white">{plural(j.movingApplicants, "applicant")}</span> : <span style={muted}>Stays in Sage</span>}</td>
                    <td className="px-4 py-2">
                      {d.done || !j.moving ? <span className="text-white">{j.company}</span> : (
                        <select aria-label={`Company for ${j.title}`} value={j.company} disabled={busy} onChange={e => post({ action: "company", id: v.id, sageId: j.sageId, company: e.target.value }, "Saved")} className={field} style={{ ...fieldStyle, width: "auto" }}>
                          <option value="PSG">Production Solutions Group</option><option value="TWS">The Workshop Stoke</option>
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {!d.done && (
            <section className={sec} style={card} aria-label="Move across">
              <h3 className="text-base font-bold text-white m-0">3 · Move it across</h3>
              <p className="text-sm m-0" style={muted}>Moves {plural(v.moving.jobs, "job")} and {plural(v.moving.applicants, "applicant")} with their CVs, comments and history. You can only do this once.</p>
              {v.summary?.failed && <p className="text-sm m-0" style={{ color: "#FFB4A8" }}>Last time it stopped part way ({v.summary.failed}). Press Move again to carry on: what moved already is skipped.</p>}
              <Btn kind="primary" disabled={busy} onClick={async () => {
                if (await confirmDialog(`Move ${v.moving.jobs} jobs and ${v.moving.applicants} applicants from Sage into the Hub now? This can only be done once.`, { confirmLabel: "Move now" })) post({ action: "import", id: v.id }, "Moved across");
              }}>{busy ? "Moving…" : "Move now"}</Btn>
            </section>
          )}
        </>
      )}
    </div>
  );
}
