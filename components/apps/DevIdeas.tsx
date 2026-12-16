"use client";

// Apps development stage 10 (16 Dec 2026): the ideas inbox (score on fit, effort and revenue; go, park or not
// pursuing), the staff "Suggest an app idea" form, and the editable links between apps on each app's Overview.
import { useState } from "react";
import Link from "next/link";
import { Lightbulb, Plus, Trash2 } from "lucide-react";
import { DEV_GROUPS, type DevAppView, type DevGroup } from "@/lib/devAppsCore";
import { IDEA_DECISIONS, SCORE_WORDS, decisionLabel, ideaScore, sidesFor, type AppLinkView, type IdeaDecision, type IdeaView } from "@/lib/devIdeasCore";
import { AskClaude } from "@/components/apps/DevClaude";
import { Panel, SidePanel, bad, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, card, good, inputCls, inputStyle, muted } from "@/components/apps/AppsUi";

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: body === undefined ? undefined : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : "Couldn't save");
  return json;
}
const Field = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
  <label className="block text-sm"><span className="text-white font-semibold">{label}</span>{hint && <span className="text-xs ml-2" style={muted}>{hint}</span>}<div className="mt-1">{children}</div></label>
);
const linkStyle = { color: "#C9D2F0" };
const decisionStyle: Record<IdeaDecision, React.CSSProperties> = {
  new: { background: "#1A2466", color: "#C9D2F0" }, go: { background: "#123D2A", color: "#7FD1A3" },
  parked: { background: "#3A2A0E", color: "#F5C97A" }, no: { background: "#3A1512", color: "#FFB4A8" },
};
const dayText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });

// ── Links between apps (app Overview) ───────────────────────────────────────────────────────────────────
export function LinksPanel({ app, apps, initial, canManage, base }: { app: DevAppView; apps: DevAppView[]; initial: AppLinkView[]; canManage: boolean; base: string }) {
  const [links, setLinks] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ other: "", dir: "out", note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const names = new Map(apps.map(a => [a.key, a.name]));
  const mine = sidesFor(app.key, links);
  async function run(url: string, method: string, body?: unknown) {
    setBusy(true); setError(null);
    try { const j = await call(url, method, body); setLinks(j.links); setAdding(false); setF({ other: "", dir: "out", note: "" }); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't save"); }
    finally { setBusy(false); }
  }
  return (
    <Panel title="Links" note={mine.length ? "Shown when planning work, so you can see which apps it affects." : "No links to other apps yet."}
      right={canManage && !adding ? <button type="button" onClick={() => setAdding(true)} className="text-sm font-bold bg-transparent border-0 cursor-pointer" style={linkStyle}><Plus size={13} className="inline" aria-hidden /> Add</button> : undefined}>
      <ul className="m-0 p-0 list-none">
        {mine.map(l => (
          <li key={l.id} className="py-2 text-sm border-t flex items-start gap-2" style={{ borderColor: "var(--psg-card-border)" }}>
            <span className="flex-1 min-w-0">
              <Link href={`${base}/apps/app/${l.other}`} className="font-bold text-white no-underline hover:underline">{names.get(l.other) ?? l.other}</Link>{" "}
              <span style={muted}>{l.dir === "out" ? "→ fed by this app" : "← feeds this app"}{l.note ? `: ${l.note}` : ""}</span>
            </span>
            {canManage && <button type="button" disabled={busy} aria-label={`Remove the link with ${names.get(l.other) ?? l.other}`} onClick={() => { if (confirm("Remove this link?")) void run(`/api/apps/dev/${app.key}/links/${l.id}`, "DELETE"); }} className="bg-transparent border-0 cursor-pointer" style={muted}><Trash2 size={13} aria-hidden /></button>}
          </li>
        ))}
      </ul>
      {adding && (
        <form className="space-y-2 mt-2" onSubmit={e => { e.preventDefault(); void run(`/api/apps/dev/${app.key}/links`, "POST", f); }}>
          <div className="grid grid-cols-2 gap-2">
            <select required value={f.dir} onChange={e => setF(x => ({ ...x, dir: e.target.value }))} className={inputCls} style={inputStyle} aria-label="Which way">
              <option value="out">{app.name} feeds…</option><option value="in">…feeds {app.name}</option>
            </select>
            <select required value={f.other} onChange={e => setF(x => ({ ...x, other: e.target.value }))} className={inputCls} style={inputStyle} aria-label="The other app">
              <option value="">Pick an app</option>
              {apps.filter(a => a.key !== app.key).map(a => <option key={a.key} value={a.key}>{a.name}</option>)}
            </select>
          </div>
          <input value={f.note} maxLength={200} onChange={e => setF(x => ({ ...x, note: e.target.value }))} placeholder="How, e.g. passes for guest lists" className={inputCls} style={inputStyle} aria-label="How they connect" />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>Add link</button>
            <button type="button" onClick={() => { setAdding(false); setError(null); }} className={btnGhost} style={btnGhostStyle}>Cancel</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="text-sm m-0 mt-2" style={bad}>{error}</p>}
    </Panel>
  );
}

// ── The ideas inbox ─────────────────────────────────────────────────────────────────────────────────────
function ScoreRow({ label, k, value, disabled, onPick }: { label: string; k: keyof typeof SCORE_WORDS; value: number | null; disabled: boolean; onPick: (n: number) => void }) {
  return (
    <div className="text-sm">
      <div className="flex justify-between"><span className="text-white font-semibold">{label}</span><span className="text-xs" style={muted}>{value ? SCORE_WORDS[k][value] : "not scored"}</span></div>
      <div className="flex gap-1 mt-1" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" role="radio" aria-checked={value === n} disabled={disabled} title={SCORE_WORDS[k][n]} onClick={() => onPick(n)}
            className="flex-1 rounded py-1.5 text-sm font-bold border" style={value === n ? { background: "#C9D2F0", color: "#000C3B", borderColor: "#C9D2F0" } : { background: "transparent", color: "#C9D2F0", borderColor: "var(--psg-card-border)" }}>{n}</button>
        ))}
      </div>
    </div>
  );
}

