"use client";

// Group H&S stage 2 (board 4 of the mock-ups, 10 Dec 2026): the group policy with its versions, the
// draft being written and issued (an admin signs), read and signed, who is responsible, the
// arrangements on each site and the policies under it.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import SignaturePad from "@/components/SignaturePad";
import PolicyText from "./PolicyText";
import { POLICY_STATE_LABEL, SECTIONS, SUB_STATE_LABEL, missingToIssue, reviewDate, type SectionKey } from "@/lib/hsPolicyCore";
import type { PolicyPage } from "@/lib/hsPolicy";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
const day = (d: string | Date | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const TONE = { good: { background: "#123B2C", color: "#7FE0A8" }, warn: { background: "#2A2410", color: "#F2C46B" }, bad: { background: "#3A1820", color: "#FFB4A8" } };
const STATE_TONE = { none: TONE.bad, in_date: TONE.good, review_soon: TONE.warn, overdue: TONE.bad } as const;
const SUB_TONE = { to_write: TONE.bad, in_date: TONE.good, review_due: TONE.warn, overdue: TONE.bad, no_date: TONE.warn } as const;

function Panel({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="rounded-xl border px-4 py-3" style={card} aria-label={title}>
      <div className="flex flex-wrap items-center gap-2 mb-2"><h2 className="text-base font-bold text-white m-0 mr-auto">{title}</h2>{aside}</div>
      {children}
    </section>
  );
}
const Badge = ({ tone, children }: { tone: { background: string; color: string }; children: React.ReactNode }) => <span className="text-xs font-bold px-2.5 py-0.5 whitespace-nowrap" style={tone}>{children}</span>;
const SmallButton = ({ onClick, children, kind = "outline", disabled }: { onClick: () => void; children: React.ReactNode; kind?: "outline" | "primary"; disabled?: boolean }) =>
  <button type="button" onClick={onClick} disabled={disabled} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={kind === "primary" ? primary : outline}>{children}</button>;

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
  if (!r?.ok) { await alertDialog((await r?.json().catch(() => null))?.error ?? "That didn't save. Try again."); return null; }
  return r.json().catch(() => ({}));
}

