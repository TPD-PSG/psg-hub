"use client";

// Replacing TeamTrack, stage 1a (7 Dec 2026): a freelancer or crew member's profile. Skills, tickets and
// certificates with expiry, days they can't work, and the shows and crew jobs they've done.
import { useEffect, useState } from "react";
import Link from "next/link";
import { fmtDate } from "@/lib/format";
import { confirmDialog } from "@/components/Dialogs";
import { QUAL_KINDS, WORKER_TYPES, WORKS_FOR, type QualKind, type QualState } from "@/lib/crewCore";
import { DISCIPLINES } from "../CrewView";
import CrewPrivatePanel from "@/components/CrewPrivatePanel";
import CrewRatesPanel from "@/components/CrewRatesPanel";
import CrewAppPanel from "@/components/CrewAppPanel";
import CrewRatings from "./CrewRatings";
import CrewSkills from "./CrewSkills";
import { useCrewHref } from "@/components/CrewBase";

type Qual = { id: number; kind: string; title: string; number: string | null; issuedAt: string | null; expiresAt: string | null; state: QualState; file: { name: string; mime: string | null } | null; addedBy: string | null };
export type Profile = {
  id: number; name: string; discipline: string; skills: string[];
  phone: string | null; email: string | null; company: string | null; workerType: string; worksFor: string; notes: string | null;
  insurance: { provider: string | null; policyNo: string | null; coverType: string | null; expiresAt: string | null; state: QualState; copy?: { name: string } | null; byThemselves?: boolean; addedAt?: string | null };
  qualifications: Qual[];
  unavailable: { id: number; startDate: string; endDate: string; reason: string | null; addedBy: string | null; past: boolean }[];
  productions: { id: number; name: string; role: string | null; startDate: string | null; endDate: string | null }[];
  jobs: { date: string; role: string; what: string; productionId: number | null }[];
  canEdit: boolean;
};

const inp = "w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };

const STATE_CHIP: Record<QualState, { label: string; cls: string }> = {
  none: { label: "No expiry", cls: "bg-white/10 text-gray-300" },
  valid: { label: "Valid", cls: "bg-green-900/40 text-green-400" },
  expiring: { label: "Expiring", cls: "bg-yellow-900/60 text-yellow-300" },
  expired: { label: "Expired", cls: "bg-red-900/60 text-red-300" },
};