export function IdeasPage({ initial, apps, canManage, base, openId }: { initial: IdeaView[]; apps: { key: string; name: string }[]; canManage: boolean; base: string; openId?: number | null }) {
  const [ideas, setIdeas] = useState(initial);
  const [show, setShow] = useState<IdeaDecision | "all">("new");
  const [open, setOpen] = useState<number | "new" | null>(openId && initial.some(i => i.id === openId) ? openId : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = typeof open === "number" ? ideas.find(i => i.id === open) ?? null : null;
  const counts = Object.fromEntries(IDEA_DECISIONS.map(d => [d.key, ideas.filter(i => i.decision === d.key).length])) as Record<IdeaDecision, number>;
  const list = show === "all" ? ideas : ideas.filter(i => i.decision === show);

  async function run(url: string, method: string, body?: unknown, close = false) {
    setBusy(true); setError(null);
    try { const j = await call(url, method, body); setIdeas(j.ideas); if (close) setOpen(null); else if (j.idea) setOpen(j.idea.id); return true; }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't save"); return false; }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">Ideas</h1>
          <p className="text-sm m-0 mt-1" style={muted}>New apps and app features, from anyone at PSG. Score each on fit, effort and revenue, then go, park or not pursuing. Staff send theirs from <Link href="/app-ideas" className="no-underline font-semibold" style={linkStyle}>Suggest an app idea</Link>.</p>
        </div>
        {canManage && <button type="button" onClick={() => { setOpen("new"); setError(null); }} className={btnSolid} style={btnSolidStyle}><Plus size={14} aria-hidden /> Add an idea</button>}
      </div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Show">
        {[...IDEA_DECISIONS.map(d => ({ key: d.key as IdeaDecision | "all", label: `${d.label} (${counts[d.key]})` })), { key: "all" as const, label: `All (${ideas.length})` }].map(t => (
          <button key={t.key} type="button" role="tab" aria-selected={show === t.key} onClick={() => setShow(t.key)} className="px-3 py-1.5 rounded-lg text-sm font-semibold border"
            style={show === t.key ? { background: "#C9D2F0", color: "#000C3B", borderColor: "#C9D2F0" } : { background: "transparent", color: "#C9D2F0", borderColor: "var(--psg-card-border)" }}>{t.label}</button>
        ))}
      </div>
      {error && !open && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      <section className="rounded-xl border" style={card} aria-label="Ideas">
        {list.length === 0 ? <p className="text-sm m-0 p-4" style={muted}>{show === "new" ? "Nothing waiting to be scored." : "No ideas here."}</p> : (
          <ul className="m-0 p-0 list-none">
            {list.map((i, n) => (
              <li key={i.id} className={n ? "border-t" : ""} style={{ borderColor: "var(--psg-card-border)" }}>
                <button type="button" onClick={() => { setOpen(i.id); setError(null); }} className="w-full text-left px-4 py-3 flex items-start gap-3 bg-transparent border-0 cursor-pointer">
                  <span className="w-12 shrink-0 text-center rounded-lg py-1.5" style={{ background: "#13205E" }} aria-label={i.score === null ? "Not scored" : `Score ${i.score} out of 15`}>
                    <span className="block text-lg font-extrabold text-white leading-none">{i.score ?? "–"}</span><span className="block text-[10px]" style={muted}>/15</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-white font-semibold">{i.title}</span>
                    <span className="block text-xs mt-0.5" style={muted}>{i.appName ? `Feature for ${i.appName}` : "New app"} · {i.fromName ?? "someone"} · {dayText(i.createdAt)}</span>
                    {i.detail && <span className="block text-xs mt-1 line-clamp-2" style={{ color: "#DCE2F5" }}>{i.detail}</span>}
                  </span>
                  <span className="text-xs font-bold px-2 py-0.5 rounded shrink-0" style={decisionStyle[i.decision]}>{decisionLabel(i.decision)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {open === "new" && <NewIdea apps={apps} busy={busy} error={error} onClose={() => setOpen(null)} onSave={b => void run("/api/apps/dev/ideas", "POST", b)} />}
      {current && <IdeaPanel key={current.id} idea={current} apps={apps} base={base} canManage={canManage} busy={busy} error={error} onClose={() => { setOpen(null); setError(null); }}
        onScore={b => void run(`/api/apps/dev/ideas/${current.id}`, "PATCH", b)}
        onDecide={b => void run(`/api/apps/dev/ideas/${current.id}`, "PATCH", b)}
        onDelete={() => void run(`/api/apps/dev/ideas/${current.id}`, "DELETE", undefined, true)}
        onRefresh={() => void fetch("/api/apps/dev/ideas").then(r => r.json()).then(j => { if (Array.isArray(j.ideas)) setIdeas(j.ideas); }).catch(() => {})} />}
    </div>
  );
}

function NewIdea({ apps, busy, error, onClose, onSave }: { apps: { key: string; name: string }[]; busy: boolean; error: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void }) {
  const [f, setF] = useState({ title: "", detail: "", appKey: "" });
  return (
    <SidePanel title="Add an idea" onClose={onClose}>
      <form className="space-y-3" onSubmit={e => { e.preventDefault(); onSave({ ...f, appKey: f.appKey || null }); }}>
        <IdeaFields f={f} setF={setF} apps={apps} />
        {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : "Add"}</button>
      </form>
    </SidePanel>
  );
}

function IdeaFields({ f, setF, apps }: { f: { title: string; detail: string; appKey: string }; setF: React.Dispatch<React.SetStateAction<{ title: string; detail: string; appKey: string }>>; apps: { key: string; name: string }[] }) {
  return <>
    <Field label="Is it for"><select value={f.appKey} onChange={e => setF(x => ({ ...x, appKey: e.target.value }))} className={inputCls} style={inputStyle}>
      <option value="">A new app</option>
      {apps.map(a => <option key={a.key} value={a.key}>A feature for {a.name}</option>)}
    </select></Field>
    <Field label="The idea, in a few words"><input required value={f.title} maxLength={160} onChange={e => setF(x => ({ ...x, title: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
    <Field label="More detail" hint="who it's for, what problem it solves, anyone already doing it"><textarea value={f.detail} maxLength={4000} rows={6} onChange={e => setF(x => ({ ...x, detail: e.target.value }))} className={inputCls} style={inputStyle} /></Field>
  </>;
}

function IdeaPanel({ idea, apps, base, canManage, busy, error, onClose, onScore, onDecide, onDelete, onRefresh }: { idea: IdeaView; apps: { key: string; name: string }[]; base: string; canManage: boolean; busy: boolean; error: string | null; onClose: () => void; onRefresh: () => void; onScore: (b: Record<string, unknown>) => void; onDecide: (b: Record<string, unknown>) => void; onDelete: () => void }) {
  const [note, setNote] = useState(idea.decisionNote ?? "");
  const [group, setGroup] = useState<DevGroup | "">("");
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ title: idea.title, detail: idea.detail ?? "", appKey: idea.appKey ?? "" });
  const score = ideaScore(idea);
  const ro = !canManage || busy;
  return (
    <SidePanel title={idea.title} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs font-bold px-2 py-0.5 rounded" style={decisionStyle[idea.decision]}>{decisionLabel(idea.decision)}</span>
          <span style={muted}>{idea.appName ? `Feature for ${idea.appName}` : "New app"} · from {idea.fromName ?? "someone"} · {dayText(idea.createdAt)}</span>
        </div>
        {edit ? (
          <form className="space-y-3" onSubmit={e => { e.preventDefault(); onScore({ ...f, appKey: f.appKey || null }); setEdit(false); }}>
            <IdeaFields f={f} setF={setF} apps={apps} />
            <div className="flex gap-2"><button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>Save</button><button type="button" onClick={() => setEdit(false)} className={btnGhost} style={btnGhostStyle}>Cancel</button></div>
          </form>
        ) : <>
          {idea.detail ? <p className="text-sm m-0 whitespace-pre-wrap" style={{ color: "#DCE2F5" }}>{idea.detail}</p> : <p className="text-sm m-0" style={muted}>No more detail given.</p>}
          {canManage && <button type="button" onClick={() => setEdit(true)} className="text-sm font-semibold bg-transparent border-0 cursor-pointer p-0" style={linkStyle}>Edit the idea</button>}
        </>}

        <section className="rounded-lg border p-3 space-y-3" style={{ borderColor: "var(--psg-card-border)" }} aria-label="Score">
          <div className="flex justify-between items-baseline"><h3 className="text-sm font-bold text-white m-0">Score</h3><span className="text-white font-extrabold">{score === null ? "Not scored yet" : `${score} / 15`}</span></div>
          <ScoreRow label="Fit with what we do" k="fit" value={idea.fit} disabled={ro} onPick={n => onScore({ fit: n })} />
          <ScoreRow label="Effort to build" k="effort" value={idea.effort} disabled={ro} onPick={n => onScore({ effort: n })} />
          <ScoreRow label="Revenue" k="revenue" value={idea.revenue} disabled={ro} onPick={n => onScore({ revenue: n })} />
          <p className="text-xs m-0" style={muted}>Score = fit + revenue + (6 − effort), so easier ideas score higher.</p>
        </section>

        <section className="space-y-2" aria-label="Decision">
          <h3 className="text-sm font-bold text-white m-0">Decision</h3>
          {idea.decidedBy && idea.decision !== "new" && <p className="text-xs m-0" style={muted}>{decisionLabel(idea.decision)} · {idea.decidedBy}{idea.decidedAt ? `, ${dayText(idea.decidedAt)}` : ""}</p>}
          {idea.roadmapItemId && idea.appKey && <p className="text-sm m-0" style={good}>On <Link href={`${base}/apps/app/${idea.appKey}?tab=roadmap`} className="font-semibold no-underline" style={good}>{idea.appName}&apos;s roadmap</Link> (Later).</p>}
          {idea.newAppKey && <p className="text-sm m-0" style={good}>Added as an app: <Link href={`${base}/apps/app/${idea.newAppKey}`} className="font-semibold no-underline" style={good}>{idea.newAppName}</Link> (Ideas).</p>}
          {canManage && <>
            <Field label="Why" hint="optional; the person who sent it sees this"><textarea value={note} maxLength={1000} rows={2} onChange={e => setNote(e.target.value)} className={inputCls} style={inputStyle} /></Field>
            {!idea.appKey && !idea.newAppKey && (
              <Field label="If it's a go, which group" hint="the new app goes in All apps under Ideas"><select value={group} onChange={e => setGroup(e.target.value as DevGroup | "")} className={inputCls} style={inputStyle}>
                <option value="">Pick a group</option>{DEV_GROUPS.map(g => <option key={g.key} value={g.key}>{g.label}</option>)}
              </select></Field>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy || (!idea.appKey && !idea.newAppKey && !group)} onClick={() => onDecide({ decision: "go", note, group: group || null })} className={btnSolid} style={{ ...btnSolidStyle, background: "#1E8E5A" }}>Go</button>
              <button type="button" disabled={busy} onClick={() => onDecide({ decision: "parked", note })} className={btnGhost} style={btnGhostStyle}>Park</button>
              <button type="button" disabled={busy} onClick={() => onDecide({ decision: "no", note })} className={btnGhost} style={btnGhostStyle}>Not pursuing</button>
              {idea.decision !== "new" && <button type="button" disabled={busy} onClick={() => onDecide({ decision: "new", note })} className={btnGhost} style={btnGhostStyle}>Back to To score</button>}
            </div>
          </>}
          {!canManage && idea.decisionNote && <p className="text-sm m-0" style={{ color: "#DCE2F5" }}>{idea.decisionNote}</p>}
        </section>
        {idea.aiNote && <section aria-label="Claude's first look"><h3 className="text-sm font-bold text-white m-0 mb-1">Claude&apos;s first look</h3><p className="text-xs m-0 whitespace-pre-wrap" style={{ color: "#DCE2F5" }}>{idea.aiNote}</p></section>}
        {canManage && <AskClaude scope="idea" ideaId={idea.id} ghost title={`Ask Claude: ${idea.title}`} buttonLabel="Ask Claude for a first score and competitors" onAdded={onRefresh}
          presets={[{ label: "First score and competitors", question: "Give this idea a first score on fit, effort and revenue, and name the main competitors." }]} />}
        {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        {canManage && <button type="button" disabled={busy} onClick={() => { if (confirm(`Remove "${idea.title}"?`)) onDelete(); }} className={btnGhost} style={{ ...btnGhostStyle, color: "#FFB4A8" }}><Trash2 size={13} aria-hidden /> Remove</button>}
      </div>
    </SidePanel>
  );
}

// ── Suggest an app idea (any PSG staff) ─────────────────────────────────────────────────────────────────
export function SuggestIdea({ apps, initial }: { apps: { key: string; name: string }[]; initial: IdeaView[] }) {
  const [mine, setMine] = useState(initial);
  const [f, setF] = useState({ title: "", detail: "", appKey: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  async function send() {
    setBusy(true); setError(null); setSent(false);
    try { const j = await call("/api/app-ideas", "POST", { ...f, appKey: f.appKey || null }); setMine(j.ideas); setF({ title: "", detail: "", appKey: "" }); setSent(true); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't send it"); }
    finally { setBusy(false); }
  }
  return (
    <div className="max-w-2xl space-y-5">
      <header className="flex items-start gap-3">
        <Lightbulb size={28} aria-hidden style={{ color: "#F5C97A" }} />
        <div>
          <h1 className="text-2xl font-bold text-white m-0">Suggest an app idea</h1>
          <p className="text-sm m-0 mt-1" style={muted}>An idea for a new app, or something one of PSG&apos;s apps should do. The apps team scores every idea and decides whether it goes ahead; you&apos;ll see what happened here.</p>
        </div>
      </header>
      <form className="rounded-xl border p-4 space-y-3" style={card} onSubmit={e => { e.preventDefault(); void send(); }}>
        <IdeaFields f={f} setF={setF} apps={apps} />
        {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
        {sent && <p role="status" className="text-sm m-0" style={good}>Thanks: it&apos;s with the apps team.</p>}
        <button type="submit" disabled={busy || !f.title.trim()} className={btnSolid} style={btnSolidStyle}>{busy ? "Sending…" : "Send the idea"}</button>
      </form>
      <section className="rounded-xl border p-4" style={card} aria-label="Your ideas">
        <h2 className="text-base font-bold text-white m-0 mb-2">Your ideas</h2>
        {mine.length === 0 ? <p className="text-sm m-0" style={muted}>None yet.</p> : (
          <ul className="m-0 p-0 list-none">
            {mine.map(i => (
              <li key={i.id} className="border-t py-2 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
                <div className="flex flex-wrap items-center gap-2"><span className="text-white font-semibold">{i.title}</span><span className="text-xs font-bold px-2 py-0.5 rounded" style={decisionStyle[i.decision]}>{i.decision === "new" ? "With the apps team" : decisionLabel(i.decision)}</span></div>
                <div className="text-xs" style={muted}>{i.appName ? `Feature for ${i.appName}` : "New app"} · sent {dayText(i.createdAt)}</div>
                {i.decisionNote && i.decision !== "new" && <div className="text-xs mt-1" style={{ color: "#DCE2F5" }}>{i.decisionNote}</div>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
