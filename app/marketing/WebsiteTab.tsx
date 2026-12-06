"use client";
// Marketing › Website briefs (stage 2c, 6 Dec 2026): work for the website, written for Claude Code.
// Approved blog and case-study posts and approved SEO fixes arrive here; anyone in Marketing can add
// one by hand. "Copy for Claude Code" copies the brief to paste into the website's Claude Code
// session; once it's on the website, mark it live with its address (the post is then marked posted,
// the SEO to-do done).
import { useCallback, useEffect, useRef, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { WEB_BRIEF_KINDS } from "@/lib/marketingWebBriefCore";
import { card, muted } from "./marketingTypes";

type WBrief = {
  id: number; kind: string; title: string; page: string | null; sourceType: string | null; status: string;
  copiedAt: string | null; liveUrl: string | null; doneAt: string | null; createdAt: string;
  brand: { id: number; name: string; color: string | null }; text?: string | null;
};
type WBrand = { id: number; name: string; website: string | null; guessed: string | null };
type Data = { admin: boolean; open: WBrief[]; done: WBrief[]; brands: WBrand[] };

const inp = "px-2 py-1.5 bg-transparent border text-white text-sm";
const inpStyle = { borderColor: "var(--psg-card-border)" };
const send = (url: string, method: string, body?: unknown) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const day = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const kindLabel = (k: string) => WEB_BRIEF_KINDS.find(x => x.key === k)?.label ?? k;
const from = (s: string | null) => (s === "post" ? "From an approved post" : s === "seo_task" ? "From an SEO to-do" : "Added by hand");

export default function WebsiteTab() {
  const [d, setD] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<number | null>(null);
  const [live, setLive] = useState<{ id: number; url: string } | null>(null);
  const [adding, setAdding] = useState<{ brandId: number; kind: string; title: string; details: string; page: string } | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/marketing/web-briefs");
    if (r.ok) setD(await r.json());
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server on open
  useEffect(() => { load(); }, [load]);

  async function act(p: Promise<Response>, fail: string) {
    setBusy(true);
    const r = await p;
    setBusy(false);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? fail); return false; }
    await load();
    return true;
  }
  function copy(b: WBrief) {
    const text = b.text ?? "";
    navigator.clipboard.writeText(text).then(
      () => { setCopied(b.id); setTimeout(() => setCopied(c => (c === b.id ? null : c)), 2500); send(`/api/marketing/web-briefs/${b.id}`, "PUT", { copied: true }).then(load); },
      // Clipboard refused: show the brief selected, ready to copy by hand
      () => { setShown(b.id); setTimeout(() => textRef.current?.select(), 50); },
    );
  }
  async function markLive(e: React.FormEvent) {
    e.preventDefault();
    if (live && (await act(send(`/api/marketing/web-briefs/${live.id}`, "PUT", { status: "live", liveUrl: live.url }), "Couldn't save"))) setLive(null);
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (adding && (await act(send("/api/marketing/web-briefs", "POST", adding), "Couldn't add it"))) setAdding(null);
  }

  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  return (
    <div className="space-y-6 text-sm">
      <p style={muted}>
        Work for the website, written for Claude Code. Press <span className="text-white">Copy for Claude Code</span>, paste it into the website&apos;s Claude Code session, then mark it live with its web address. Approved blog and case-study posts and SEO fixes sent from the SEO tab arrive here by themselves.
      </p>

      {d.admin && (
        <details className="border p-4" style={card}>
          <summary className="cursor-pointer text-white font-semibold">Brand websites</summary>
          <p className="text-xs mt-1 mb-3" style={muted}>The address each brand&apos;s briefs are for. Blank uses the site picked on the SEO tab.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {d.brands.map(b => (
              <label key={b.id} className="text-xs" style={muted}>{b.name}
                <input className={`${inp} block w-full`} style={inpStyle} defaultValue={b.website ?? ""} placeholder={b.guessed ?? "https://…"}
                  onBlur={e => { if (e.target.value.trim() !== (b.website ?? "")) act(send("/api/marketing/web-briefs/website", "PUT", { brandId: b.id, website: e.target.value }), "Couldn't save the website"); }} />
              </label>
            ))}
          </div>
        </details>
      )}

      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-lg font-bold text-white">Waiting ({d.open.length})</h3>
          {!adding && d.brands.length > 0 && <button onClick={() => setAdding({ brandId: d.brands[0].id, kind: "page", title: "", details: "", page: "" })} className="text-xs text-blue-400 hover:text-blue-300">+ New brief</button>}
        </div>

        {adding && (
          <form onSubmit={add} className="border p-4 space-y-2" style={card}>
            <div className="flex flex-wrap gap-2">
              <select aria-label="Brand" className={inp} style={inpStyle} value={adding.brandId} onChange={e => setAdding({ ...adding, brandId: Number(e.target.value) })}>
                {d.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <select aria-label="Kind" className={inp} style={inpStyle} value={adding.kind} onChange={e => setAdding({ ...adding, kind: e.target.value })}>
                {WEB_BRIEF_KINDS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}
              </select>
            </div>
            <input required autoFocus aria-label="Title" className={`${inp} w-full`} style={inpStyle} value={adding.title} onChange={e => setAdding({ ...adding, title: e.target.value })} placeholder="Title, e.g. Add the Lyric case study to Our work" />
            <textarea required aria-label="What's needed" rows={6} className={`${inp} w-full`} style={inpStyle} value={adding.details} onChange={e => setAdding({ ...adding, details: e.target.value })} placeholder="What's needed, in as much detail as you like" />
            <input aria-label="Page" className={`${inp} w-full`} style={inpStyle} value={adding.page} onChange={e => setAdding({ ...adding, page: e.target.value })} placeholder="Page to change (https://…, optional)" />
            <div className="flex gap-3"><button disabled={busy} className="px-3 py-1.5 text-white font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>Add brief</button><button type="button" onClick={() => setAdding(null)} className="text-xs" style={muted}>Cancel</button></div>
          </form>
        )}

        {d.open.length === 0 && !adding && <p className="text-xs" style={muted}>Nothing waiting. Briefs appear here when a blog post is approved or an SEO fix is sent to the website.</p>}
        {d.open.map(b => (
          <div key={b.id} className="border p-4 space-y-2" style={{ ...card, borderLeft: `3px solid ${b.brand.color ?? "#93c5fd"}` }}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="text-xs" style={muted}>{b.brand.name} · {kindLabel(b.kind)} · {from(b.sourceType)} {day(b.createdAt)}</div>
                <div className="text-white font-semibold">{b.title}</div>
                {b.page && <div className="text-xs break-all" style={muted}>{b.page}</div>}
              </div>
              <span className="text-xs px-2 py-0.5 border" style={{ borderColor: "var(--psg-card-border)", color: b.status === "copied" ? "#a78bfa" : "#34d399" }}>{b.status === "copied" && b.copiedAt ? `Copied ${day(b.copiedAt)}` : "Ready"}</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <button onClick={() => copy(b)} className="px-3 py-1.5 text-white font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>{copied === b.id ? "Copied ✓" : "Copy for Claude Code"}</button>
              <button onClick={() => setShown(shown === b.id ? null : b.id)} className="text-blue-400 hover:text-blue-300">{shown === b.id ? "Hide brief" : "Show brief"}</button>
              <button onClick={() => setLive({ id: b.id, url: "" })} className="text-emerald-400 hover:text-emerald-300">Mark live</button>
              <button disabled={busy} onClick={() => act(send(`/api/marketing/web-briefs/${b.id}`, "PUT", { status: "dismissed" }), "Couldn't save")} style={muted}>Not needed</button>
            </div>
            {live?.id === b.id && (
              <form onSubmit={markLive} className="flex flex-wrap items-end gap-2">
                <label className="text-xs" style={muted}>Where is it live?<input required autoFocus className={`${inp} block w-80 max-w-full`} style={inpStyle} value={live.url} onChange={e => setLive({ ...live, url: e.target.value })} placeholder="https://…" /></label>
                <button disabled={busy} className="px-3 py-1.5 text-white font-medium" style={{ backgroundColor: "#059669" }}>It&apos;s live</button>
                <button type="button" onClick={() => setLive(null)} className="text-xs" style={muted}>Cancel</button>
              </form>
            )}
            {shown === b.id && (
              <textarea ref={textRef} readOnly aria-label="Brief for Claude Code" rows={14} className={`${inp} w-full font-mono text-xs`} style={inpStyle} value={b.text ?? ""} onFocus={e => e.target.select()} />
            )}
          </div>
        ))}
      </div>

      {d.done.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-white mb-2">Done lately</h3>
          <ul className="space-y-1">
            {d.done.map(b => (
              <li key={b.id} className="flex flex-wrap items-baseline gap-2 text-xs">
                <span style={{ color: b.status === "live" ? "#34d399" : "var(--psg-muted)" }}>{b.status === "live" ? "Live" : "Not needed"}</span>
                <span className="text-white">{b.title}</span>
                <span style={muted}>{b.brand.name}{b.doneAt ? ` · ${day(b.doneAt)}` : ""}</span>
                {b.liveUrl && <a href={b.liveUrl} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 break-all">{b.liveUrl}</a>}
                {b.status === "dismissed" && <button disabled={busy} onClick={() => act(send(`/api/marketing/web-briefs/${b.id}`, "PUT", { status: "ready" }), "Couldn't save")} className="text-blue-400 hover:text-blue-300">Bring back</button>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
