"use client";

// Admin → Terms: paste or edit the terms and conditions and publish them as a new version. New users
// agree when they accept their invite; everyone else is asked at their next visit, and again each
// time a new version is published.
import { useState } from "react";
import TermsText from "@/lib/termsText";

type Version = { id: number; version: number; title: string; body: string; publishedAt: string; publishedBy: string | null; agreed: number };
export type TermsData = { activeUsers: number; versions: Version[] };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const inp = "w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "rgba(255,255,255,0.05)", borderColor: "rgba(255,255,255,0.15)" };
const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function TermsAdmin({ initial }: { initial: TermsData | null }) {
  const [data, setData] = useState(initial);
  const cur = data?.versions[0] ?? null;
  const [title, setTitle] = useState(cur?.title ?? "Terms and conditions");
  const [body, setBody] = useState(cur?.body ?? "");
  const [preview, setPreview] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  if (!data) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Only admins look after the terms.</p>;
  const changed = !cur || cur.body !== body.trim() || cur.title !== title.trim();

  async function publish() {
    setBusy(true); setMsg(null);
    let r: Response;
    try {
      r = await fetch("/api/admin/terms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, body }) });
    } catch {
      setBusy(false); setConfirming(false);
      return setMsg({ ok: false, text: "Couldn't reach the Hub. Check your connection and try again." });
    }
    const d = await r.json().catch(() => ({}));
    setBusy(false); setConfirming(false);
    if (!r.ok) return setMsg({ ok: false, text: d.error ?? "That didn't work" });
    setData(d);
    setMsg({ ok: true, text: `Version ${d.versions[0].version} published. Everyone else will be asked to agree at their next visit.` });
  }

  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Terms and conditions</h1>
        <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Everyone agrees to these: new users when they accept their invite, everyone else at their next visit. Publishing a change makes a new version, and everyone is asked to agree again.</p>
      </div>

      <div className="rounded-xl border p-6 space-y-4" style={card}>
        <div className="flex justify-between gap-2 flex-wrap items-baseline">
          <h2 className="font-semibold text-white">{cur ? `Current: version ${cur.version}` : "Not published yet"}</h2>
          {cur && <span className="text-sm" style={{ color: "var(--psg-muted)" }}>{cur.agreed} of {data.activeUsers} people have agreed · published {when(cur.publishedAt)}{cur.publishedBy ? ` by ${cur.publishedBy}` : ""}</span>}
        </div>
        <label className="block text-xs font-medium" style={{ color: "var(--psg-muted)" }} htmlFor="t-title">Title</label>
        <input id="t-title" className={inp} style={inpStyle} maxLength={120} value={title} onChange={e => setTitle(e.target.value)} />
        <div className="flex justify-between items-end gap-2">
          <label className="block text-xs font-medium" style={{ color: "var(--psg-muted)" }} htmlFor="t-body">Wording</label>
          <button type="button" className="text-xs underline" style={{ color: "var(--psg-muted)" }} onClick={() => setPreview(!preview)} aria-pressed={preview}>{preview ? "Edit" : "Preview"}</button>
        </div>
        {preview
          ? <div className="rounded border p-4 text-white" style={inpStyle}><TermsText body={body} /></div>
          : <textarea id="t-body" className={inp} style={{ ...inpStyle, minHeight: 360, fontFamily: "inherit" }} value={body} onChange={e => setBody(e.target.value)} placeholder="Paste the terms and conditions here." />}
        <p className="text-xs" style={{ color: "var(--psg-muted)" }}>Paste plain text. A blank line starts a new paragraph; start a line with &quot;# &quot; or &quot;## &quot; for a heading, or &quot;- &quot; for a bullet.</p>
        {msg && <p className={`text-sm ${msg.ok ? "text-green-400" : "text-red-400"}`}>{msg.text}</p>}
        {!confirming ? (
          <button type="button" disabled={!changed || body.trim().length < 20} onClick={() => setConfirming(true)} className="text-white px-4 py-2 rounded text-sm font-medium disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)" }}>
            {cur ? "Publish as a new version" : "Publish"}
          </button>
        ) : (
          <div className="rounded border p-4 space-y-3" style={{ borderColor: "rgba(250,204,21,0.5)", backgroundColor: "rgba(250,204,21,0.08)" }}>
            <p className="text-sm text-white m-0">Everyone using the Hub ({data.activeUsers - 1} other {data.activeUsers - 1 === 1 ? "person" : "people"}) will have to agree to {cur ? "the new version" : "these terms"} before they can carry on. Publish?</p>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={publish} className="text-white px-4 py-2 rounded text-sm font-medium disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Publishing…" : "Yes, publish"}</button>
              <button type="button" onClick={() => setConfirming(false)} className="px-4 py-2 rounded text-sm border text-white" style={{ borderColor: "rgba(255,255,255,0.3)" }}>Cancel</button>
            </div>
          </div>
        )}
        <p className="text-xs" style={{ color: "var(--psg-muted)" }}>Anyone can read the current version at <a className="underline" href="/terms" target="_blank" rel="noreferrer">/terms</a>.</p>
      </div>

      {data.versions.length > 0 && (
        <div className="rounded-xl border p-6 space-y-3" style={card}>
          <h2 className="font-semibold text-white">Versions</h2>
          <ul className="space-y-2">
            {data.versions.map(v => (
              <li key={v.id} className="text-sm text-white">
                <button type="button" className="text-left" onClick={() => setOpen(open === v.id ? null : v.id)} aria-expanded={open === v.id}>
                  {open === v.id ? "▾" : "▸"} Version {v.version} · {when(v.publishedAt)}{v.publishedBy ? ` · ${v.publishedBy}` : ""} · <span style={{ color: "var(--psg-muted)" }}>{v.agreed} agreed</span>
                </button>
                {open === v.id && <div className="mt-2 rounded border p-4" style={inpStyle}><TermsText body={v.body} /></div>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
