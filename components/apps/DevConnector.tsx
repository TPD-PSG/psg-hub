"use client";

// Apps development stage 12 (16 Dec 2026): the PSG Hub connector. The Allow page Claude sends you to once, and
// Apps › Claude connector: the address to paste into Claude, how to add it, and who is connected (disconnect).
import { useState } from "react";
import { Check, Copy, Plug } from "lucide-react";
import { Panel, bad, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, card, muted } from "@/components/apps/AppsUi";
import type { ConnectionView } from "@/lib/devMcp";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }) : "Not yet");

export function AllowClaude({ params, clientName, userName, canManage }: { params: Record<string, string>; clientName: string | null; userName: string; canManage: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async (allow: boolean) => {
    setBusy(true); setErr(null);
    const r = await fetch("/api/apps/dev/connector/approve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...params, allow }) }).catch(() => null);
    const j = await r?.json().catch(() => null);
    if (r?.ok && typeof j?.redirect === "string") { window.location.assign(j.redirect); return; }
    setBusy(false); setErr(j?.error ?? "That didn't work. Start again from Claude.");
  };
  return (
    <div className="max-w-lg mx-auto rounded-xl border p-6 space-y-4" style={card}>
      <div className="flex items-center gap-2 text-white text-lg font-semibold"><Plug size={18} aria-hidden /> Connect Claude to the PSG Hub</div>
      <p className="text-sm text-white">{clientName ?? "Claude"} is asking to use the Hub&apos;s <b>Apps area</b> as you, {userName}.</p>
      <ul className="text-sm list-disc pl-5 space-y-1" style={muted}>
        <li>It can read every app, its roadmap, work and briefs, the dev schedule, bugs and feedback, ideas and decisions.</li>
        {canManage ? <li>It can add and change roadmap items, work items, dev weeks, decisions and idea scores. Each change shows in the app&apos;s history as yours, made from Claude in chat.</li>
          : <li>It can&apos;t change anything except sending in ideas: you don&apos;t have Can act in the apps.</li>}
        <li>It reaches nothing else in the Hub. You can disconnect it any time in Apps › Claude connector.</li>
      </ul>
      {err && <p className="text-sm" style={bad}>{err}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => go(true)} className={btnSolid} style={btnSolidStyle}>Allow</button>
        <button type="button" disabled={busy} onClick={() => go(false)} className={btnGhost} style={btnGhostStyle}>Don&apos;t allow</button>
      </div>
    </div>
  );
}

export function ConnectorPage({ address, initial, isAdmin }: { address: string; initial: ConnectionView[]; isAdmin: boolean }) {
  const [list, setList] = useState(initial);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const copy = async () => { await navigator.clipboard.writeText(address).catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 2000); };
  const drop = async (id: number | "mine") => {
    setErr(null);
    const r = await fetch(`/api/apps/dev/connector?id=${id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { setErr("Couldn't disconnect. Try again."); return; }
    setList(l => l.filter(c => (id === "mine" ? !c.mine : c.id !== id)));
  };
  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-xl font-semibold text-white">Claude connector</h1>
        <p className="text-sm" style={muted}>Plan with Claude in chat using the Hub&apos;s Apps area: it can read roadmaps, work and the dev schedule, and add or change them as you.</p>
      </div>
      <Panel title="Add it to Claude">
        <ol className="text-sm text-white list-decimal pl-5 space-y-1.5">
          <li>In Claude, open Settings › Connectors and press <b>Add custom connector</b>.</li>
          <li>Name it <b>PSG Hub</b> and paste this address:
            <div className="mt-1.5 flex items-center gap-2"><code className="px-2 py-1 rounded text-xs break-all" style={{ background: "var(--psg-dark-bg)" }}>{address}</code>
              <button type="button" onClick={copy} className={btnGhost} style={btnGhostStyle}>{copied ? <><Check size={14} aria-hidden /> Copied</> : <><Copy size={14} aria-hidden /> Copy</>}</button></div></li>
          <li>Press Add, then Connect. Sign in to the Hub if asked, and press <b>Allow</b>.</li>
          <li>In a chat, turn on PSG Hub under the tools button, then ask, for example: &quot;Show me the Ticketnest roadmap&quot;.</li>
        </ol>
        <p className="text-xs mt-2" style={muted}>Leave the advanced settings (client ID and secret) empty. Anyone with the Apps tick can connect; changes need Can act in the apps.</p>
      </Panel>
      <Panel title={isAdmin ? "Everyone connected" : "Your connections"} right={list.some(c => c.mine) ? <button type="button" onClick={() => drop("mine")} className={btnGhost} style={btnGhostStyle}>Disconnect all mine</button> : undefined}>
        {err && <p className="text-sm mb-2" style={bad}>{err}</p>}
        {!list.length ? <p className="text-sm" style={muted}>Nobody is connected yet.</p> : (
          <ul className="divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
            {list.map(c => (
              <li key={c.id} className="py-2 flex items-center justify-between gap-3 text-sm">
                <div><span className="text-white">{c.who}</span> <span style={muted}>· {c.clientName ?? "Claude"} · connected {when(c.createdAt)} · last used {when(c.lastUsedAt)} · {c.calls} calls</span></div>
                <button type="button" onClick={() => drop(c.id)} className={btnGhost} style={btnGhostStyle}>Disconnect</button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
