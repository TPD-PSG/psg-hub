"use client";
// Marketing › Email › PSG Apps newsletter (mailing list stage 6, 19 Dec 2026). The Hub drafts it on the 1st from the
// apps' release notes (or "Coming soon" from their roadmaps); here it's checked, changed and approved, and it goes out
// as soon as it's approved. Each person gets the intro and only their apps' parts.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { card, inp, inpStyle, muted } from "./marketingTypes";

type Part = { brandId: number; title: string; body: string; from: string };
type Issue = { id: number; month: string; monthLabel: string; subject: string; intro: string; parts: Part[]; status: string; approvedAt: string | null; sentAt: string | null; recipients: number; sentCount: number; failedCount: number; reach: number; html: string };
type Data = { issues: Issue[]; approves: boolean; senderSet: boolean; senderEnv: string; lastMonth: string };

const send = (url: string, method: string, body?: unknown) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const STATUS: Record<string, { label: string; color: string }> = {
  draft: { label: "Draft: check it, then approve", color: "var(--psg-muted)" },
  approved: { label: "Approved: going out within 5 minutes", color: "#60a5fa" },
  sending: { label: "Sending", color: "#f59e0b" },
  sent: { label: "Sent", color: "#10b981" },
  cancelled: { label: "Cancelled", color: "#ef4444" },
};
const FROM: Record<string, string> = { releases: "from its release notes", roadmap: "from its roadmap", typed: "typed here" };
const btn = "px-3 py-1.5 text-white font-medium disabled:opacity-50";
const blue = { backgroundColor: "var(--psg-blue)" };
const grey = { backgroundColor: "var(--psg-card-border)" };

