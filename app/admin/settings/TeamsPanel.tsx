"use client";
// Hub Settings → Microsoft Teams (2 Dec 2026): the PSG Hub Teams app (messages to people), and Teams
// channels that get chosen notifications through a Workflows webhook.
import { useState } from "react";

type Channel = { id: number; name: string; webhook: string; kinds: string[]; active: boolean; lastPostedAt: string | null; lastError: string | null };
export type TeamsData = {
  configured: boolean; connected: number; sent30: number; failed30: number;
  recentFailures: { kind: string; error: string | null; createdAt: string; channelId: number | null }[];
  channels: Channel[]; catalogue: { key: string; label: string; area: string }[];
};

const muted = { color: "var(--psg-muted)" };
const inp = "rounded px-3 py-2 text-sm text-white border";
const inpStyle = { backgroundColor: "rgba(255,255,255,0.05)", borderColor: "rgba(255,255,255,0.15)" };
const btn = "border px-3 py-1.5 rounded text-sm hover:bg-white/5 disabled:opacity-50";
const btnStyle = { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" };

function KindPicker({ catalogue, value, onChange }: { catalogue: TeamsData["catalogue"]; value: string[]; onChange: (v: string[]) => void }) {
  const areas = [...new Set(catalogue.map(k => k.area))];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <p className="text-xs sm:col-span-2" style={{ color: "#fcd34d" }}>Everyone in the channel sees what&rsquo;s posted, whatever they can open in the Hub. Only tick budget, leave or show report notifications for a channel of people who should see them.</p>
      {areas.map(area => (
        <fieldset key={area}>
          <legend className="text-xs uppercase tracking-wide mb-1" style={muted}>{area}</legend>
          {catalogue.filter(k => k.area === area).map(k => (
            <label key={k.key} className="flex items-start gap-2 text-sm text-white">
              <input type="checkbox" className="mt-1" checked={value.includes(k.key)} onChange={e => onChange(e.target.checked ? [...value, k.key] : value.filter(x => x !== k.key))} />
              {k.label}
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

export default function TeamsPanel({ initial }: { initial: TeamsData | null }) {
  const [s, setS] = useState<TeamsData | null>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", webhookUrl: "", kinds: [] as string[] });
  const [editing, setEditing] = useState<{ id: number; kinds: string[] } | null>(null);
  if (!s) return null;

  async function call(url: string, method: string, body?: object, done = "Saved") {
    setBusy(true); setMsg(null);
    let r: Response;
    try {
      r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    } catch {
      setBusy(false);
      setMsg({ ok: false, text: "Couldn't reach the Hub. Check your connection and try again." });
      return false;
    }
    const d = await r.json().catch(() => null);
    setBusy(false);
    if (d?.channels) setS(d);
    if (!r.ok) { setMsg({ ok: false, text: d?.error ?? (d?.ok === false ? "It didn't post. See the error on the channel." : "Something went wrong") }); return false; }
    setMsg({ ok: true, text: done }); return true;
  }
  const label = (k: string) => s.catalogue.find(x => x.key === k)?.label ?? k;

  return (
    <div className="rounded-xl border p-6 space-y-5" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <div>
        <h2 className="font-semibold text-white">Microsoft Teams</h2>
        <p className="text-sm mt-1" style={muted}>Notifications can go to people in Teams (each person ticks Teams in My notifications → Settings), and to Teams channels.</p>
      </div>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-white">Messages to people</h3>
        <div className="rounded-lg border px-4 py-3 text-sm text-white" style={{ borderColor: "var(--psg-card-border)" }}>
          {s.configured
            ? <p>✓ Set up. {s.connected} {s.connected === 1 ? "person has" : "people have"} connected their Teams. {s.sent30} sent in the last 30 days{s.failed30 ? `, ${s.failed30} failed` : ""}.</p>
            : <p>Not switched on yet. The PSG Hub Teams app needs setting up once (steps in docs/teams.md); people can tick Teams in their settings now, ready.</p>}
        </div>
        <div className="flex gap-2 flex-wrap">
          {s.configured && <a href="/api/admin/teams/app-package" className={btn} style={btnStyle}>Download the Teams app</a>}
          {s.configured && <button disabled={busy} onClick={() => call("/api/admin/teams", "POST", undefined, "Test sent: check Teams")} className={btn} style={btnStyle}>Send me a test</button>}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-white">Channels</h3>
        <p className="text-xs" style={muted}>
          Each channel gets the notifications ticked for it, once each, whoever they&apos;re for. To add one: in Teams, open the channel&apos;s ⋯ → Workflows → &quot;Post to a channel when a webhook request is received&quot;, then copy the link it gives you here. Treat the link like a password.
        </p>
        {s.channels.length === 0 && <p className="text-sm" style={muted}>No channels yet.</p>}
        {s.channels.map(c => (
          <div key={c.id} className="rounded-lg border px-4 py-3 space-y-2" style={{ borderColor: "var(--psg-card-border)", opacity: c.active ? 1 : 0.6 }}>
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="min-w-0">
                <div className="text-sm font-medium text-white">{c.name}{!c.active && " (paused)"}</div>
                <div className="text-xs break-all" style={muted}>{c.webhook}</div>
                {c.lastError ? <div className="text-xs text-red-400">Last try failed: {c.lastError}</div> : c.lastPostedAt && <div className="text-xs" style={muted}>Last posted {new Date(c.lastPostedAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</div>}
              </div>
              <div className="flex gap-2 flex-wrap">
                <button disabled={busy} onClick={() => call(`/api/admin/teams/channels/${c.id}/test`, "POST", undefined, `Test posted to ${c.name}`)} className={btn} style={btnStyle}>Test</button>
                <button disabled={busy} onClick={() => setEditing(editing?.id === c.id ? null : { id: c.id, kinds: c.kinds })} className={btn} style={btnStyle}>{editing?.id === c.id ? "Close" : "Choose notifications"}</button>
                <button disabled={busy} onClick={() => call(`/api/admin/teams/channels/${c.id}`, "PATCH", { active: !c.active }, c.active ? "Paused" : "Running again")} className={btn} style={btnStyle}>{c.active ? "Pause" : "Resume"}</button>
                <ConfirmRemove name={c.name} disabled={busy} onConfirm={() => call(`/api/admin/teams/channels/${c.id}`, "DELETE", undefined, `${c.name} removed`)} />
              </div>
            </div>
            {editing?.id === c.id ? (
              <div className="space-y-3 pt-1">
                <KindPicker catalogue={s.catalogue} value={editing.kinds} onChange={k => setEditing({ id: c.id, kinds: k })} />
                <button disabled={busy} onClick={async () => { if (await call(`/api/admin/teams/channels/${c.id}`, "PATCH", { kinds: editing.kinds })) setEditing(null); }} className="text-white px-4 py-2 rounded text-sm font-medium disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
              </div>
            ) : (
              <p className="text-xs" style={muted}>{c.kinds.length ? c.kinds.map(label).join(" · ") : "No notifications ticked yet"}</p>
            )}
          </div>
        ))}
        {adding ? (
          <form className="rounded-lg border px-4 py-3 space-y-3" style={{ borderColor: "var(--psg-card-border)" }}
            onSubmit={async e => { e.preventDefault(); if (await call("/api/admin/teams/channels", "POST", form, `${form.name} added`)) { setAdding(false); setForm({ name: "", webhookUrl: "", kinds: [] }); } }}>
            <div className="grid gap-2 sm:grid-cols-2">
              <div><label htmlFor="tc-name" className="block text-xs mb-1" style={muted}>Channel name</label><input id="tc-name" className={`${inp} w-full`} style={inpStyle} maxLength={80} placeholder="TWS – Workshop" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
              <div><label htmlFor="tc-url" className="block text-xs mb-1" style={muted}>Webhook link</label><input id="tc-url" type="url" autoComplete="off" className={`${inp} w-full`} style={inpStyle} placeholder="https://….logic.azure.com/…" value={form.webhookUrl} onChange={e => setForm({ ...form, webhookUrl: e.target.value })} /></div>
            </div>
            <KindPicker catalogue={s.catalogue} value={form.kinds} onChange={k => setForm({ ...form, kinds: k })} />
            <div className="flex gap-2">
              <button disabled={busy} className="text-white px-4 py-2 rounded text-sm font-medium disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Add channel</button>
              <button type="button" onClick={() => setAdding(false)} className={btn} style={btnStyle}>Cancel</button>
            </div>
          </form>
        ) : <button onClick={() => setAdding(true)} className={btn} style={btnStyle}>+ Add a channel</button>}
      </section>

      {s.recentFailures.length > 0 && (
        <details><summary className="cursor-pointer text-xs" style={muted}>Latest failures</summary>
          <ul className="mt-1 text-xs space-y-0.5" style={muted}>
            {s.recentFailures.map((f, i) => <li key={i}>{new Date(f.createdAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}: {f.channelId ? s.channels.find(c => c.id === f.channelId)?.name ?? "a channel" : "a person"}, {label(f.kind)} ({f.error ?? "failed"})</li>)}
          </ul>
        </details>
      )}
      {msg && <p role="status" className="text-sm" style={{ color: msg.ok ? "#4ade80" : "#f87171" }}>{msg.text}</p>}
    </div>
  );
}

function ConfirmRemove({ name, disabled, onConfirm }: { name: string; disabled: boolean; onConfirm: () => void }) {
  const [ask, setAsk] = useState(false);
  if (!ask) return <button disabled={disabled} onClick={() => setAsk(true)} className={btn} style={btnStyle}>Remove</button>;
  return (
    <span className="flex gap-1 items-center text-xs text-white">
      Remove {name}?
      <button disabled={disabled} onClick={() => { setAsk(false); onConfirm(); }} className="px-2 py-1 rounded bg-red-600 text-white">Remove</button>
      <button onClick={() => setAsk(false)} className={btn} style={btnStyle}>Keep</button>
    </span>
  );
}