function Chip({ state, date }: { state: QualState; date: string | null }) {
  const c = STATE_CHIP[state];
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${c.cls}`}>{c.label}{date ? ` · ${fmtDate(date)}` : ""}</span>;
}

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-lg border p-4 space-y-3" style={card}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="font-semibold text-white">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const BLANK_QUAL = { kind: "first_aid" as QualKind, title: "", number: "", issuedAt: "", expiresAt: "" };

export default function CrewProfile({ id, initial }: { id: number; initial: Profile | null }) {
  const h = useCrewHref(); // crewing links stay inside the Rentals & Crew space
  const [p, setP] = useState<Profile | null>(initial);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [skill, setSkill] = useState("");
  const [addQual, setAddQual] = useState(false);
  const [qual, setQual] = useState(BLANK_QUAL);
  const [qualFile, setQualFile] = useState<File | null>(null);
  const [off, setOff] = useState({ startDate: "", endDate: "", reason: "" });
  const [showPast, setShowPast] = useState(false);

  useEffect(() => {
    if (initial) return;
    fetch(`/api/crew/${id}/profile`).then(async r => (r.ok ? setP(await r.json()) : setMissing(true))).catch(() => setMissing(true));
  }, [id, initial]);

  async function send(url: string, init: RequestInit) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(url, init);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "That didn't save. Try again."); return false; }
      setP(d);
      return true;
    } finally {
      setBusy(false);
    }
  }
  const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  if (missing) return <div className="space-y-3"><Link href={h("/crew")} className="text-sm text-blue-400">← Crew</Link><p className="text-white">That person isn&apos;t in the crew directory.</p></div>;
  if (!p) return <p style={muted}>Loading…</p>;

  const type = p.workerType === "crew" ? "crew" : "freelancer";
  const saveSkills = (skills: string[]) => send(`/api/crew/${id}/skills`, json("PUT", { skills }));
  const upcoming = p.unavailable.filter(u => !u.past);
  const past = p.unavailable.filter(u => u.past);
  const warnings = [p.insurance, ...p.qualifications].filter(q => q.state === "expired" || q.state === "expiring").length;

  async function submitQual(e: React.FormEvent) {
    e.preventDefault();
    const f = new FormData();
    Object.entries(qual).forEach(([k, v]) => f.append(k, v));
    if (qualFile) f.append("file", qualFile);
    if (await send(`/api/crew/${id}/qualifications`, { method: "POST", body: f })) { setQual(BLANK_QUAL); setQualFile(null); setAddQual(false); }
  }
  async function removeQual(q: Qual) {
    if (!await confirmDialog(`Remove ${q.title}${q.file ? " and its copy" : ""} from ${p!.name}'s profile?`, { danger: true, confirmLabel: "Remove" })) return;
    await send(`/api/crew/qualifications/${q.id}`, { method: "DELETE" });
  }
  async function submitOff(e: React.FormEvent) {
    e.preventDefault();
    if (await send(`/api/crew/${id}/unavailable`, json("POST", { ...off, endDate: off.endDate || off.startDate }))) setOff({ startDate: "", endDate: "", reason: "" });
  }

  return (
    <div className="space-y-5 max-w-5xl">
      <Link href={h("/crew")} className="text-sm text-blue-400 hover:text-blue-300">← Crew</Link>

      {/* Who they are */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl font-bold text-white text-balance">{p.name}</h1>
          <div className="flex gap-2 flex-wrap items-center text-sm">
            <span className={`text-xs px-1.5 py-0.5 rounded ${type === "crew" ? "bg-teal-900/50 text-teal-300" : "bg-white/10 text-gray-300"}`}>{WORKER_TYPES[type]}</span>
            {p.worksFor !== "psg" && <span className="text-xs px-1.5 py-0.5 rounded bg-amber-900/40 text-amber-300">{WORKS_FOR[p.worksFor as keyof typeof WORKS_FOR] ?? p.worksFor}</span>}
            <span style={muted}>{p.discipline}{p.company ? ` · ${p.company}` : ""}</span>
          </div>
          <div className="text-sm flex gap-4 flex-wrap" style={muted}>
            {p.email && <a href={`mailto:${p.email}`} className="hover:text-white">{p.email}</a>}
            {p.phone && <a href={`tel:${p.phone}`} className="hover:text-white">{p.phone}</a>}
          </div>
        </div>
        {warnings > 0 && <span className="text-sm px-3 py-1.5 rounded-lg border border-yellow-500/40 bg-yellow-900/20 text-yellow-300">⚠ {warnings} {warnings === 1 ? "thing needs" : "things need"} renewing</span>}
      </div>

      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}

      {/* Skills */}
      <Section title="What they can do">
        <div className="flex gap-2 flex-wrap items-center">
          <span className="text-sm px-2 py-1 rounded bg-blue-900/40 text-blue-200">{p.discipline} <span className="text-xs opacity-70">(main)</span></span>
          {p.skills.map(s => (
            <span key={s} className="text-sm px-2 py-1 rounded bg-white/10 text-white flex items-center gap-1.5">
              {s}
              {p.canEdit && <button aria-label={`Remove ${s}`} disabled={busy} onClick={() => saveSkills(p.skills.filter(x => x !== s))} className="text-xs hover:text-red-300" style={muted}>×</button>}
            </span>
          ))}
          {p.skills.length === 0 && <span className="text-sm" style={muted}>Nothing else added yet.</span>}
        </div>
        {p.canEdit && (
          <form className="flex gap-2 flex-wrap" onSubmit={e => { e.preventDefault(); if (skill.trim()) saveSkills([...p.skills, skill]).then(ok => ok && setSkill("")); }}>
            <input list="crew-skill-list" aria-label="Add a skill" className={inp + " max-w-xs"} style={inpStyle} value={skill} onChange={e => setSkill(e.target.value)} placeholder="Add another job they can do" maxLength={40} />
            <datalist id="crew-skill-list">{DISCIPLINES.filter(d => d !== "Other" && d !== p.discipline && !p.skills.includes(d)).map(d => <option key={d} value={d} />)}</datalist>
            <button disabled={busy || !skill.trim()} className="text-white px-3 py-2 rounded text-sm disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Add</button>
          </form>
        )}
      </Section>

      {/* Skill ratings, like TeamTrack (7 Dec 2026) */}
      <CrewSkills crewId={p.id} />

      {/* Qualifications */}
      <Section title="Qualifications and insurance" action={p.canEdit && !addQual ? <button onClick={() => setAddQual(true)} className="text-sm text-blue-400 hover:text-blue-300">+ Add qualification</button> : undefined}>
        <p className="text-xs" style={muted}>Amber within 60 days of running out, red once it has.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left" style={muted}><th className="py-2 pr-3 font-medium">What</th><th className="py-2 pr-3 font-medium">Number</th><th className="py-2 pr-3 font-medium">Issued</th><th className="py-2 pr-3 font-medium">Status</th><th className="py-2 pr-3 font-medium">Copy</th><th /></tr></thead>
            <tbody>
              <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                <td className="py-2 pr-3 text-white">Public liability insurance{p.insurance.provider ? <div className="text-xs" style={muted}>{p.insurance.provider}{p.insurance.coverType ? ` · ${p.insurance.coverType}` : ""}</div> : null}{p.insurance.byThemselves && p.insurance.addedAt ? <div className="text-xs" style={muted}>Added by them {fmtDate(p.insurance.addedAt.slice(0, 10))}</div> : null}</td>
                <td className="py-2 pr-3" style={muted}>{p.insurance.policyNo || "—"}</td>
                <td className="py-2 pr-3" style={muted}>—</td>
                <td className="py-2 pr-3">{p.insurance.expiresAt ? <Chip state={p.insurance.state} date={p.insurance.expiresAt} /> : <span style={muted}>Not recorded</span>}</td>
                <td className="py-2 pr-3">{p.insurance.copy ? <a href={`/api/crew/${p.id}/insurance-file`} target="_blank" rel="noreferrer" className="text-blue-400 hover:text-blue-300">Open</a> : <span style={muted}>—</span>}</td>
                <td className="py-2 text-xs" style={muted}>Change on the directory</td>
              </tr>
              {p.qualifications.map(q => (
                <tr key={q.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="py-2 pr-3 text-white">{q.title}<div className="text-xs" style={muted}>{QUAL_KINDS[q.kind as QualKind] ?? q.kind}</div></td>
                  <td className="py-2 pr-3" style={muted}>{q.number || "—"}</td>
                  <td className="py-2 pr-3" style={muted}>{fmtDate(q.issuedAt)}</td>
                  <td className="py-2 pr-3"><Chip state={q.state} date={q.expiresAt} /></td>
                  <td className="py-2 pr-3">{q.file ? <a href={`/api/crew/qualifications/${q.id}/file`} target="_blank" rel="noreferrer" className="text-blue-400 hover:text-blue-300">Open</a> : <span style={muted}>—</span>}</td>
                  <td className="py-2 text-right">{p.canEdit && <button onClick={() => removeQual(q)} disabled={busy} className="text-xs text-red-400 hover:text-red-300">Remove</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {addQual && (
          <form onSubmit={submitQual} className="grid gap-3 sm:grid-cols-2 border-t pt-3" style={{ borderColor: "var(--psg-card-border)" }}>
            <label className="text-sm space-y-1" style={muted}>Kind
              <select className={inp} style={inpStyle} value={qual.kind} onChange={e => setQual(q => ({ ...q, kind: e.target.value as QualKind }))}>
                {(Object.keys(QUAL_KINDS) as QualKind[]).map(k => <option key={k} value={k}>{QUAL_KINDS[k]}</option>)}
              </select>
            </label>
            <label className="text-sm space-y-1" style={muted}>Name on the card
              <input required className={inp} style={inpStyle} value={qual.title} onChange={e => setQual(q => ({ ...q, title: e.target.value }))} placeholder="e.g. First Aid at Work" maxLength={80} />
            </label>
            <label className="text-sm space-y-1" style={muted}>Number
              <input className={inp} style={inpStyle} value={qual.number} onChange={e => setQual(q => ({ ...q, number: e.target.value }))} maxLength={60} />
            </label>
            <label className="text-sm space-y-1" style={muted}>Copy (PDF or photo, up to 10 MB)
              <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/heic" className="block w-full text-sm text-white" onChange={e => setQualFile(e.target.files?.[0] ?? null)} />
            </label>
            <label className="text-sm space-y-1" style={muted}>Issued
              <input type="date" className={inp} style={inpStyle} value={qual.issuedAt} onChange={e => setQual(q => ({ ...q, issuedAt: e.target.value }))} />
            </label>
            <label className="text-sm space-y-1" style={muted}>Runs out
              <input type="date" className={inp} style={inpStyle} value={qual.expiresAt} onChange={e => setQual(q => ({ ...q, expiresAt: e.target.value }))} />
            </label>
            <div className="sm:col-span-2 flex gap-3">
              <button disabled={busy} className="text-white px-4 py-2 rounded text-sm disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Saving…" : "Add qualification"}</button>
              <button type="button" onClick={() => { setAddQual(false); setQual(BLANK_QUAL); setQualFile(null); }} className="border px-4 py-2 rounded text-sm" style={{ borderColor: "var(--psg-card-border)", ...muted }}>Cancel</button>
            </div>
          </form>
        )}
      </Section>

      {/* Can't work */}
      <Section title="Days they can't work">
        {upcoming.length === 0 ? <p className="text-sm" style={muted}>No days off coming up.</p> : (
          <ul className="space-y-1.5">
            {upcoming.map(u => (
              <li key={u.id} className="text-sm flex items-center justify-between gap-3 flex-wrap">
                <span className="text-white">{u.startDate === u.endDate ? fmtDate(u.startDate) : `${fmtDate(u.startDate)} to ${fmtDate(u.endDate)}`}{u.reason && <span style={muted}> · {u.reason}</span>}</span>
                {p.canEdit && <button disabled={busy} onClick={() => send(`/api/crew/unavailable/${u.id}`, { method: "DELETE" })} className="text-xs text-red-400 hover:text-red-300">Remove</button>}
              </li>
            ))}
          </ul>
        )}
        {past.length > 0 && (
          <div>
            <button onClick={() => setShowPast(s => !s)} className="text-xs text-blue-400">{showPast ? "Hide" : "Show"} {past.length} past</button>
            {showPast && <ul className="mt-1 space-y-1 text-sm" style={muted}>{past.map(u => <li key={u.id}>{u.startDate === u.endDate ? fmtDate(u.startDate) : `${fmtDate(u.startDate)} to ${fmtDate(u.endDate)}`}{u.reason ? ` · ${u.reason}` : ""}</li>)}</ul>}
          </div>
        )}
        {p.canEdit && (
          <form onSubmit={submitOff} className="flex gap-2 flex-wrap items-end border-t pt-3" style={{ borderColor: "var(--psg-card-border)" }}>
            <label className="text-sm space-y-1" style={muted}>From<input required type="date" className={inp} style={inpStyle} value={off.startDate} onChange={e => setOff(o => ({ ...o, startDate: e.target.value }))} /></label>
            <label className="text-sm space-y-1" style={muted}>To<input type="date" className={inp} style={inpStyle} value={off.endDate} min={off.startDate || undefined} onChange={e => setOff(o => ({ ...o, endDate: e.target.value }))} /></label>
            <label className="text-sm space-y-1 flex-1 min-w-[10rem]" style={muted}>Why (optional)<input className={inp} style={inpStyle} value={off.reason} onChange={e => setOff(o => ({ ...o, reason: e.target.value }))} placeholder="Holiday, another job…" maxLength={120} /></label>
            <button disabled={busy || !off.startDate} className="text-white px-3 py-2 rounded text-sm disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Add</button>
          </form>
        )}
      </Section>

      {/* Private details (stage 1b): locked, logged */}
      <CrewAppPanel crewId={p.id} canEdit={p.canEdit} />
      {p.canEdit && <CrewRatings crewId={p.id} />}
      <CrewPrivatePanel crewId={p.id} name={p.name} />
      <CrewRatesPanel key={`${p.id}-${p.workerType}`} crewId={p.id} roles={[p.discipline, ...p.skills]} workerType={p.workerType} />

      {/* Past work */}
      <Section title="Work with us">
        {p.productions.length === 0 && p.jobs.length === 0 ? <p className="text-sm" style={muted}>Nothing booked through the Hub yet.</p> : (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="min-w-0">
              <h3 className="text-xs font-semibold uppercase tracking-widest mb-2" style={muted}>Shows</h3>
              {p.productions.length === 0 ? <p className="text-sm" style={muted}>None.</p> : (
                <ul className="space-y-1 text-sm">{p.productions.map(pr => <li key={`${pr.id}-${pr.role}`}><Link href={`/productions/${pr.id}`} className="text-white hover:underline">{pr.name}</Link>{pr.role && <span style={muted}> · {pr.role}</span>}{pr.startDate && <span style={muted}> · {fmtDate(pr.startDate)}</span>}</li>)}</ul>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-semibold uppercase tracking-widest mb-2" style={muted}>Crew jobs</h3>
              {p.jobs.length === 0 ? <p className="text-sm" style={muted}>None.</p> : (
                <ul className="space-y-1 text-sm">{p.jobs.map((j, i) => <li key={i}><span className="text-white">{fmtDate(j.date)}</span> <span style={muted}>· {j.role} · {j.what}</span></li>)}</ul>
              )}
            </div>
          </div>
        )}
      </Section>

      {p.notes && <Section title="Notes"><p className="text-sm whitespace-pre-wrap" style={muted}>{p.notes}</p></Section>}
    </div>
  );
}
