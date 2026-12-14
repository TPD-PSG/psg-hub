"use client";
// Marketing › Reports: content mix and results by post (14 Dec 2026). The mix shows what's going out
// (shows, brand, crew, behind the scenes) with a warning when it's lopsided; results show each posted
// post's reach, engagement and clicks, and the same totted up by platform, show and month. Figures
// come in daily from LinkedIn and Meta; anything else (blog, email, Google) can be typed in.
import { Fragment, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";
import { card, muted } from "./marketingTypes";

type TypeKey = "shows" | "brand" | "crew" | "behind_scenes";
type Group = { key: string; label: string; posts: number; withFigures: number; reach: number; engagement: number; clicks: number; rate: number | null };
type PostRow = { id: number; title: string; brand: string | null; channelLabel: string; show: string | null; showId: number | null; at: string | null; url: string | null; type: TypeKey; typeSet: boolean; reach: number; engagement: number; clicks: number; rate: number | null; hasFigures: boolean; byHand: boolean; figuresError: string | null };
type Data = {
  from: string; to: string; types: { key: TypeKey; label: string; color: string }[];
  mix: { total: number; rows: { key: TypeKey; label: string; color: string; posted: number; planned: number; count: number; share: number }[]; warnings: string[] };
  posts: PostRow[]; planned: { id: number; title: string; channelLabel: string; at: string | null; type: TypeKey; typeSet: boolean }[];
  byPlatform: Group[]; byShow: Group[]; byMonth: Group[];
};
const VIEWS = [{ key: "post", label: "By post" }, { key: "platform", label: "By platform" }, { key: "show", label: "By show" }, { key: "month", label: "By month" }] as const;
const n = (x: number) => x.toLocaleString("en-GB");
const inp = "rounded px-2 py-1 text-xs text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const monthsBack = (k: number) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - k); return d.toISOString().slice(0, 7); };

export default function ResultsPanel() {
  const [from, setFrom] = useState(monthsBack(2));
  const [to, setTo] = useState(monthsBack(0));
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [view, setView] = useState<(typeof VIEWS)[number]["key"]>("post");
  const [typing, setTyping] = useState<number | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    fetch(`/api/marketing/results?from=${from}&to=${to}`).then(async r => {
      const j = await r.json().catch(() => null);
      if (!live) return;
      if (r.ok && j) { setD(j); setErr(""); } else setErr(j?.error ?? "Couldn't load the results");
    }).catch(() => live && setErr("Couldn't reach the Hub"));
    return () => { live = false; };
  }, [from, to, tick]);

  const save = useCallback(async (body: Record<string, unknown>) => {
    const r = await fetch("/api/marketing/results", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (!r?.ok) { await alertDialog((await r?.json().catch(() => null))?.error ?? "Couldn't save that"); return false; }
    setTick(t => t + 1); return true;
  }, []);

  const typeSelect = (id: number, type: TypeKey, set: boolean) => (
    <select aria-label="What it's about" className={inp} style={inpStyle} value={set ? type : ""} onChange={e => void save({ postId: id, contentType: e.target.value || null })}>
      <option value="">{d?.types.find(t => t.key === type)?.label} (worked out)</option>
      {d?.types.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
    </select>
  );

  return (
    <section aria-label="Content mix and results" className="rounded-lg border p-4 space-y-4" style={card}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold text-white m-0">Content mix and results</h2>
          <p className="text-xs m-0 mt-1" style={muted}>Everything going out or gone out in these months. Figures come in daily for a month after posting from LinkedIn, Facebook and Instagram; type in others.</p>
        </div>
        <div className="flex items-center gap-2 text-xs" style={muted}>
          <label className="flex items-center gap-1">From <input type="month" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} className={inp} style={inpStyle} /></label>
          <label className="flex items-center gap-1">to <input type="month" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)} className={inp} style={inpStyle} /></label>
        </div>
      </div>
      {err && <p className="text-sm text-red-400 m-0">{err}</p>}
      {!d && !err && <p className="text-sm m-0" style={muted}>Loading…</p>}
      {d && (
        <>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-white m-0">Content mix <span className="font-normal text-xs" style={muted}>· {d.mix.total} post{d.mix.total === 1 ? "" : "s"}</span></h3>
            {d.mix.total === 0 ? <p className="text-sm m-0" style={muted}>Nothing going out in these months yet.</p> : (
              <>
                <div className="flex h-4 w-full gap-[2px] rounded overflow-hidden" role="img" aria-label={d.mix.rows.map(r => `${r.label} ${r.share}%`).join(", ")}>
                  {d.mix.rows.filter(r => r.count).map(r => <div key={r.key} title={`${r.label}: ${r.count} (${r.share}%)`} style={{ width: `${(r.count / d.mix.total) * 100}%`, backgroundColor: r.color }} />)}
                </div>
                <ul className="m-0 p-0 list-none flex flex-wrap gap-x-5 gap-y-1 text-xs">
                  {d.mix.rows.map(r => (
                    <li key={r.key} className="flex items-center gap-1.5"><span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: r.color }} /><span className="text-white">{r.label}</span><span style={muted}>{r.count} · {r.share}%{r.planned ? ` (${r.planned} still to go)` : ""}</span></li>
                  ))}
                </ul>
                {d.mix.warnings.map(w => <p key={w} className="text-xs m-0 text-amber-300">⚠ {w}</p>)}
              </>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Results by">
              {VIEWS.map(v => <button key={v.key} role="tab" aria-selected={view === v.key} onClick={() => setView(v.key)} className="text-xs px-2.5 py-1 rounded border" style={{ borderColor: "var(--psg-card-border)", color: view === v.key ? "#fff" : "var(--psg-muted)", backgroundColor: view === v.key ? "rgba(255,255,255,0.08)" : undefined }}>{v.label}</button>)}
            </div>
            {view === "post" ? (
              d.posts.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing posted in these months.</p> : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs" style={muted}><th className="py-1 pr-2">Post</th><th className="py-1 pr-2">About</th><th className="py-1 pr-2 text-right">Reach</th><th className="py-1 pr-2 text-right">Engagement</th><th className="py-1 pr-2 text-right">Clicks</th><th className="py-1 text-right">Rate</th></tr></thead>
                    <tbody>
                      {d.posts.map(p => (
                        <Fragment key={p.id}>
                          <tr className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
                            <td className="py-1.5 pr-2 min-w-[12rem]">
                              <div className="text-white">{p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer" className="underline">{p.title}</a> : p.title}</div>
                              <div className="text-xs" style={muted}>{p.channelLabel}{p.brand ? ` · ${p.brand}` : ""}{p.at ? ` · ${new Date(p.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}{p.show && p.showId ? <> · <Link href={`/productions/${p.showId}`} className="underline">{p.show}</Link></> : null}</div>
                            </td>
                            <td className="py-1.5 pr-2">{typeSelect(p.id, p.type, p.typeSet)}</td>
                            {p.hasFigures ? (
                              <>
                                <td className="py-1.5 pr-2 text-right tabular-nums text-white">{n(p.reach)}</td>
                                <td className="py-1.5 pr-2 text-right tabular-nums text-white">{n(p.engagement)}</td>
                                <td className="py-1.5 pr-2 text-right tabular-nums text-white">{n(p.clicks)}</td>
                                <td className="py-1.5 text-right tabular-nums" style={muted}>{p.rate == null ? "–" : `${p.rate}%`}</td>
                              </>
                            ) : <td colSpan={4} className="py-1.5 text-right text-xs" style={muted}>{p.figuresError ? <span className="text-amber-300" title={p.figuresError}>Couldn&apos;t read the figures</span> : "No figures yet"}</td>}
                          </tr>
                          <tr><td colSpan={6} className="pb-1.5 text-right">
                            {typing === p.id ? <FigureForm post={p} onCancel={() => setTyping(null)} onSave={async f => { if (await save({ postId: p.id, ...f })) setTyping(null); }} />
                              : <span className="text-xs space-x-3"><button type="button" onClick={() => setTyping(p.id)} className="text-blue-400 hover:text-blue-300">{p.byHand ? "Change figures" : "Type figures in"}</button>{p.byHand && <button type="button" onClick={() => void save({ postId: p.id, figures: "auto" })} style={muted} className="hover:text-white">Use the platform&apos;s figures</button>}</span>}
                          </td></tr>
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            ) : <GroupTable rows={view === "platform" ? d.byPlatform : view === "show" ? d.byShow : d.byMonth} first={view === "platform" ? "Platform" : view === "show" ? "Show" : "Month"} />}
          </div>

          {d.planned.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-white">Still to go out ({d.planned.length})</summary>
              <ul className="m-0 mt-2 p-0 list-none space-y-1">
                {d.planned.map(p => <li key={p.id} className="flex flex-wrap items-center gap-2"><span className="text-white">{p.title}</span><span className="text-xs" style={muted}>{p.channelLabel}{p.at ? ` · ${new Date(p.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}</span>{typeSelect(p.id, p.type, p.typeSet)}</li>)}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}

function GroupTable({ rows, first }: { rows: Group[]; first: string }) {
  if (!rows.length) return <p className="text-sm m-0" style={muted}>Nothing posted in these months.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs" style={muted}><th className="py-1 pr-2">{first}</th><th className="py-1 pr-2 text-right">Posts</th><th className="py-1 pr-2 text-right">Reach</th><th className="py-1 pr-2 text-right">Engagement</th><th className="py-1 pr-2 text-right">Clicks</th><th className="py-1 text-right">Rate</th></tr></thead>
        <tbody>
          {rows.map(g => (
            <tr key={g.key} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
              <td className="py-1.5 pr-2 text-white">{g.label}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums" style={muted}>{g.posts}{g.withFigures < g.posts ? <span title="Posts with figures"> ({g.withFigures} with figures)</span> : null}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums text-white">{n(g.reach)}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums text-white">{n(g.engagement)}</td>
              <td className="py-1.5 pr-2 text-right tabular-nums text-white">{n(g.clicks)}</td>
              <td className="py-1.5 text-right tabular-nums" style={muted}>{g.rate == null ? "–" : `${g.rate}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FigureForm({ post, onCancel, onSave }: { post: PostRow; onCancel: () => void; onSave: (f: { reach: string; engagement: string; clicks: string }) => void }) {
  const [f, setF] = useState({ reach: post.hasFigures ? String(post.reach) : "", engagement: post.hasFigures ? String(post.engagement) : "", clicks: post.hasFigures ? String(post.clicks) : "" });
  return (
    <form className="inline-flex flex-wrap items-center gap-2 text-xs" style={muted} onSubmit={e => { e.preventDefault(); onSave(f); }}>
      {(["reach", "engagement", "clicks"] as const).map(k => (
        <label key={k} className="flex items-center gap-1 capitalize">{k}<input type="number" min={0} inputMode="numeric" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} className={`${inp} w-20`} style={inpStyle} /></label>
      ))}
      <button type="submit" className="px-2 py-1 rounded text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
      <button type="button" onClick={onCancel} className="hover:text-white">Cancel</button>
    </form>
  );
}
