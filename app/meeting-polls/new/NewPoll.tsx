"use client";

// Make a meeting poll (Dec 2026): a name, how long, where, the times to offer (tap cells in a week
// grid, any number of weeks), who's invited (Hub people, or anyone by name and email; each can be
// must-attend), and a few settings. Creating it gives the voting link on the results page.
// Stage 4: cells where Hub invitees (and you) are busy are marked; start from a template (?use=id),
// save the form as a template, or edit one (?template=id, or ?template=new: no times or settings).
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";
import { LENGTHS, MAX_SLOTS, WHERE_LABEL, busyDuring, busyText, lengthText, ukMoment, type BusyItem, type WhereKind } from "@/lib/meetingPollsCore";

// The button always comes back if the Hub can't be reached (round 4 audit)
const OFFLINE = "Couldn't reach the Hub. Check your connection and try again.";

type Template = { id: number; title: string; lengthMins: number; whereKind: WhereKind; whereText: string | null; note: string | null; forProduction: boolean; invitees: Invitee[]; shared: boolean; canEdit: boolean };
export type Setup = { productions: { id: number; name: string }[]; people: { id: number; name: string; role: string }[]; templates: Template[]; me: number; admin?: boolean };
type Invitee = { userId?: number; name: string; email?: string; mustAttend: boolean };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp: React.CSSProperties = { width: "100%", padding: "7px 9px", border: "1px solid var(--psg-card-border)", borderRadius: 6, fontSize: 13, color: "#fff", backgroundColor: "rgba(255,255,255,0.04)", boxSizing: "border-box" };
const lbl = "block text-[11px] font-semibold uppercase tracking-wider mb-1";
// Every half hour from 08:00 to 19:00; other times can be added as rows
const DEFAULT_TIMES = Array.from({ length: 23 }, (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const WHERE_HINT: Record<WhereKind, string> = { teams: "Teams link (or add it later)", zoom: "Zoom link (or add it later)", in_person: "Address or room", phone: "Number to call" };

const pad = (n: number) => String(n).padStart(2, "0");
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function mondayOf(d: Date) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const dayHead = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border p-4 space-y-3" style={card} aria-labelledby={`np-s${n}`}>
      <h2 id={`np-s${n}`} className="text-sm font-bold text-white"><span style={muted}>{n}.</span> {title}</h2>
      {children}
    </section>
  );
}

