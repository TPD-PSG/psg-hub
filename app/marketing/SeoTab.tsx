"use client";
// Marketing › SEO (stage 2b, 6 Dec 2026): each brand's tracked Google keywords from Search Console
// (position, change on the week before, clicks, impressions, the page that shows) and its SEO
// to-dos, suggested from the figures or added by hand. Admins connect Google and pick each brand's
// site. Figures are read every Monday for the latest settled week. Approvers send a to-do to the
// website as a Claude Code brief (stage 2c).
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { moved } from "@/lib/marketingSeoCore";
import { card, muted } from "./marketingTypes";

type Week = { week: string; position: number | null; clicks: number; impressions: number; page: string | null };
type Keyword = { id: number; term: string; targetPage: string | null; weeks: Week[] };
type Task = { id: number; page: string | null; keyword: string | null; issue: string; fix: string | null; source: string; createdAt: string; briefed?: boolean };
type SeoBrand = { id: number; name: string; color: string | null; searchSite: string | null; keywords: Keyword[]; seoTasks: Task[] };
type Seo = { admin: boolean; google: { ready: boolean; connected: boolean; connectedAt: string | null; lastRunAt: string | null; lastError: string | null; sites: string[] }; brands: SeoBrand[] };

const inp = "px-2 py-1.5 bg-transparent border text-white text-sm";
const inpStyle = { borderColor: "var(--psg-card-border)" };
const short = (u: string | null) => (u ? u.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") || "/" : "");
const send = (url: string, method: string, body?: unknown) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

export default function SeoTab() {
  const [d, setD] = useState<Seo | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<{ brandId: number; term: string; targetPage: string } | null>(null);
  const [task, setTask] = useState<{ brandId: number; issue: string; fix: string; page: string } | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/marketing/seo");
    if (r.ok) setD(await r.json());
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server on open
  useEffect(() => { load(); }, [load]);
  // Back from connecting Google: say how it went, then tidy the address
  useEffect(() => {
    const u = new URL(window.location.href);
    const msg = u.searchParams.get("connect");
    if (!msg) return;
    u.searchParams.delete("connect");
    window.history.replaceState(null, "", u.pathname + u.search);
    alertDialog(msg);
  }, []);

  async function act(p: Promise<Response>, fail: string) {
    setBusy(true);
    const r = await p;
    setBusy(false);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? fail); return false; }
    await load();
    return true;
  }
  async function updateNow() {
    setBusy(true);
    const r = await send("/api/marketing/seo/run", "POST");
    const x = await r.json().catch(() => ({}));
    setBusy(false);
    await alertDialog(r.ok ? `Read the week of ${x.week}: ${x.keywords} keyword${x.keywords === 1 ? "" : "s"}, ${x.todos} new to-do${x.todos === 1 ? "" : "s"}${x.failed?.length ? `. Problems: ${x.failed.join("; ")}` : ""}.` : x.error ?? "Couldn't read Search Console");
    load();
  }
  async function addKeyword(e: React.FormEvent) {
    e.preventDefault();
    if (adding && (await act(send("/api/marketing/seo/keywords", "POST", adding), "Couldn't add it"))) setAdding(null);
  }
  async function addTask(e: React.FormEvent) {
    e.preventDefault();
    if (task && (await act(send("/api/marketing/seo/tasks", "POST", task), "Couldn't add it"))) setTask(null);
  }

  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const g = d.google;
  return (
    <div className="space-y-6">
      <div className="border p-4 text-sm flex flex-wrap items-center justify-between gap-3" style={card}>
        <div>
          <div className="font-semibold text-white">Google Search Console: {g.connected ? <span className="text-emerald-400">connected</span> : <span style={muted}>not connected</span>}</div>
          <div className="text-xs" style={muted}>
            {g.connected ? (g.lastRunAt ? `Last read ${new Date(g.lastRunAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}. Read every Monday for the latest settled week.` : "Not read yet: it reads every Monday, or press Update now.") : "Until it's connected you can still add keywords and to-dos; positions show once Google is connected."}
          </div>
          {g.lastError && <div className="text-xs text-red-400 mt-1">{g.lastError}</div>}
        </div>
        {d.admin && (
          <div className="flex flex-wrap gap-3 text-xs">
            {g.connected && <button disabled={busy} onClick={updateNow} className="text-blue-400 hover:text-blue-300 disabled:opacity-50">Update now</button>}
            <button onClick={() => window.location.assign("/api/marketing/seo/connect")} className="text-blue-400 hover:text-blue-300">{g.connected ? "Reconnect Google" : "Connect Google"}</button>
            {g.connected && <button disabled={busy} onClick={async () => { if (await confirmDialog("Disconnect Google? Keyword positions stop updating until it's connected again.")) act(send("/api/marketing/seo/connect", "DELETE"), "Couldn't disconnect"); }} className="text-red-400 hover:text-red-300">Disconnect</button>}
          </div>
        )}
      </div>

      {d.brands.map(b => (
        <div key={b.id} className="border p-5 space-y-4 text-sm" style={{ ...card, borderTop: `3px solid ${b.color ?? "#93c5fd"}` }}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-lg font-bold text-white">{b.name}</h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span style={muted}>Site</span>
              {d.admin && g.sites.length ? (
                <select aria-label={`${b.name} Search Console site`} className={inp} style={inpStyle} value={b.searchSite ?? ""} onChange={e => act(send("/api/marketing/seo/site", "PUT", { brandId: b.id, site: e.target.value || null }), "Couldn't save the site")}>
                  <option value="">Not tracked</option>
                  {g.sites.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              ) : <span className="text-white">{b.searchSite ?? <span style={muted}>not chosen{d.admin && !g.connected ? " (connect Google first)" : ""}</span>}</span>}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs" style={muted}><th className="py-1.5 pr-3">Keyword</th><th className="pr-3">Position</th><th className="pr-3">Change</th><th className="pr-3">Clicks</th><th className="pr-3">Seen</th><th className="pr-3">Page in Google</th><th className="pr-3">Last 8 weeks</th><th></th></tr></thead>
              <tbody>
                {b.keywords.length === 0 && <tr><td colSpan={8} className="py-2" style={muted}>No keywords tracked yet.</td></tr>}
                {b.keywords.map(k => {
                  const [now, before] = k.weeks;
                  const off = k.targetPage && now?.page && short(now.page) !== short(k.targetPage);
                  return (
                    <tr key={k.id} className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="py-1.5 pr-3 text-white">{k.term}</td>
                      <td className="pr-3 text-white">{now?.position ?? "—"}</td>
                      <td className="pr-3 text-xs" style={{ color: /▲/.test(moved(now?.position ?? null, before?.position ?? null)) ? "#34d399" : /▼|dropped/.test(moved(now?.position ?? null, before?.position ?? null)) ? "#f87171" : "var(--psg-muted)" }}>{now ? moved(now.position, before?.position ?? null) : ""}</td>
                      <td className="pr-3 text-white">{now?.clicks ?? "—"}</td>
                      <td className="pr-3 text-white">{now?.impressions ?? "—"}</td>
                      <td className="pr-3 text-xs break-all" style={muted}>{short(now?.page ?? null) || "—"}{off ? <span className="block text-amber-400">wanted: {short(k.targetPage)}</span> : null}</td>
                      <td className="pr-3"><Spark weeks={k.weeks} /></td>
                      <td className="text-right"><button disabled={busy} onClick={async () => { if (await confirmDialog(`Stop tracking "${k.term}"? Its weekly figures go with it.`)) act(send(`/api/marketing/seo/keywords/${k.id}`, "DELETE"), "Couldn't remove it"); }} className="text-xs text-red-400 hover:text-red-300">Remove</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {adding?.brandId === b.id ? (
            <form onSubmit={addKeyword} className="flex flex-wrap items-end gap-2">
              <label className="text-xs" style={muted}>Keyword<input required autoFocus className={`${inp} block w-56`} style={inpStyle} value={adding.term} onChange={e => setAdding({ ...adding, term: e.target.value })} placeholder="e.g. touring set storage" /></label>
              <label className="text-xs" style={muted}>Page it should rank with (optional)<input className={`${inp} block w-72`} style={inpStyle} value={adding.targetPage} onChange={e => setAdding({ ...adding, targetPage: e.target.value })} placeholder="https://…" /></label>
              <button disabled={busy} className="px-3 py-1.5 text-white font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>Track</button>
              <button type="button" onClick={() => setAdding(null)} className="text-xs" style={muted}>Cancel</button>
            </form>
          ) : <button onClick={() => setAdding({ brandId: b.id, term: "", targetPage: "" })} className="text-xs text-blue-400 hover:text-blue-300">+ Track a keyword</button>}

          <div>
            <div className="text-xs mb-1.5" style={muted}>SEO to-dos</div>
            {b.seoTasks.length === 0 && <p className="text-xs" style={muted}>Nothing to do. Suggestions appear here from the weekly figures.</p>}
            <ul className="space-y-2">
              {b.seoTasks.map(t => (
                <li key={t.id} className="border-l-2 pl-3" style={{ borderColor: t.source === "auto" ? "#60a5fa" : "#a78bfa" }}>
                  <div className="text-white">{t.issue}</div>
                  {t.fix && <div className="text-xs" style={muted}>{t.fix}</div>}
                  <div className="flex flex-wrap gap-3 text-xs mt-0.5">
                    <span style={muted}>{t.source === "auto" ? "Suggested" : "Added"} {new Date(t.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}{t.page ? ` · ${short(t.page)}` : ""}</span>
                    {t.briefed
                      ? <span className="text-violet-300">On the website briefs list</span>
                      : <button disabled={busy} onClick={async () => { if (await act(send("/api/marketing/web-briefs", "POST", { seoTaskId: t.id }), "Couldn't make the brief")) alertDialog("Added to Website briefs: copy it for Claude Code from there. This to-do is ticked off when the brief is marked live."); }} className="text-violet-300 hover:text-violet-200" title="Brand approvers only">Send to website</button>}
                    <button disabled={busy} onClick={() => act(send(`/api/marketing/seo/tasks/${t.id}`, "PUT", { status: "done" }), "Couldn't save")} className="text-emerald-400 hover:text-emerald-300">Done</button>
                    <button disabled={busy} onClick={() => act(send(`/api/marketing/seo/tasks/${t.id}`, "PUT", { status: "dismissed" }), "Couldn't save")} style={muted}>Not needed</button>
                  </div>
                </li>
              ))}
            </ul>
            {task?.brandId === b.id ? (
              <form onSubmit={addTask} className="space-y-2 mt-2">
                <input required autoFocus className={`${inp} w-full`} style={inpStyle} value={task.issue} onChange={e => setTask({ ...task, issue: e.target.value })} placeholder="What needs fixing" aria-label="What needs fixing" />
                <input className={`${inp} w-full`} style={inpStyle} value={task.fix} onChange={e => setTask({ ...task, fix: e.target.value })} placeholder="How to fix it (optional)" aria-label="How to fix it" />
                <input className={`${inp} w-full`} style={inpStyle} value={task.page} onChange={e => setTask({ ...task, page: e.target.value })} placeholder="Page (https://…, optional)" aria-label="Page" />
                <div className="flex gap-3"><button disabled={busy} className="px-3 py-1.5 text-white font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>Add</button><button type="button" onClick={() => setTask(null)} className="text-xs" style={muted}>Cancel</button></div>
              </form>
            ) : <button onClick={() => setTask({ brandId: b.id, issue: "", fix: "", page: "" })} className="text-xs text-blue-400 hover:text-blue-300 mt-2">+ Add a to-do</button>}
          </div>
        </div>
      ))}
    </div>
  );
}

/** A tiny line of the last 8 weeks' positions (higher on the chart = nearer the top of Google). */
function Spark({ weeks }: { weeks: Week[] }) {
  const pts = [...weeks].reverse().filter(w => w.position != null);
  if (pts.length < 2) return <span className="text-xs" style={muted}>—</span>;
  const max = Math.max(...pts.map(p => p.position!)), min = Math.min(...pts.map(p => p.position!));
  const W = 80, H = 20, span = Math.max(max - min, 1);
  const xy = pts.map((p, i) => `${(i / (pts.length - 1)) * W},${((p.position! - min) / span) * (H - 4) + 2}`).join(" ");
  return (
    <svg width={W} height={H} role="img" aria-label={`Positions: ${pts.map(p => p.position).join(", ")}`}>
      <polyline points={xy} fill="none" stroke="#60a5fa" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
