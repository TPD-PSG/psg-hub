"use client";

// Admin › What's new (Dec 2026): every release note by week. Edit, hide, add by hand, add a
// screenshot, and pick the week's highlight (if none is picked, the email uses the note that
// reaches the most people). Preview a week's email as anyone, or email it to yourself.
import { useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { ACCESS_CHOICES, AREAS, SUMMARY_MAX, weekLabel } from "@/lib/whatsNewCore";
import { londonToday } from "@/lib/today";

type Note = { id: number; key: string | null; title: string; summary: string; area: string; link: string | null; access: string; screenshotUrl: string | null; highlight: boolean; published: boolean; shippedAt: string; week: string };
export type AdminData = { notes: Note[]; nextWeek: string };
type Person = { id: number; name: string; version: "psg" | "tws"; notes: number };
type Draft = { title: string; summary: string; area: string; access: string; link: string; shippedAt: string };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const line = { border: "1px solid var(--psg-card-border)" };
const field = "w-full rounded px-3 py-2 text-sm text-white border";
const fieldStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const btn = "text-xs px-2.5 py-1.5 rounded text-white";
const today = () => londonToday();
const blank = (): Draft => ({ title: "", summary: "", area: "productions", access: "module:productions", link: "", shippedAt: today() });

export default function WhatsNewAdmin({ initial }: { initial: AdminData }) {
  const [notes, setNotes] = useState(initial.notes);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(blank);
  const [busy, setBusy] = useState(false);
  const weeks = [...new Set([initial.nextWeek, ...notes.map(n => n.week)])].sort().reverse();
  const [week, setWeek] = useState(initial.nextWeek);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [as, setAs] = useState<string>("");

  useEffect(() => {
    let live = true;
    fetch(`/api/admin/whats-new/preview?format=people&week=${week}`).then(r => (r.ok ? r.json() : null)).then(d => { if (live) setPeople(d?.people ?? []); }).catch(() => {});
    return () => { live = false; };
  }, [week, notes]);

  async function call(url: string, method: string, body?: unknown) {
    setBusy(true);
    try {
      const r = await fetch(url, { method, ...(body instanceof FormData ? { body } : body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { await alertDialog(j.error ?? "That didn't work."); return null; }
      return j;
    } finally { setBusy(false); }
  }
  const put = (n: Note) => setNotes(list => [n, ...list.filter(x => x.id !== n.id)].sort((a, b) => b.shippedAt.localeCompare(a.shippedAt)));
  const reload = async () => { const j = await call("/api/admin/whats-new", "GET"); if (j) setNotes(j.notes); };

  function edit(n: Note | null) {
    setEditing(n ? n.id : "new");
    setDraft(n ? { title: n.title, summary: n.summary, area: n.area, access: n.access, link: n.link ?? "", shippedAt: n.shippedAt.slice(0, 10) } : blank());
  }
  async function save() {
    const body = { ...draft, shippedAt: `${draft.shippedAt}T12:00:00Z` };
    const j = editing === "new" ? await call("/api/admin/whats-new", "POST", body) : await call(`/api/admin/whats-new/${editing}`, "PATCH", body);
    if (j) { put(j.note); setEditing(null); }
  }
  async function patch(n: Note, body: Record<string, unknown>) {
    const j = await call(`/api/admin/whats-new/${n.id}`, "PATCH", body);
    if (j) { if ("highlight" in body) await reload(); else put(j.note); }
  }
  async function remove(n: Note) {
    if (!(await confirmDialog(`Delete “${n.title}”? This can't be undone.`, { confirmLabel: "Delete", danger: true }))) return;
    if (await call(`/api/admin/whats-new/${n.id}`, "DELETE")) setNotes(list => list.filter(x => x.id !== n.id));
  }
  async function shot(n: Note, file: File | null) {
    if (!file) return;
    const fd = new FormData(); fd.append("shot", file);
    const j = await call(`/api/admin/whats-new/${n.id}/shot`, "POST", fd);
    if (j) put(j.note);
  }
  async function noShot(n: Note) { const j = await call(`/api/admin/whats-new/${n.id}/shot`, "DELETE"); if (j) put(j.note); }
  async function test() { if (await call("/api/admin/whats-new/test", "POST", { week })) await alertDialog("Sent to your email, marked [Test]."); }

  const form = (
    <div className="rounded-xl border p-4 space-y-3" style={card}>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block text-xs space-y-1 md:col-span-2"><span style={muted}>TITLE</span>
          <input className={field} style={fieldStyle} maxLength={120} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. Pick the production manager from a list" /></label>
        <label className="block text-xs space-y-1 md:col-span-2"><span style={muted}>SUMMARY (PLAIN ENGLISH, FOR STAFF)</span>
          <textarea className={field} style={fieldStyle} rows={3} maxLength={SUMMARY_MAX} value={draft.summary} onChange={e => setDraft({ ...draft, summary: e.target.value })} /></label>
        <label className="block text-xs space-y-1"><span style={muted}>AREA</span>
          <select className={field} style={fieldStyle} value={draft.area} onChange={e => setDraft({ ...draft, area: e.target.value, access: AREAS.find(a => a.key === e.target.value)?.access ?? draft.access })}>
            {AREAS.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}</select></label>
        <label className="block text-xs space-y-1"><span style={muted}>WHO SEES IT</span>
          <select className={field} style={fieldStyle} value={draft.access} onChange={e => setDraft({ ...draft, access: e.target.value })}>
            {ACCESS_CHOICES.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}</select></label>
        <label className="block text-xs space-y-1"><span style={muted}>LINK TO THE PAGE</span>
          <input className={field} style={fieldStyle} value={draft.link} onChange={e => setDraft({ ...draft, link: e.target.value })} placeholder="/productions, or @workshop/jobs for the TWS space" /></label>
        <label className="block text-xs space-y-1"><span style={muted}>ADDED ON</span>
          <input type="date" className={field} style={fieldStyle} value={draft.shippedAt} onChange={e => setDraft({ ...draft, shippedAt: e.target.value })} /></label>
      </div>
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={save} className="text-sm font-semibold px-3 py-2 rounded-lg text-white" style={{ backgroundColor: "var(--psg-blue)" }}>{editing === "new" ? "Add note" : "Save"}</button>
        <button type="button" onClick={() => setEditing(null)} className="text-sm px-3 py-2 rounded-lg" style={{ ...line, ...muted }}>Cancel</button>
      </div>
    </div>
  );

  const byWeek = new Map<string, Note[]>();
  for (const n of notes) byWeek.set(n.week, [...(byWeek.get(n.week) ?? []), n]);
  const asPerson = people?.find(p => String(p.id) === as);

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">What&apos;s new</h1>
          <p className="text-sm mt-1" style={muted}>The notes behind the What&apos;s new page and the Monday email. Notes marked “Hub update” arrive with each change to the Hub.</p>
        </div>
        <button type="button" onClick={() => edit(null)} className="text-sm font-semibold px-3 py-2 rounded-lg text-white" style={{ backgroundColor: "var(--psg-blue)" }}>+ Add a note</button>
      </div>
      {editing === "new" && form}

      <section className="rounded-xl border p-4 space-y-3" style={card} aria-label="The email">
        <h2 className="font-semibold text-white">The Monday email</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs space-y-1"><span className="block" style={muted}>WEEK</span>
            <select className={field} style={fieldStyle} value={week} onChange={e => setWeek(e.target.value)}>
              {weeks.map(w => <option key={w} value={w}>{weekLabel(w)}{w === initial.nextWeek ? " (in the next Monday email)" : ""}</option>)}</select></label>
          <label className="text-xs space-y-1"><span className="block" style={muted}>AS</span>
            <select className={field} style={fieldStyle} value={as} onChange={e => setAs(e.target.value)}>
              <option value="">Me</option>{people?.map(p => <option key={p.id} value={p.id}>{p.name} ({p.version === "tws" ? "TWS version" : "PSG version"}, {p.notes} note{p.notes === 1 ? "" : "s"})</option>)}</select></label>
          <a href={`/api/admin/whats-new/preview?week=${week}${as ? `&user=${as}` : ""}`} target="_blank" rel="noopener" className="text-sm px-3 py-2 rounded-lg text-white" style={line}>Preview the email ↗</a>
          <button type="button" disabled={busy} onClick={test} className="text-sm px-3 py-2 rounded-lg text-white" style={line}>Email it to me</button>
        </div>
        <p className="text-xs" style={muted}>
          {people ? `${people.filter(p => p.notes > 0).length} of ${people.length} people have something new that week${asPerson && asPerson.notes === 0 ? `; ${asPerson.name} would get no email` : ""}. ` : ""}
          Anyone who has turned it off in My notifications doesn&apos;t get it. Pick a highlight with ☆; if you don&apos;t, the email uses the note that reaches the most people.
        </p>
      </section>

      {[...byWeek].map(([w, list]) => (
        <section key={w} className="space-y-2" aria-label={`Week of ${weekLabel(w)}`}>
          <h2 className="text-[11px] uppercase tracking-wider font-semibold" style={muted}>Week of {weekLabel(w)}</h2>
          <ul className="rounded-xl border divide-y" style={card}>
            {list.map(n => editing === n.id ? <li key={n.id} className="p-2">{form}</li> : (
              <li key={n.id} className="px-4 py-3 flex flex-wrap gap-3 items-start" style={{ borderColor: "var(--psg-card-border)", opacity: n.published ? 1 : 0.55 }}>
                <span aria-hidden="true" className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: AREAS.find(a => a.key === n.area)?.dot }} />
                <div className="flex-1 min-w-[240px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-white">{n.title}</span>
                    {n.highlight && <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded" style={{ backgroundColor: "#F2C46B", color: "#000C3B" }}>Highlight</span>}
                    {!n.published && <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded" style={line}>Hidden</span>}
                    {n.key && <span className="text-[10px] uppercase px-1.5 py-0.5 rounded" style={{ ...line, ...muted }}>Hub update</span>}
                  </div>
                  <p className="text-sm" style={{ color: "var(--psg-text)" }}>{n.summary}</p>
                  <p className="text-xs mt-0.5" style={muted}>{AREAS.find(a => a.key === n.area)?.label} · {ACCESS_CHOICES.find(a => a.value === n.access)?.label ?? n.access} · {new Date(n.shippedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}{n.link ? ` · ${n.link}` : ""}</p>
                  {n.screenshotUrl && (
                    // eslint-disable-next-line @next/next/no-img-element -- our own screenshot
                    <img src={n.screenshotUrl} alt="" className="mt-2 h-20 w-auto rounded border" style={{ borderColor: "var(--psg-card-border)" }} />
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" disabled={busy} onClick={() => patch(n, { highlight: !n.highlight })} className={btn} style={line} aria-label={n.highlight ? "Take off the highlight" : "Make this the week's highlight"} title={n.highlight ? "Take off the highlight" : "Make this the week's highlight"}>{n.highlight ? "★" : "☆"}</button>
                  <button type="button" onClick={() => edit(n)} className={btn} style={line}>Edit</button>
                  <label className={`${btn} cursor-pointer`} style={line}>{n.screenshotUrl ? "New screenshot" : "Screenshot"}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={e => { shot(n, e.target.files?.[0] ?? null); e.target.value = ""; }} /></label>
                  {n.screenshotUrl && <button type="button" disabled={busy} onClick={() => noShot(n)} className={btn} style={line}>Remove screenshot</button>}
                  <button type="button" disabled={busy} onClick={() => patch(n, { published: !n.published })} className={btn} style={line}>{n.published ? "Hide" : "Show"}</button>
                  {!n.key && <button type="button" disabled={busy} onClick={() => remove(n)} className="text-xs px-2.5 py-1.5 rounded" style={{ border: "1px solid rgba(248,113,113,0.5)", color: "#fca5a5" }}>Delete</button>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