export default function NewPoll({ setup }: { setup: Setup }) {
  const router = useRouter();
  const search = useSearchParams();
  const forProduction = search.get("for") === "production";
  // From a show's Polls tab: that show is already picked
  const fromShow = search.get("production");
  // Templates: editing one (?template=<id> or new), or starting a poll from one (?use=<id>)
  const tplParam = search.get("template");
  const editing = tplParam != null;
  const startTpl = setup.templates.find(t => String(t.id) === (tplParam ?? search.get("use")));
  // A template's Hub people, as they are now (anyone who's left the Hub is dropped)
  const tplInvitees = (t?: Template): Invitee[] => (t?.invitees ?? []).flatMap(i => {
    if (!i.userId) return [i];
    const u = setup.people.find(p => p.id === i.userId);
    return u ? [{ userId: u.id, name: u.name, mustAttend: i.mustAttend }] : [];
  });
  const [title, setTitle] = useState(startTpl?.title ?? "");
  const [productionId, setProductionId] = useState(() => (fromShow && setup.productions.some(p => String(p.id) === fromShow) ? fromShow : ""));
  const [lengthMins, setLength] = useState(startTpl?.lengthMins ?? 60);
  const [whereKind, setWhere] = useState<WhereKind>(startTpl?.whereKind ?? "teams");
  const [whereText, setWhereText] = useState(startTpl?.whereText ?? "");
  const [note, setNote] = useState(startTpl?.note ?? "");
  const [tplForProduction, setTplForProduction] = useState(startTpl?.forProduction ?? forProduction);
  const [shareTpl, setShareTpl] = useState(false);
  const [week, setWeek] = useState(() => mondayOf(new Date()));
  const [times, setTimes] = useState(DEFAULT_TIMES);
  const [newTime, setNewTime] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set()); // "YYYY-MM-DD|HH:MM" (UK time)
  const [invitees, setInvitees] = useState<Invitee[]>(() => tplInvitees(startTpl));
  const [hubPick, setHubPick] = useState("");
  const [busyNote, setBusyNote] = useState<string | null>(null);
  const [outName, setOutName] = useState("");
  const [outEmail, setOutEmail] = useState("");
  const [closesAt, setClosesAt] = useState("");
  const [ifNeedBe, setIfNeedBe] = useState(true);
  const [showVotes, setShowVotes] = useState(true);
  const [autoRemind, setAutoRemind] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyItems, setBusyItems] = useState<BusyItem[]>([]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);
  const today = isoDay(new Date());
  const thisWeek = mondayOf(new Date()).getTime() === week.getTime();
  const sorted = [...picked].sort();

  // Who's busy this week: you and the Hub people invited (holidays, show bookings, schedules, meetings)
  const hubIds = [setup.me, ...invitees.map(i => i.userId).filter((x): x is number => !!x)].sort((a, b) => a - b).join(",");
  const weekKey = isoDay(week);
  useEffect(() => {
    if (editing) return;
    const from = ukMoment(weekKey, "00:00"), to = ukMoment(isoDay(addDays(new Date(`${weekKey}T12:00:00`), 7)), "00:00");
    if (!from || !to) return;
    let live = true;
    fetch(`/api/meeting-polls/busy?users=${hubIds}&from=${from.toISOString()}&to=${to.toISOString()}`).then(r => r.ok ? r.json() : { busy: [] }).then(j => { if (live) setBusyItems(j.busy ?? []); }).catch(() => {});
    return () => { live = false; };
  }, [hubIds, weekKey, editing]);
  const busyAt = (day: string, t: string) => { const at = ukMoment(day, t); return at ? busyDuring(at, lengthMins, busyItems) : []; };

  function toggle(key: string) {
    const next = new Set(picked);
    if (next.has(key)) next.delete(key);
    else if (next.size >= MAX_SLOTS) { void alertDialog(`Up to ${MAX_SLOTS} times in one poll`); return; }
    else next.add(key);
    setPicked(next);
  }
  function addTime() {
    if (!/^\d{2}:\d{2}$/.test(newTime) || times.includes(newTime)) return;
    setTimes([...times, newTime].sort()); setNewTime("");
  }
  function applyTemplate(t: Template) {
    setTitle(t.title); setLength(t.lengthMins); setWhere(t.whereKind); setWhereText(t.whereText ?? ""); setNote(t.note ?? "");
    // The template's people are added to anyone already on the list
    const add = tplInvitees(t).filter(i => !invitees.some(x => (i.userId ? x.userId === i.userId : !x.userId && x.name.toLowerCase() === i.name.toLowerCase())));
    setInvitees([...invitees, ...add]);
  }
  async function saveTemplate(asNew: boolean) {
    if (!title.trim()) return alertDialog("Give it a name");
    const body = { title, lengthMins, whereKind, whereText, note, invitees, forProduction: editing ? tplForProduction : forProduction, shared: shareTpl };
    const isNew = asNew || !startTpl;
    setBusy(true);
    const r = await fetch(isNew ? "/api/meeting-polls/templates" : `/api/meeting-polls/templates/${startTpl!.id}`, { method: isNew ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (!r) { setBusy(false); return alertDialog(OFFLINE); }
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return alertDialog(j.error ?? "That didn't save. Try again.");
    if (editing) router.push("/meeting-polls/templates");
    else await alertDialog(`Saved as a template: “${title.trim()}”. Find it under Start from, and in Templates.`);
  }
  function addHub() {
    const p = setup.people.find(x => x.id === Number(hubPick));
    if (p && !invitees.some(i => i.userId === p.id)) setInvitees([...invitees, { userId: p.id, name: p.name, mustAttend: false }]);
    setHubPick("");
  }
  function addOutside() {
    const name = outName.trim();
    if (!name) return;
    if (outEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(outEmail.trim())) { void alertDialog("That email doesn't look right"); return; }
    setInvitees([...invitees, { name, email: outEmail.trim() || undefined, mustAttend: false }]);
    setOutName(""); setOutEmail("");
  }

  async function create() {
    if (!title.trim()) return alertDialog("Give the meeting a name");
    if (forProduction && !productionId) return alertDialog("Pick the production");
    if (!picked.size) return alertDialog("Tap at least one time in the grid");
    const slots = sorted.map(k => { const [d, t] = k.split("|"); return ukMoment(d, t)?.toISOString(); }).filter(Boolean);
    setBusy(true);
    const r = await fetch("/api/meeting-polls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
      title, productionId: productionId || null, lengthMins, whereKind, whereText, note, slots, invitees,
      closesAt: closesAt ? new Date(closesAt).toISOString() : null, ifNeedBe, showVotes, autoRemind,
    }) }).catch(() => null);
    if (!r) { setBusy(false); return alertDialog(OFFLINE); }
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return alertDialog(j.error ?? "That didn't work. Try again.");
    router.push(`/meeting-polls/${j.id}?new=1`);
  }

  const templates = setup.templates.filter(t => !forProduction || t.forProduction || !t.shared);
  return (
    <div className="space-y-4 max-w-5xl">
      <div>
        <Link href={fromShow ? `/productions/${fromShow}?section=meetings&view=polls` : "/meeting-polls"} className="text-xs hover:underline" style={muted}>← {fromShow ? "Back to the show" : "Meeting polls"}</Link>
        <h1 className="text-2xl font-bold text-white mt-1">{editing ? (startTpl ? `Edit template: ${startTpl.title}` : "New template") : forProduction ? "New poll for a production" : "New internal meeting poll"}</h1>
        {editing ? <p className="text-sm mt-1" style={muted}>A template keeps the name, length, where, note and people. Times are picked for each poll.</p> : templates.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <span className="text-xs" style={muted}>Start from:</span>
            {templates.map(t => <button key={t.id} type="button" onClick={() => applyTemplate(t)} className="text-xs px-2.5 py-1 rounded-full text-white" style={{ border: "1px solid var(--psg-card-border)" }}>{t.title}{t.shared ? "" : " (yours)"}</button>)}
            <Link href="/meeting-polls/templates" className="text-xs hover:underline" style={muted}>Manage templates</Link>
          </div>
        )}
      </div>

      <Section n={1} title="The meeting">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className={lbl} style={muted} htmlFor="np-title">Name</label>
            <input id="np-title" style={inp} value={title} maxLength={120} onChange={e => setTitle(e.target.value)} placeholder="e.g. Production meeting – week 3" /></div>
          {editing && <label className="flex items-center gap-2 text-sm text-white self-end"><input type="checkbox" checked={tplForProduction} onChange={e => setTplForProduction(e.target.checked)} /> For production meetings</label>}
          {!editing && (forProduction || setup.productions.length > 0) && <div><label className={lbl} style={muted} htmlFor="np-prod">Production{forProduction ? "" : " (optional)"}</label>
            <select id="np-prod" style={inp} value={productionId} onChange={e => setProductionId(e.target.value)}>
              <option value="">{forProduction ? "Pick a production" : "None (internal)"}</option>{setup.productions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
          <div><label className={lbl} style={muted} htmlFor="np-len">How long</label>
            <select id="np-len" style={inp} value={lengthMins} onChange={e => setLength(Number(e.target.value))}>{LENGTHS.map(m => <option key={m} value={m}>{lengthText(m)}</option>)}</select></div>
        </div>
        <div>
          <span className={lbl} style={muted} id="np-where">Where</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="np-where">
            {(Object.keys(WHERE_LABEL) as WhereKind[]).map(k => (
              <button key={k} type="button" role="radio" aria-checked={whereKind === k} onClick={() => setWhere(k)} className="text-sm px-3 py-1.5 rounded-full"
                style={whereKind === k ? { backgroundColor: "var(--psg-blue)", color: "#fff" } : { ...muted, border: "1px solid var(--psg-card-border)" }}>{WHERE_LABEL[k]}</button>
            ))}
          </div>
          <input aria-label={WHERE_HINT[whereKind]} style={{ ...inp, marginTop: 8 }} value={whereText} maxLength={300} onChange={e => setWhereText(e.target.value)} placeholder={WHERE_HINT[whereKind]} />
        </div>
        <div><label className={lbl} style={muted} htmlFor="np-note">Note for voters (optional)</label>
          <textarea id="np-note" style={{ ...inp, minHeight: 60 }} value={note} maxLength={1000} onChange={e => setNote(e.target.value)} /></div>
      </Section>

      {!editing && <Section n={2} title="Times to offer">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs" style={muted}>Tap the times that could work (UK time). Move between weeks to offer times further ahead.
            <span className="ml-1" style={{ color: "#fcd34d" }}>Amber</span> means someone invited (or you) is busy then: the number is how many. Point at it to see who and why. You can still pick it.</p>
          <div className="flex items-center gap-2">
            <button type="button" disabled={thisWeek} onClick={() => setWeek(addDays(week, -7))} className="text-sm px-2.5 py-1 rounded text-white disabled:opacity-40" style={{ border: "1px solid var(--psg-card-border)" }} aria-label="Week before">←</button>
            <span className="text-sm text-white">w/c {week.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
            <button type="button" onClick={() => setWeek(addDays(week, 7))} className="text-sm px-2.5 py-1 rounded text-white" style={{ border: "1px solid var(--psg-card-border)" }} aria-label="Week after">→</button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ minWidth: 560, borderCollapse: "separate", borderSpacing: 3 }}>
            <thead><tr><th className="w-16" />{days.map(d => <th key={d.getTime()} className="text-xs font-semibold text-left px-1" style={{ color: isoDay(d) === today ? "#fff" : "var(--psg-muted)" }}>{dayHead(d)}</th>)}</tr></thead>
            <tbody>
              {times.map(t => (
                <tr key={t}>
                  <th className="text-xs font-semibold text-left" style={muted}>{t}</th>
                  {days.map(d => {
                    const key = `${isoDay(d)}|${t}`, on = picked.has(key), gone = isoDay(d) < today;
                    const b = gone ? [] : busyAt(isoDay(d), t), who = b.length ? busyText(b) : "";
                    return <td key={key}><button type="button" disabled={gone} aria-pressed={on} aria-label={`${dayHead(d)} ${t}${who ? `, busy: ${who}` : ""}`} title={who ? `Busy: ${who}` : undefined}
                      onClick={() => { toggle(key); setBusyNote(who ? `${dayHead(d)} ${t}: busy: ${who}` : null); }} onFocus={() => setBusyNote(who ? `${dayHead(d)} ${t}: busy: ${who}` : null)}
                      className="w-full h-11 sm:h-8 rounded text-xs font-semibold disabled:opacity-30"
                      style={on ? { backgroundColor: "var(--psg-blue)", color: "#fff", ...(b.length ? { boxShadow: "inset 0 0 0 2px #f59e0b" } : {}) } : b.length ? { backgroundColor: "rgba(245,158,11,0.14)", border: "1px solid rgba(245,158,11,0.45)", color: "#fcd34d" } : { border: "1px dashed var(--psg-card-border)", color: "var(--psg-muted)" }}>
                      {on ? "✓" : b.length ? new Set(b.map(x => x.userId)).size : ""}</button></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {/* Who's busy shows on tap and keyboard too, not only on mouse hover (round 4 audit) */}
        <p className="text-xs min-h-[1rem]" style={{ color: "#fcd34d" }} aria-live="polite">{busyNote ?? ""}</p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs" style={muted} htmlFor="np-time">Add a time row</label>
          <input id="np-time" type="time" step={900} style={{ ...inp, width: 120 }} value={newTime} onChange={e => setNewTime(e.target.value)} />
          <button type="button" onClick={addTime} className="text-xs px-2.5 py-1 rounded text-white" style={{ border: "1px solid var(--psg-card-border)" }}>Add</button>
        </div>
        {sorted.length > 0 && (
          <div>
            <div className={lbl} style={muted}>{sorted.length} time{sorted.length === 1 ? "" : "s"} offered</div>
            <div className="flex flex-wrap gap-1.5">
              {sorted.map(k => { const [d, t] = k.split("|"); return (
                <button key={k} type="button" onClick={() => toggle(k)} className="text-xs px-2 py-1 rounded-full text-white" style={{ backgroundColor: "rgba(61,68,212,0.35)" }} aria-label={`Remove ${d} ${t}`}>
                  {new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} {t} ✕</button>); })}
            </div>
          </div>
        )}
      </Section>}

      <Section n={editing ? 2 : 3} title="Who's invited">
        <p className="text-xs" style={muted}>Hub people can vote inside the Hub and are told about it there. Anyone else gets the voting link from you. Mark who must be there: the best time puts them first.</p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex gap-2 items-end">
            <div className="flex-1"><label className={lbl} style={muted} htmlFor="np-hub">Someone in the Hub</label>
              <select id="np-hub" style={inp} value={hubPick} onChange={e => setHubPick(e.target.value)}>
                <option value="">Pick someone</option>{setup.people.filter(p => !invitees.some(i => i.userId === p.id)).map(p => <option key={p.id} value={p.id}>{p.name}{p.id === setup.me ? " (you)" : ""}</option>)}</select></div>
            <button type="button" onClick={addHub} disabled={!hubPick} className="text-sm px-3 py-1.5 rounded text-white disabled:opacity-40" style={{ border: "1px solid var(--psg-card-border)" }}>Add</button>
          </div>
          <div className="flex gap-2 items-end flex-wrap sm:flex-nowrap">
            <div className="flex-1 min-w-0"><label className={lbl} style={muted} htmlFor="np-out">Someone else</label>
              <input id="np-out" style={inp} value={outName} maxLength={80} onChange={e => setOutName(e.target.value)} placeholder="Name" /></div>
            <div className="flex-1 min-w-0"><label className="sr-only" htmlFor="np-out-email">Their email (optional)</label>
              <input id="np-out-email" type="email" style={inp} value={outEmail} maxLength={200} onChange={e => setOutEmail(e.target.value)} placeholder="Email (optional)" /></div>
            <button type="button" onClick={addOutside} disabled={!outName.trim()} className="text-sm px-3 py-1.5 rounded text-white disabled:opacity-40" style={{ border: "1px solid var(--psg-card-border)" }}>Add</button>
          </div>
        </div>
        {invitees.length > 0 && (
          <ul className="divide-y rounded-lg border" style={{ borderColor: "var(--psg-card-border)" }}>
            {invitees.map((i, n) => (
              <li key={n} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
                <span className="text-white font-semibold flex-1 min-w-0">{i.name}<span className="font-normal text-xs" style={muted}> {i.userId ? "· Hub" : i.email ? `· ${i.email}` : "· by link"}</span></span>
                <div className="flex gap-1" role="radiogroup" aria-label={`${i.name}: must attend or optional`}>
                  {([[true, "Must attend"], [false, "Optional"]] as const).map(([v, l]) => (
                    <button key={l} type="button" role="radio" aria-checked={i.mustAttend === v} onClick={() => setInvitees(invitees.map((x, m) => m === n ? { ...x, mustAttend: v } : x))}
                      className="text-xs px-3 py-1.5 min-h-[32px] rounded-full" style={i.mustAttend === v ? { backgroundColor: v ? "rgba(251,191,36,0.2)" : "rgba(148,163,184,0.2)", color: v ? "#fcd34d" : "#cbd5e1" } : { ...muted, border: "1px solid var(--psg-card-border)" }}>{l}</button>
                  ))}
                </div>
                <button type="button" onClick={() => setInvitees(invitees.filter((_, m) => m !== n))} className="text-xs hover:underline" style={muted} aria-label={`Remove ${i.name}`}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {!editing && <Section n={4} title="Settings">
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className={lbl} style={muted} htmlFor="np-close">Voting closes (optional)</label>
            <input id="np-close" type="datetime-local" style={inp} value={closesAt} onChange={e => setClosesAt(e.target.value)} /></div>
          <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={ifNeedBe} onChange={e => setIfNeedBe(e.target.checked)} /> Allow “If need be”</label>
          <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={showVotes} onChange={e => setShowVotes(e.target.checked)} /> Voters see each other’s answers</label>
          {closesAt && <label className="flex items-center gap-2 text-sm text-white sm:col-span-3"><input type="checkbox" checked={autoRemind} onChange={e => setAutoRemind(e.target.checked)} /> Remind people who haven’t voted the day before voting closes</label>}
        </div>
      </Section>}

      <div className="flex flex-wrap items-center gap-2">
        {editing ? (
          <button type="button" onClick={() => saveTemplate(false)} disabled={busy} className="text-sm font-semibold px-4 py-2 rounded disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)", color: "#fff" }}>{busy ? "Saving…" : "Save template"}</button>
        ) : (
          <>
            <button type="button" onClick={create} disabled={busy} className="text-sm font-semibold px-4 py-2 rounded disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)", color: "#fff" }}>{busy ? "Creating…" : "Create poll and get link"}</button>
            <button type="button" onClick={() => saveTemplate(true)} disabled={busy} className="text-sm px-4 py-2 rounded text-white disabled:opacity-50" style={{ border: "1px solid var(--psg-card-border)" }}>Save as a template</button>
          </>
        )}
        {setup.admin && (editing ? !startTpl : true) && <label className="flex items-center gap-2 text-xs" style={muted}><input type="checkbox" checked={shareTpl} onChange={e => setShareTpl(e.target.checked)} /> Template for everyone</label>}
        <Link href={editing ? "/meeting-polls/templates" : "/meeting-polls"} className="text-sm px-4 py-2 rounded text-white" style={{ border: "1px solid var(--psg-card-border)" }}>Cancel</Link>
      </div>
    </div>
  );
}
