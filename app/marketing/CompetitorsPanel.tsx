"use client";
// Marketing › Competitors, PR & bids: competitor watch (stage 3d-1, 6 Dec 2026). The competitors and
// the pages watched for each, this week's summary (Claude, from only what changed and the news), past
// weeks, and each competitor's latest news headlines.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { MAX_PAGES } from "@/lib/marketingCompetitorCore";
import { card, inp, inpStyle, muted } from "./marketingTypes";

type News = { id: number; title: string; link: string; source: string | null; publishedAt: string | null };
type Competitor = { id: number; name: string; website: string | null; pages: string[]; newsTerms: string; notes: string | null; active: boolean; lastCheckedAt: string | null; lastError: string | null; news: News[] };
type Week = { weekStart: string; builtAt: string | null; error: string | null; summary: { overview: string; competitors: { name: string; points: string[] }[] } | null; facts: { name: string; changes: { url: string; lines: string[] }[]; news: { title: string; source: string | null }[] }[] };
type Data = { admin: boolean; aiReady: boolean; competitors: Competitor[]; weeks: Week[] };
type Form = { id?: number; name: string; website: string; pages: string; newsTerms: string; notes: string };

const send = (url: string, method: string, body?: unknown) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const day = (s: string | null) => (s ? new Date(s.length === 10 ? `${s}T12:00:00Z` : s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

export default function CompetitorsPanel() {
  const [d, setD] = useState<Data | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [weekAt, setWeekAt] = useState(0);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/marketing/competitors");
    if (r.ok) setD(await r.json());
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server on open
  useEffect(() => { load(); }, [load]);

  async function call(p: Promise<Response>, fail: string): Promise<Record<string, unknown> | null> {
    setBusy(true);
    const r = await p;
    setBusy(false);
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(x.error ?? fail); return null; }
    await load();
    return x;
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const body = { name: form.name, website: form.website || null, pages: form.pages.split(/\s+/).filter(Boolean), newsTerms: form.newsTerms, notes: form.notes };
    if (await call(send(form.id ? `/api/marketing/competitors/${form.id}` : "/api/marketing/competitors", form.id ? "PUT" : "POST", body), "Couldn't save it")) setForm(null);
  }
  async function remove(c: Competitor) {
    if (!(await confirmDialog(`Take ${c.name} off the list? Their saved pages and news go too.`))) return;
    await call(send(`/api/marketing/competitors/${c.id}`, "DELETE"), "Couldn't remove them");
  }
  async function checkNow() {
    if (!(await confirmDialog("Read every competitor's pages and the news now, and write this week's summary? (A few pence for the summary, if anything is new.)"))) return;
    const x = await call(send("/api/marketing/competitors/run", "POST"), "Couldn't check");
    if (x) { setWeekAt(0); await alertDialog(`Checked ${x.competitors}: ${x.changes} page${x.changes === 1 ? "" : "s"} changed, ${x.news} new headline${x.news === 1 ? "" : "s"}.${(x.failed as string[])?.length ? ` Problems: ${(x.failed as string[]).join("; ")}` : ""}`); }
  }

  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const w = d.weeks[weekAt];
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm(f => (f ? { ...f, [k]: e.target.value } : f));

  return (
    <section className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Competitor watch</h2>
          <p style={muted}>Every Monday the Hub reads each competitor&apos;s watched pages and this week&apos;s Google News, and Claude writes a short summary from only what it found.</p>
        </div>
        <div className="flex gap-3 shrink-0">
          {d.admin && d.competitors.some(c => c.active) && <button disabled={busy} onClick={checkNow} className="text-blue-400 hover:text-blue-300 disabled:opacity-50">Check now</button>}
          <button onClick={() => setForm(form ? null : { name: "", website: "", pages: "", newsTerms: "", notes: "" })} className="px-3 py-1.5 text-white font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>{form ? "Close" : "+ Add a competitor"}</button>
        </div>
      </div>

      {form && (
        <form onSubmit={save} className="border p-4 space-y-3" style={card}>
          <div className="grid md:grid-cols-2 gap-3">
            <label className="block"><span className="block text-xs mb-1" style={muted}>Name</span><input className={inp} style={inpStyle} value={form.name} onChange={set("name")} required /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Website</span><input className={inp} style={inpStyle} value={form.website} onChange={set("website")} placeholder="https://" /></label>
          </div>
          <label className="block"><span className="block text-xs mb-1" style={muted}>Pages to watch, one per line, up to {MAX_PAGES} (e.g. their news, projects and hire pages). Empty: their home page.</span><textarea rows={3} className={inp} style={inpStyle} value={form.pages} onChange={set("pages")} /></label>
          <div className="grid md:grid-cols-2 gap-3">
            <label className="block"><span className="block text-xs mb-1" style={muted}>News search words (empty: their name in quotes)</span><input className={inp} style={inpStyle} value={form.newsTerms} onChange={set("newsTerms")} placeholder={form.name ? `"${form.name}"` : ""} /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Notes (for us)</span><input className={inp} style={inpStyle} value={form.notes} onChange={set("notes")} /></label>
          </div>
          <button disabled={busy} className="px-3 py-1.5 text-white font-medium disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
        </form>
      )}

      {w ? (
        <div className="border p-4 space-y-3" style={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-white font-semibold">Week of {day(w.weekStart)}</span>
            <div className="flex gap-3 text-xs">
              <button disabled={weekAt >= d.weeks.length - 1} onClick={() => setWeekAt(weekAt + 1)} className="text-blue-400 disabled:opacity-30">← Earlier</button>
              <button disabled={weekAt === 0} onClick={() => setWeekAt(weekAt - 1)} className="text-blue-400 disabled:opacity-30">Later →</button>
            </div>
          </div>
          {w.summary ? (
            <>
              <p className="text-white">{w.summary.overview}</p>
              {w.summary.competitors.map(c => (
                <div key={c.name}><div className="text-white font-medium">{c.name}</div><ul className="list-disc pl-5 text-white/90">{c.points.map((p, i) => <li key={i}>{p}</li>)}</ul></div>
              ))}
            </>
          ) : <p style={muted}>{w.error ?? "No summary this week."}</p>}
          {w.facts.some(f => f.changes.length || f.news.length) && (
            <details className="text-xs" style={muted}>
              <summary className="cursor-pointer">What the summary was written from</summary>
              <div className="space-y-2 mt-2">
                {w.facts.filter(f => f.changes.length || f.news.length).map(f => (
                  <div key={f.name}>
                    <div className="text-white">{f.name}</div>
                    {f.changes.map(c => <div key={c.url}>New on <span className="break-all">{c.url}</span>: {c.lines.slice(0, 6).join(" · ")}{c.lines.length > 6 ? " …" : ""}</div>)}
                    {f.news.map((n, i) => <div key={i}>News: {n.title}{n.source ? ` (${n.source})` : ""}</div>)}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      ) : <p style={muted}>{d.competitors.length ? "The first summary comes on Monday." : "Add the competitors to watch."}</p>}

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {d.competitors.map(c => (
          <div key={c.id} className="border p-4 space-y-2" style={{ ...card, opacity: c.active ? 1 : 0.6 }}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-white">{c.name}</span>
              {c.website && <a href={c.website} target="_blank" rel="noreferrer" className="text-xs text-blue-400 truncate">{c.website.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}</a>}
            </div>
            <div className="text-xs" style={muted}>Watching {c.pages.length} page{c.pages.length === 1 ? "" : "s"} · news for {c.newsTerms}{c.lastCheckedAt ? ` · checked ${day(c.lastCheckedAt)}` : ""}{c.active ? "" : " · paused"}</div>
            {c.notes && <div className="text-xs" style={muted}>{c.notes}</div>}
            {c.lastError && <div className="text-xs text-amber-400">{c.lastError}</div>}
            {c.news.length > 0 && (
              <ul className="text-xs space-y-1">
                {c.news.slice(0, 4).map(n => <li key={n.id}><a href={n.link} target="_blank" rel="noreferrer" className="text-white hover:underline">{n.title}</a> <span style={muted}>{n.source ? `· ${n.source}` : ""}{n.publishedAt ? ` · ${day(n.publishedAt)}` : ""}</span></li>)}
              </ul>
            )}
            <div className="flex gap-3 text-xs">
              <button onClick={() => setForm({ id: c.id, name: c.name, website: c.website ?? "", pages: c.pages.join("\n"), newsTerms: c.newsTerms, notes: c.notes ?? "" })} className="text-blue-400 hover:text-blue-300">Edit</button>
              <button disabled={busy} onClick={() => call(send(`/api/marketing/competitors/${c.id}`, "PUT", { active: !c.active }), "Couldn't change it")} className="text-blue-400 hover:text-blue-300 disabled:opacity-50">{c.active ? "Pause" : "Watch again"}</button>
              <button disabled={busy} onClick={() => remove(c)} className="text-red-400 hover:text-red-300 disabled:opacity-50">Remove</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