export default function HsPolicyView({ data, company }: { data: PolicyPage; company: { id: number; code: string; name: string } | null }) {
  const router = useRouter();
  const [d, setD] = useState(data);
  const [reading, setReading] = useState(false);
  const [history, setHistory] = useState(false);
  const [earlier, setEarlier] = useState(false);
  const [editing, setEditing] = useState<null | "roles" | "arrangements" | "subs">(null);
  const refresh = async () => { const r = await fetch("/api/hs/policy").then(x => (x.ok ? x.json() : null)).catch(() => null); if (r) setD(r); router.refresh(); };
  const cur = d.current;

  async function pdf(which: "current" | "draft") {
    const { buildPolicyPdf } = await import("@/lib/hsPolicyPdf");
    const v = which === "current" ? cur! : d.draft!;
    const tables = which === "current" ? cur!.snapshot ?? { roles: d.roles.map(r => ({ title: r.title, who: r.who, covers: r.covers })), sites: d.sites, arrangements: d.arrangements } : { roles: d.roles.map(r => ({ title: r.title, who: r.who, covers: r.covers })), sites: d.sites, arrangements: d.arrangements };
    const doc = await buildPolicyPdf({ ...v, snapshot: null, signature: which === "current" ? cur!.signature : null }, tables, d.subPolicies);
    doc.save(`PSG Health and Safety Policy v${v.number}${which === "draft" ? " DRAFT" : ""}.pdf`);
  }
  async function startReview() {
    if (!(await confirmDialog(`Start version ${(d.versions[0]?.number ?? 0) + 1}? It starts as a copy of the latest text for you to review; the current version stays in force until you issue the new one.`))) return;
    if (await send("/api/hs/policy/versions", "POST")) refresh();
  }

  const roles = company ? d.roles.filter(r => r.companyId == null || r.companyId === company.id) : d.roles;
  const groups = company ? d.reads.staff.filter(g => g.label === company.name || (company.code === "PSG" && g.label === "PSG staff")) : d.reads.staff;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        <div className="space-y-4 min-w-0">
          <Panel title="Health and Safety Policy" aside={<Badge tone={STATE_TONE[d.state]}>{POLICY_STATE_LABEL[d.state]}</Badge>}>
            <p className="text-sm m-0" style={muted}>
              {cur ? <>Version {cur.number} · issued {day(cur.issuedAt)}{cur.signedName ? ` · signed ${cur.signedName}${cur.signedRole ? `, ${cur.signedRole}` : ""}` : ""}{cur.reviewDue ? ` · review by ${day(cur.reviewDue)}` : ""}</> : "No version has been issued in the Hub yet."}
            </p>
            <div className="grid gap-2 sm:grid-cols-3 mt-3">
              {SECTIONS.map((s, i) => <div key={s.key} className="border p-3" style={{ borderColor: "var(--psg-card-border)" }}><strong className="text-sm text-white">{i + 1} · {s.title}</strong><span className="block text-xs mt-1" style={muted}>{s.hint}</span></div>)}
            </div>
            <div className="flex flex-wrap gap-2 mt-3">
              {d.me.editor && !d.draft && <SmallButton kind="primary" onClick={startReview}>Start review (version {(d.versions[0]?.number ?? 0) + 1})</SmallButton>}
              {cur && (cur.statement || cur.generalPolicy || cur.arrangementsText) && <SmallButton onClick={() => setReading(true)}>Read it</SmallButton>}
              {cur && (cur.statement || cur.generalPolicy || cur.arrangementsText) && <SmallButton onClick={() => pdf("current")}>Download pack (PDF)</SmallButton>}
              {cur?.fileName && <a href={`/api/hs/policy/versions/${cur.id}/file`} target="_blank" rel="noopener noreferrer" className="text-sm font-bold px-3 py-1.5 no-underline" style={outline}>Open {cur.fileName}</a>}
              {d.versions.length > 0 && <SmallButton onClick={() => setHistory(true)}>Version history</SmallButton>}
              {d.me.admin && <SmallButton onClick={() => setEarlier(true)}>Add an earlier version</SmallButton>}
            </div>
          </Panel>

          {d.draft && <DraftEditor data={d} onChange={refresh} onPdf={() => pdf("draft")} />}

          <Panel title="Organisation: who is responsible" aside={d.me.editor && <SmallButton onClick={() => setEditing("roles")}>Edit</SmallButton>}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead><tr className="text-left text-[11px]" style={muted}><th className="font-bold py-1.5 pr-3">Role</th><th className="font-bold py-1.5 pr-3">Who</th><th className="font-bold py-1.5">Covers</th></tr></thead>
                <tbody>{roles.map(r => <tr key={r.id} style={{ borderTop: "1px solid var(--psg-card-border)" }}><td className="py-2 pr-3 text-white">{r.title}</td><td className="py-2 pr-3" style={r.who ? { color: "#fff" } : muted}>{r.who || "Not named yet"}</td><td className="py-2" style={muted}>{r.covers}</td></tr>)}</tbody>
              </table>
            </div>
            <p className="text-xs m-0 mt-2" style={muted}>A company&apos;s H&amp;S lead looks after that company&apos;s risk assessments, checks and incidents.</p>
          </Panel>

          <Panel title="Arrangements by site" aside={d.me.editor && <SmallButton onClick={() => setEditing("arrangements")}>Edit</SmallButton>}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead><tr className="text-left text-[11px]" style={muted}><th className="font-bold py-1.5 pr-3">Arrangement</th>{d.sites.map(s => <th key={s.id} className="font-bold py-1.5 pr-3">{s.name}</th>)}</tr></thead>
                <tbody>{d.arrangements.map((a, i) => <tr key={i} style={{ borderTop: "1px solid var(--psg-card-border)" }}><td className="py-2 pr-3 text-white">{a.label}</td>{d.sites.map(s => <td key={s.id} className="py-2 pr-3" style={a.values[String(s.id)] ? { color: "#fff" } : muted}>{a.values[String(s.id)] || "—"}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </Panel>
        </div>

        <div className="space-y-4 min-w-0">
          <ReadAndSign data={d} groups={groups} onSigned={refresh} />
          <Panel title="Policies under it" aside={d.me.editor && <SmallButton onClick={() => setEditing("subs")}>Edit</SmallButton>}>
            <ul className="m-0 p-0 list-none">
              {d.subPolicies.map(s => (
                <li key={s.id} className="flex justify-between items-center gap-3 py-2 text-sm" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                  <span className="text-white min-w-0">{s.name}{s.item && <span className="block text-xs" style={muted}>{s.item.name}{s.item.version ? ` · ${s.item.version}` : ""}</span>}</span>
                  <Badge tone={SUB_TONE[s.state]}>{SUB_STATE_LABEL[s.state]}</Badge>
                </li>
              ))}
            </ul>
            <p className="text-xs m-0 mt-2" style={muted}>Each one&apos;s file, version and review date live in the <a href="/compliance" className="text-blue-300 hover:underline">compliance register</a>.</p>
          </Panel>
        </div>
      </div>

      {reading && cur && <Modal title={`Health and Safety Policy · version ${cur.number}`} onClose={() => setReading(false)}><PolicyText policy={cur} /></Modal>}
      {history && <Modal title="Version history" onClose={() => setHistory(false)}>
        <ul className="m-0 p-0 list-none">
          {d.versions.map(v => (
            <li key={v.id} className="py-2 text-sm flex flex-wrap gap-x-3 gap-y-1 items-center" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
              <strong className="text-white">Version {v.number}</strong>
              <span style={muted}>{v.status === "draft" ? "Being written" : `${v.status === "issued" ? "In force" : "Replaced"} · issued ${day(v.issuedAt)}${v.signedName ? ` by ${v.signedName}` : ""}`}</span>
              {v.status !== "draft" && <span style={muted}>· {v.reads} signed</span>}
              {v.fileName && <a href={`/api/hs/policy/versions/${v.id}/file`} target="_blank" rel="noopener noreferrer" className="text-blue-300 hover:underline">{v.fileName}</a>}
            </li>
          ))}
        </ul>
      </Modal>}
      {earlier && <EarlierVersion onClose={() => setEarlier(false)} onSaved={() => { setEarlier(false); refresh(); }} next={(d.versions.filter(v => v.status !== "draft")[0]?.number ?? 0) + 1} />}
      {editing === "roles" && <RolesEditor data={d} onClose={() => setEditing(null)} onSaved={x => { setD(x); setEditing(null); }} />}
      {editing === "arrangements" && <ArrangementsEditor data={d} onClose={() => setEditing(null)} onSaved={x => { setD(x); setEditing(null); }} />}
      {editing === "subs" && <SubPoliciesEditor data={d} onClose={() => setEditing(null)} onSaved={x => { setD(x); setEditing(null); }} />}
    </div>
  );
}

/** The next version, written in the Hub and issued with an admin's signature. */
function DraftEditor({ data: d, onChange, onPdf }: { data: PolicyPage; onChange: () => void; onPdf: () => void }) {
  const v = d.draft!;
  const [text, setText] = useState<Record<SectionKey, string>>({ statement: v.statement ?? "", generalPolicy: v.generalPolicy ?? "", arrangementsText: v.arrangementsText ?? "" });
  const [saved, setSaved] = useState(true);
  const [issuing, setIssuing] = useState(false);
  const save = async () => { if (await send(`/api/hs/policy/versions/${v.id}`, "PATCH", text)) setSaved(true); };
  const discard = async () => { if (await confirmDialog(`Throw away the draft of version ${v.number}? What's been written in it is lost.`) && (await send(`/api/hs/policy/versions/${v.id}`, "DELETE"))) onChange(); };
  const missing = missingToIssue(text);
  return (
    <Panel title={`Version ${v.number}: being written`} aside={<span className="text-xs" style={muted}>{saved ? "Saved" : "Not saved yet"}</span>}>
      <p className="text-xs m-0 mb-2" style={muted}>The current version stays in force until this one is issued. Write in plain words; leave a blank line between paragraphs.</p>
      <div className="space-y-3">
        {SECTIONS.map((s, i) => (
          <label key={s.key} className="block text-xs" style={muted}>
            <span className="text-sm font-bold text-white">{i + 1} · {s.title}</span> · {s.hint}
            <textarea rows={s.key === "statement" ? 5 : 8} className={`${field} mt-1`} style={fieldStyle} value={text[s.key]} maxLength={40000}
              onChange={e => { setText({ ...text, [s.key]: e.target.value }); setSaved(false); }} onBlur={() => !saved && save()} />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <SmallButton onClick={save} disabled={saved}>Save</SmallButton>
        <SmallButton onClick={async () => { if (!saved) await save(); onPdf(); }}>Draft PDF</SmallButton>
        {d.me.admin && <SmallButton kind="primary" disabled={missing.length > 0} onClick={async () => { if (!saved) await save(); setIssuing(true); }}>Sign and issue</SmallButton>}
        <SmallButton onClick={discard}>Throw away draft</SmallButton>
      </div>
      {missing.length > 0 && <p className="text-xs m-0 mt-2" style={{ color: "#F2C46B" }}>Still to write before it can be issued: {missing.join(", ")}.</p>}
      {!d.me.admin && <p className="text-xs m-0 mt-2" style={muted}>An admin (a director) signs and issues it.</p>}
      {issuing && <IssueDialog versionId={v.id} number={v.number} onClose={() => setIssuing(false)} onDone={() => { setIssuing(false); onChange(); }} />}
    </Panel>
  );
}

function IssueDialog({ versionId, number, onClose, onDone }: { versionId: number; number: number; onClose: () => void; onDone: () => void }) {
  const [signature, setSignature] = useState<string | null>(null);
  const [role, setRole] = useState("Director");
  const [review, setReview] = useState(() => reviewDate(new Date()).toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  async function issue() {
    setBusy(true);
    const ok = await send(`/api/hs/policy/versions/${versionId}/issue`, "POST", { signature, signedRole: role, reviewDue: review });
    setBusy(false);
    if (ok) onDone();
  }
  return (
    <Modal title={`Sign and issue version ${number}`} onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm m-0" style={muted}>Issuing puts this version in force, replaces the one before, and asks every member of staff to read and sign it. The organisation table and site arrangements are kept with it as they stand now.</p>
        <label className="block text-xs" style={muted}>Your position<input className={`${field} mt-1`} style={fieldStyle} value={role} maxLength={120} onChange={e => setRole(e.target.value)} /></label>
        <label className="block text-xs" style={muted}>Review by<input type="date" className={`${field} mt-1`} style={fieldStyle} value={review} onChange={e => setReview(e.target.value)} /></label>
        <div className="bg-white p-2 rounded"><SignaturePad label="Sign here" onChange={setSignature} mine /></div>
        <SmallButton kind="primary" disabled={!signature || busy} onClick={issue}>{busy ? "Issuing…" : `Issue version ${number}`}</SmallButton>
      </div>
    </Modal>
  );
}

function ReadAndSign({ data: d, groups, onSigned }: { data: PolicyPage; groups: PolicyPage["reads"]["staff"]; onSigned: () => void }) {
  const [tick, setTick] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const cur = d.current;
  async function sign() { if (await send("/api/hs/policy/read", "POST", { versionId: cur!.id, confirm: true })) onSigned(); }
  return (
    <Panel title="Read and signed">
      {cur && (d.me.readAt ? <p className="text-sm m-0 mb-2" style={{ color: "#7FE0A8" }}>You signed version {cur.number} on {day(d.me.readAt)}.</p> : (
        <div className="border p-3 mb-2 space-y-2" style={{ borderColor: "#F2C46B" }}>
          <p className="text-sm m-0 text-white">Please read version {cur.number} and sign to say you have.</p>
          <label className="flex gap-2 items-start text-sm text-white"><input type="checkbox" checked={tick} onChange={e => setTick(e.target.checked)} className="mt-1" />I&apos;ve read the Health and Safety Policy and will follow it.</label>
          <SmallButton kind="primary" disabled={!tick} onClick={sign}>Sign</SmallButton>
        </div>
      ))}
      {!cur && <p className="text-sm m-0 mb-2" style={muted}>Read status shows once a version is issued.</p>}
      <ul className="m-0 p-0 list-none">
        {groups.map(g => (
          <li key={g.label} style={{ borderTop: "1px solid var(--psg-card-border)" }}>
            <div className="flex justify-between gap-3 py-2 text-sm">
              <span style={muted}>{g.label}</span>
              {d.me.editor && g.waiting.length > 0 && cur
                ? <button type="button" onClick={() => setOpen(open === g.label ? null : g.label)} aria-expanded={open === g.label} className="font-bold text-white hover:underline">{g.signed} of {g.total}</button>
                : <strong className="text-white">{cur ? `${g.signed} of ${g.total}` : g.total}</strong>}
            </div>
            {open === g.label && <p className="text-xs m-0 pb-2" style={muted}>Still to sign: {g.waiting.join(", ")}</p>}
          </li>
        ))}
        <li className="flex justify-between gap-3 py-2 text-sm" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
          <span style={muted}>Freelancers and crew</span>
          <strong className="text-right text-white">{cur ? `${d.reads.crew.signed} of ${d.reads.crew.total}` : d.reads.crew.total}</strong>
        </li>
      </ul>
      <p className="text-xs m-0 mt-1" style={muted}>Freelancers and crew read it on the sign-up form and on each booking link (<a href="/hs-policy" target="_blank" rel="noopener noreferrer" className="text-blue-300 hover:underline">their page</a>).</p>
    </Panel>
  );
}

function EarlierVersion({ next, onClose, onSaved }: { next: number; onClose: () => void; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const r = await fetch("/api/hs/policy/versions", { method: "POST", body: new FormData(e.currentTarget) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return alertDialog((await r?.json().catch(() => null))?.error ?? "That didn't save");
    onSaved();
  }
  return (
    <Modal title="Add an earlier version" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm m-0" style={muted}>For a version written outside the Hub (version 1 was a Word document). If it&apos;s the newest, it goes in force and everyone is asked to sign it.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs" style={muted}>Version number<input name="number" type="number" min={1} max={99} defaultValue={Math.max(1, next)} required className={`${field} mt-1`} style={fieldStyle} /></label>
          <label className="block text-xs" style={muted}>Issued on<input name="issuedAt" type="date" required className={`${field} mt-1`} style={fieldStyle} /></label>
          <label className="block text-xs" style={muted}>Signed by<input name="signedName" maxLength={120} className={`${field} mt-1`} style={fieldStyle} /></label>
          <label className="block text-xs" style={muted}>Their position<input name="signedRole" maxLength={120} defaultValue="Director" className={`${field} mt-1`} style={fieldStyle} /></label>
          <label className="block text-xs" style={muted}>Review by (blank = a year after issue)<input name="reviewDue" type="date" className={`${field} mt-1`} style={fieldStyle} /></label>
          <label className="block text-xs" style={muted}>The document (PDF or Word)<input name="file" type="file" required accept=".pdf,.doc,.docx" className="mt-1 text-sm text-white" /></label>
        </div>
        <button type="submit" disabled={busy} className="text-sm font-bold px-3 py-1.5 disabled:opacity-50" style={primary}>{busy ? "Saving…" : "Add it"}</button>
      </form>
    </Modal>
  );
}

function useSaver(onSaved: (d: PolicyPage) => void) {
  const [busy, setBusy] = useState(false);
  return { busy, save: async (body: unknown) => { setBusy(true); const r = await send("/api/hs/policy", "PUT", body); setBusy(false); if (r) onSaved(r); } };
}

function RolesEditor({ data: d, onClose, onSaved }: { data: PolicyPage; onClose: () => void; onSaved: (d: PolicyPage) => void }) {
  const [rows, setRows] = useState(d.roles.map(r => ({ title: r.title, userId: r.userId == null ? "" : String(r.userId), name: r.name ?? "", position: r.position ?? "", covers: r.covers ?? "", companyId: r.companyId == null ? "" : String(r.companyId) })));
  const { busy, save } = useSaver(onSaved);
  const set = (i: number, k: keyof (typeof rows)[number], v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <Modal title="Organisation: who is responsible" onClose={onClose}>
      <p className="text-xs mt-0" style={muted}>Pick someone with a Hub login, or type a name for someone outside (an H&amp;S adviser). A row tied to a company makes that person the company&apos;s H&amp;S lead.</p>
      <div className="space-y-3">
        {rows.map((r, i) => (
          <fieldset key={i} className="border p-2 grid gap-2 sm:grid-cols-2" style={{ borderColor: "var(--psg-card-border)" }}>
            <legend className="sr-only">Role {i + 1}</legend>
            <label className="text-xs" style={muted}>Role<input className={field} style={fieldStyle} value={r.title} maxLength={120} onChange={e => set(i, "title", e.target.value)} /></label>
            <label className="text-xs" style={muted}>Who (Hub login)
              <select className={field} style={fieldStyle} value={r.userId} onChange={e => set(i, "userId", e.target.value)}><option value="">Someone outside the Hub, or nobody yet</option>{d.staff!.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
            </label>
            {!r.userId && <label className="text-xs" style={muted}>Or their name<input className={field} style={fieldStyle} value={r.name} maxLength={120} onChange={e => set(i, "name", e.target.value)} /></label>}
            <label className="text-xs" style={muted}>Position<input className={field} style={fieldStyle} value={r.position} maxLength={120} onChange={e => set(i, "position", e.target.value)} /></label>
            <label className="text-xs" style={muted}>Covers<input className={field} style={fieldStyle} value={r.covers} maxLength={160} onChange={e => set(i, "covers", e.target.value)} /></label>
            <label className="text-xs" style={muted}>Lead for company
              <select className={field} style={fieldStyle} value={r.companyId} onChange={e => set(i, "companyId", e.target.value)}><option value="">No (group role)</option>{d.companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            </label>
            <div className="sm:col-span-2"><button type="button" className="text-xs text-red-300 hover:underline" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove this role</button></div>
          </fieldset>
        ))}
      </div>
      <div className="flex gap-2 mt-3">
        <SmallButton onClick={() => setRows([...rows, { title: "", userId: "", name: "", position: "", covers: "", companyId: "" }])}>Add a role</SmallButton>
        <SmallButton kind="primary" disabled={busy} onClick={() => save({ roles: rows })}>Save</SmallButton>
      </div>
    </Modal>
  );
}

function ArrangementsEditor({ data: d, onClose, onSaved }: { data: PolicyPage; onClose: () => void; onSaved: (d: PolicyPage) => void }) {
  const [sites, setSites] = useState(d.sites.map(s => ({ id: String(s.id), name: s.name })));
  const [rows, setRows] = useState(d.arrangements.map(a => ({ label: a.label, values: { ...a.values } })));
  const [n, setN] = useState(1);
  const { busy, save } = useSaver(onSaved);
  return (
    <Modal title="Arrangements by site" onClose={onClose}>
      <p className="text-xs mt-0" style={muted}>Sites are the columns (taking one off keeps its history). Each line is an arrangement: first aiders, fire marshals, assembly point…</p>
      <div className="flex flex-wrap gap-2 items-end mb-3">
        {sites.map((s, i) => (
          <label key={s.id} className="text-xs" style={muted}>Site {i + 1}
            <span className="flex gap-1"><input className={field} style={{ ...fieldStyle, width: 170 }} value={s.name} maxLength={80} onChange={e => setSites(sites.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <button type="button" aria-label={`Take off ${s.name}`} className="text-red-300 px-1" onClick={() => setSites(sites.filter((_, j) => j !== i))}>×</button></span>
          </label>
        ))}
        <SmallButton onClick={() => { setSites([...sites, { id: `new-${n}`, name: "" }]); setN(n + 1); }}>Add a site</SmallButton>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead><tr className="text-left text-[11px]" style={muted}><th className="py-1 pr-2">Arrangement</th>{sites.map(s => <th key={s.id} className="py-1 pr-2">{s.name || "New site"}</th>)}<th /></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="py-1 pr-2"><input aria-label="Arrangement" className={field} style={fieldStyle} value={r.label} maxLength={80} onChange={e => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /></td>
                {sites.map(s => <td key={s.id} className="py-1 pr-2"><input aria-label={`${r.label} at ${s.name}`} className={field} style={fieldStyle} value={r.values[s.id] ?? ""} maxLength={300} onChange={e => setRows(rows.map((x, j) => (j === i ? { ...x, values: { ...x.values, [s.id]: e.target.value } } : x)))} /></td>)}
                <td><button type="button" aria-label={`Remove ${r.label}`} className="text-red-300 px-1" onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-2 mt-3">
        <SmallButton onClick={() => setRows([...rows, { label: "", values: {} }])}>Add a line</SmallButton>
        <SmallButton kind="primary" disabled={busy} onClick={() => save({ sites: sites.map(s => ({ id: s.id, key: s.id, name: s.name })), arrangements: rows })}>Save</SmallButton>
      </div>
    </Modal>
  );
}

function SubPoliciesEditor({ data: d, onClose, onSaved }: { data: PolicyPage; onClose: () => void; onSaved: (d: PolicyPage) => void }) {
  const [rows, setRows] = useState(d.subPolicies.map(s => ({ id: s.id as number | null, name: s.name, complianceItemId: s.complianceItemId == null ? "" : String(s.complianceItemId) })));
  const { busy, save } = useSaver(onSaved);
  return (
    <Modal title="Policies under it" onClose={onClose}>
      <p className="text-xs mt-0" style={muted}>Link each one to its entry in the compliance register once it&apos;s written; until then it shows as To write.</p>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] items-end">
            <label className="text-xs" style={muted}>Policy<input className={field} style={fieldStyle} value={r.name} maxLength={80} onChange={e => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></label>
            <label className="text-xs" style={muted}>In the compliance register
              <select className={field} style={fieldStyle} value={r.complianceItemId} onChange={e => setRows(rows.map((x, j) => (j === i ? { ...x, complianceItemId: e.target.value } : x)))}><option value="">Not written yet</option>{d.registerPolicies!.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </label>
            <button type="button" aria-label={`Remove ${r.name}`} className="text-red-300 px-2 py-1.5" onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
      </div>
      <div className="flex gap-2 mt-3">
        <SmallButton onClick={() => setRows([...rows, { id: null, name: "", complianceItemId: "" }])}>Add a policy</SmallButton>
        <SmallButton kind="primary" disabled={busy} onClick={() => save({ subPolicies: rows })}>Save</SmallButton>
      </div>
    </Modal>
  );
}