export default function AppsNewsletterPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [hidden, setHidden] = useState(false);
  const [editing, setEditing] = useState<{ id: number; subject: string; intro: string; parts: Part[] } | null>(null);
  const [preview, setPreview] = useState<Issue | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/marketing/apps-newsletter");
    if (r.status === 404) { setHidden(true); return; }
    if (r.ok) setData(await r.json());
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

  if (hidden) return null;
  if (!data) return <p className="text-sm" style={muted}>Loading the PSG Apps newsletter…</p>;
  const hasLast = data.issues.some(i => i.month === data.lastMonth);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    if (await call(send(`/api/marketing/apps-newsletter/${editing.id}`, "PUT", editing), "Couldn't save it")) setEditing(null);
  }
  async function approve(i: Issue) {
    if (!(await confirmDialog(`Approve "${i.subject}"? It goes out within 5 minutes to ${i.reach} ${i.reach === 1 ? "person" : "people"}, each getting only their apps' parts.`))) return;
    await call(send(`/api/marketing/apps-newsletter/${i.id}`, "PATCH", { action: "approve" }), "Couldn't approve it");
  }

  return (
    <section id="apps-newsletter" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">PSG Apps newsletter</h2>
          <p style={muted}>Drafted by the Hub on the 1st of each month from the apps&apos; release notes, or &ldquo;Coming soon&rdquo; from their roadmaps. It goes out as soon as it&apos;s approved, and each person only gets the parts for their apps.</p>
        </div>
        {!hasLast && <button disabled={busy} onClick={() => call(send("/api/marketing/apps-newsletter", "POST", { month: data.lastMonth }), "Couldn't draft it")} className={btn} style={blue}>Draft last month&apos;s now</button>}
      </div>
      {!data.senderSet && (
        <p role="status" className="border px-3 py-2" style={{ ...card, borderLeft: "3px solid #f59e0b" }}>
          It can&apos;t go out yet: the news@production-solutions.app mailbox isn&apos;t set up in the Hub ({data.senderEnv}). Drafts and tests still work.
        </p>
      )}
      {!data.issues.length && <p style={muted}>No issues yet. The first one is drafted on the 1st of next month.</p>}

      {data.issues.map(i => (
        <div key={i.id} className="border p-4 space-y-3" style={card}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-white font-medium">{i.subject}</p>
              <p style={muted}>{i.monthLabel} · <span style={{ color: STATUS[i.status]?.color }}>{STATUS[i.status]?.label ?? i.status}</span>
                {" · "}{["draft", "approved"].includes(i.status) ? `would go to ${i.reach}` : `${i.sentCount} of ${i.recipients} sent${i.failedCount ? `, ${i.failedCount} not sent` : ""}`}</p>
              <p className="mt-1" style={muted}>{i.parts.map(p => `${p.title} (${FROM[p.from] ?? p.from})`).join(" · ")}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => setPreview(preview?.id === i.id ? null : i)} className={btn} style={grey}>{preview?.id === i.id ? "Hide" : "See it"}</button>
              {["draft", "approved"].includes(i.status) && <button disabled={busy} onClick={() => setEditing({ id: i.id, subject: i.subject, intro: i.intro, parts: i.parts })} className={btn} style={grey}>Change</button>}
              <button disabled={busy} onClick={async () => { const x = await call(send(`/api/marketing/apps-newsletter/${i.id}`, "PATCH", { action: "test" }), "Couldn't send the test"); if (x) await alertDialog(`Test sent to ${x.to}, with every app's part.`); }} className={btn} style={grey}>Send me a test</button>
              {i.status === "draft" && data.approves && <button disabled={busy || !data.senderSet} title={data.senderSet ? undefined : "The news@ mailbox isn't set up yet"} onClick={() => approve(i)} className={btn} style={blue}>Approve and send</button>}
              {["approved", "sending"].includes(i.status) && data.approves && <button disabled={busy} onClick={async () => { if (await confirmDialog("Stop it? Anyone not sent yet won't get it.")) await call(send(`/api/marketing/apps-newsletter/${i.id}`, "PATCH", { action: "cancel" }), "Couldn't stop it"); }} className={btn} style={{ backgroundColor: "#ef4444" }}>Stop</button>}
              {i.status === "draft" && <button disabled={busy} onClick={async () => { if (await confirmDialog("Delete this draft?")) await call(send(`/api/marketing/apps-newsletter/${i.id}`, "DELETE"), "Couldn't delete it"); }} className={btn} style={grey}>Delete</button>}
            </div>
          </div>

          {editing?.id === i.id && (
            <form onSubmit={save} className="space-y-3">
              <label className="block"><span className="block text-xs mb-1" style={muted}>Subject</span>
                <input className={inp} style={inpStyle} value={editing.subject} onChange={e => setEditing({ ...editing, subject: e.target.value })} required maxLength={150} /></label>
              <label className="block"><span className="block text-xs mb-1" style={muted}>Opening words (everyone gets these)</span>
                <textarea className={inp} style={inpStyle} rows={3} value={editing.intro} onChange={e => setEditing({ ...editing, intro: e.target.value })} required /></label>
              {editing.parts.map((p, n) => (
                <div key={p.brandId} className="border p-3 space-y-2" style={card}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white font-medium">{p.title} <span className="font-normal" style={muted}>· only people with {p.title} ticked get this</span></span>
                    <button type="button" onClick={() => setEditing({ ...editing, parts: editing.parts.filter((_, k) => k !== n) })} className="text-xs underline" style={muted}>Take this part out</button>
                  </div>
                  <textarea aria-label={`${p.title} part`} className={inp} style={inpStyle} rows={5} value={p.body} onChange={e => setEditing({ ...editing, parts: editing.parts.map((q, k) => (k === n ? { ...q, body: e.target.value, from: "typed" } : q)) })} />
                </div>
              ))}
              <p className="text-xs" style={muted}>Simple marks: &ldquo;- &rdquo; starts a list line, **bold**, [words](https://link). Saving an approved issue puts it back to draft.</p>
              <div className="flex gap-2">
                <button disabled={busy} className={btn} style={blue}>Save</button>
                <button type="button" onClick={() => setEditing(null)} className={btn} style={grey}>Cancel</button>
              </div>
            </form>
          )}

          {preview?.id === i.id && (
            <div className="bg-white p-2 overflow-auto" style={{ maxHeight: 600 }}>
              <p className="text-xs text-gray-600 mb-2">As someone with every app ticked sees it. Others get only their apps&apos; parts.</p>
              <iframe title={`Preview of ${i.subject}`} srcDoc={`<!doctype html><html><body style="margin:0;background:#fff">${i.html}</body></html>`} sandbox="" className="w-full" style={{ height: 520, border: 0 }} />
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
