"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { RecTalentPool } from "@/lib/recruitmentPool";
import { Btn, card, day, field, fieldStyle, muted, plural } from "../recUi";

export default function PoolView() {
  const [d, setD] = useState<RecTalentPool | null | "no">(null);
  const [q, setQ] = useState("");
  const [company, setCompany] = useState("");
  const [pick, setPick] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const get = useCallback((qq: string, cc: string) => fetch(`/api/recruitment/pool?q=${encodeURIComponent(qq)}&company=${cc}`, { cache: "no-store" }).then(r => (r.ok ? r.json() : "no")).catch(() => "no"), []);
  useEffect(() => {
    let on = true;
    const t = setTimeout(() => get(q, company).then(x => { if (on) setD(x); }), 250);
    return () => { on = false; clearTimeout(t); };
  }, [q, company, get]);
  const act = async (id: number, body: Record<string, unknown>) => {
    setBusy(id);
    const r = await fetch("/api/recruitment/pool", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, id }) });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    setMsg(m => ({ ...m, [id]: !r.ok ? j.error ?? "That didn't work" : body.action === "add" ? "Added to the job's board" : j.emailed ? "Emailed" : "Link made (not emailed)" }));
    if (r.ok) get(q, company).then(x => setD(x));
  };
  if (d === "no") return <p className="text-sm" style={muted}>Recruitment is for Hub staff.</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs space-y-1 block flex-1 min-w-[200px]" style={muted}><span>Search names, jobs and experience</span><input value={q} onChange={e => setQ(e.target.value)} className={field} style={fieldStyle} maxLength={100} /></label>
        <label className="text-xs space-y-1 block" style={muted}><span>Company</span>
          <select value={company} onChange={e => setCompany(e.target.value)} className={field} style={fieldStyle}><option value="">Both</option><option value="PSG">Production Solutions Group</option><option value="TWS">The Workshop Stoke</option></select>
        </label>
      </div>
      {d === null ? <p className="text-sm" style={muted}>Loading…</p> : (
        <>
          <p className="text-sm m-0" style={muted}>{plural(d.people.length, "person", "people")} agreed we could keep their details for any job. Details are deleted {d.keep.talentPoolMonths} months after they agreed, unless they agree again.</p>
          <section className="rounded-xl border overflow-x-auto" style={card} aria-label="Talent pool">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wider" style={muted}><th className="px-4 py-2 font-normal">Who</th><th className="px-4 py-2 font-normal">Applied for</th><th className="px-4 py-2 font-normal">Score</th><th className="px-4 py-2 font-normal">Details deleted</th><th className="px-4 py-2 font-normal">Put forward for</th><th className="px-4 py-2 font-normal">Keep longer</th></tr></thead>
              <tbody>
                {!d.people.length && <tr><td colSpan={6} className="px-4 py-3" style={muted}>No one in the talent pool{q ? " matches that" : " yet"}.</td></tr>}
                {d.people.map(p => {
                  const jobs = d.openJobs.filter(j => j.id !== p.jobId);
                  return (
                    <tr key={p.id} className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="px-4 py-2"><Link href={`/recruitment/applicants/${p.id}`} className="text-white font-semibold no-underline">{p.name}</Link><div className="text-xs" style={muted}>{p.roles.join(" · ") || p.source}</div></td>
                      <td className="px-4 py-2 text-white">{p.appliedFor} <span className="text-xs" style={muted}>{p.company} · {p.status}</span></td>
                      <td className="px-4 py-2 text-white tabular-nums">{p.score ?? "–"}</td>
                      <td className="px-4 py-2 text-white whitespace-nowrap">{p.deleteOn ? day(p.deleteOn) : <span style={muted}>Still on a live job</span>}</td>
                      <td className="px-4 py-2">
                        {jobs.length ? (
                          <div className="flex gap-2 items-center">
                            <select aria-label={`Open job for ${p.name}`} value={pick[p.id] ?? ""} onChange={e => setPick({ ...pick, [p.id]: e.target.value })} className={field} style={{ ...fieldStyle, minWidth: 140 }}>
                              <option value="">Choose a job</option>
                              {jobs.map(j => <option key={j.id} value={j.id}>{j.title} ({j.company})</option>)}
                            </select>
                            <Btn disabled={!pick[p.id] || busy === p.id} onClick={() => act(p.id, { action: "add", jobId: Number(pick[p.id]) })}>Add</Btn>
                          </div>
                        ) : <span className="text-xs" style={muted}>No other open jobs</span>}
                      </td>
                      <td className="px-4 py-2">
                        <Btn disabled={busy === p.id} onClick={() => act(p.id, { action: "ask" })}>{p.askedAt ? "Ask again" : "Ask them"}</Btn>
                        {p.askedAt && <div className="text-xs mt-1" style={muted}>Asked {day(p.askedAt)}</div>}
                        {msg[p.id] && <div className="text-xs mt-1 text-white" role="status">{msg[p.id]}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
