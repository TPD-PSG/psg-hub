"use client";
// Marketing › Email, Google & reviews: review requests (stage 3c, 6 Dec 2026). When a job is complete,
// a hire is returned or a production closes, the Hub drafts a thank-you asking the client contact for
// a Google review. The brand's approver checks the words and presses Send; nothing goes without them.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { ASK_AGAIN_DAYS, requestStatus, sourceLabel } from "@/lib/marketingReviewRequestCore";
import { card, inp, inpStyle, muted } from "./marketingTypes";

type Brand = { id: number; name: string; color: string | null; reviewLink: string | null; accountsFrom: string | null; link: string | null; approves: boolean };
type Req = { id: number; brandId: number; source: string; title: string; contactName: string | null; email: string | null; subject: string; body: string; status: string; reason: string | null; sentAt: string | null; lastError: string | null; createdAt: string; sentBy: { name: string } | null };
type Data = { admin: boolean; brands: Brand[]; requests: Req[]; counts: Record<string, number> };

const send = (url: string, method: string, body?: unknown) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

export default function ReviewRequestsPanel() {
  const [d, setD] = useState<Data | null>(null);
  const [status, setStatus] = useState("draft");
  const [editing, setEditing] = useState<{ id: number; subject: string; body: string } | null>(null);
  const [preview, setPreview] = useState<{ id: number; html: string } | null>(null);
  const [linkFor, setLinkFor] = useState<{ brandId: number; link: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/marketing/review-requests?status=${status}`);
    if (r.ok) setD(await r.json());
  }, [status]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server, and again when the filter changes
  useEffect(() => { load(); }, [load]);

  async function call(p: Promise<Response>, fail: string): Promise<Record<string, unknown> | null> {
    setBusy(true);
    const r = await p;
    setBusy(false);
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(x.error ?? fail); await load(); return null; }
    await load();
    return x;
  }
  async function act(q: Req, action: "send" | "skip" | "reopen") {
    if (action === "send" && !(await confirmDialog(`Send this to ${q.contactName ?? q.email} (${q.email})? They're only ever asked once in ${ASK_AGAIN_DAYS} days.`))) return;
    await call(send(`/api/marketing/review-requests/${q.id}`, "PATCH", { action }), "Couldn't do that");
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (editing && (await call(send(`/api/marketing/review-requests/${editing.id}`, "PUT", editing), "Couldn't save it"))) setEditing(null);
  }
  async function showPreview(q: Req) {
    if (preview?.id === q.id) { setPreview(null); return; }
    const r = await fetch(`/api/marketing/review-requests/${q.id}`);
    if (r.ok) setPreview({ id: q.id, html: (await r.json()).html });
  }
  async function lookNow() {
    const x = await call(send("/api/marketing/review-requests", "POST"), "Couldn't look");
    if (x) await alertDialog(`${x.drafted} new request${x.drafted === 1 ? "" : "s"} to check${x.skipped ? `, ${x.skipped} that can't be sent (no email address, unsubscribed, or asked lately)` : ""}.`);
  }
  async function saveLink(e: React.FormEvent) {
    e.preventDefault();
    if (linkFor && (await call(send("/api/marketing/review-requests/link", "PUT", linkFor), "Couldn't save the link"))) setLinkFor(null);
  }

  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const own = d.brands.filter(b => !b.accountsFrom);

  return (
    <section className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Review requests</h2>
          <p style={muted}>When a job is complete, a hire is returned or a production closes, a thank-you asking for a Google review is drafted to the client contact. The brand&apos;s approver checks it and presses Send. Nobody is asked twice in {ASK_AGAIN_DAYS} days, nor anyone who has unsubscribed, and never with an offer or for a number of stars.</p>
        </div>
        {d.admin && <button disabled={busy} onClick={lookNow} className="text-blue-400 hover:text-blue-300 disabled:opacity-50 shrink-0">Look now</button>}
      </div>

      <div className="flex flex-wrap gap-3">
        {own.map(b => (
          <div key={b.id} className="border px-3 py-2 space-y-1" style={{ ...card, borderLeft: `3px solid ${b.color ?? "#34a853"}` }}>
            <div className="text-white font-medium">{b.name}</div>
            <div className="text-xs" style={muted}>{b.link ? <>Review link: <span className="text-white break-all">{b.link}</span></> : <span className="text-amber-400">No Google review link yet: requests can&apos;t be sent</span>}</div>
            {d.admin && (linkFor?.brandId === b.id ? (
              <form onSubmit={saveLink} className="flex gap-2 items-center">
                <input className={inp} style={{ ...inpStyle, minWidth: 260 }} value={linkFor.link} onChange={e => setLinkFor({ ...linkFor, link: e.target.value })} placeholder="https://g.page/r/…/review" />
                <button disabled={busy} className="text-xs text-blue-400">Save</button>
                <button type="button" onClick={() => setLinkFor(null)} className="text-xs" style={muted}>Cancel</button>
              </form>
            ) : (
              <button onClick={() => setLinkFor({ brandId: b.id, link: b.reviewLink ?? "" })} className="text-xs text-blue-400 hover:text-blue-300">{b.reviewLink ? "Change the link" : "Add the link"}</button>
            ))}
          </div>
        ))}
      </div>
      {d.admin && <p className="text-xs" style={muted}>The link is on the brand&apos;s Google Business Profile: Ask for reviews › copy the link. Once the brand&apos;s Google location is chosen above, its link is used if none is typed here.</p>}

      <label className="block max-w-xs"><span className="block text-xs mb-1" style={muted}>Showing</span>
        <select className={inp} style={inpStyle} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="draft">Waiting to send ({(d.counts.draft ?? 0) + (d.counts.failed ?? 0)})</option>
          <option value="sent">Sent ({d.counts.sent ?? 0})</option>
          <option value="skipped">Not sent ({d.counts.skipped ?? 0})</option>
          <option value="all">All</option>
        </select></label>

      {d.requests.length === 0 ? <p style={muted}>Nothing here.</p> : (
        <div className="space-y-3">
          {d.requests.map(q => {
            const b = d.brands.find(x => x.id === q.brandId);
            const st = requestStatus(q.status);
            const open = q.status === "draft" || q.status === "failed";
            return (
              <div key={q.id} className="border p-4 space-y-2" style={card}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div><span className="text-white font-medium">{q.title}</span> <span className="text-xs" style={muted}>· {sourceLabel(q.source)} · {b?.name} · {day(q.createdAt)}</span></div>
                  <span className="text-xs" style={{ color: st.color }}>{st.label}{q.sentAt ? ` ${day(q.sentAt)}${q.sentBy ? ` by ${q.sentBy.name}` : ""}` : ""}</span>
                </div>
                <div className="text-xs" style={muted}>To: {q.email ? <span className="text-white">{q.contactName ? `${q.contactName} · ` : ""}{q.email}</span> : "no email address"}{q.reason ? ` · ${q.reason}` : ""}</div>
                {q.lastError && <p className="text-xs text-red-400">{q.lastError}</p>}
                {editing?.id === q.id ? (
                  <form onSubmit={save} className="space-y-2">
                    <input className={inp} style={inpStyle} value={editing.subject} onChange={e => setEditing({ ...editing, subject: e.target.value })} required />
                    <textarea rows={9} className={inp} style={inpStyle} value={editing.body} onChange={e => setEditing({ ...editing, body: e.target.value })} required />
                    <div className="flex gap-3"><button disabled={busy} className="px-3 py-1 text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button><button type="button" onClick={() => setEditing(null)} className="text-xs" style={muted}>Cancel</button></div>
                  </form>
                ) : (
                  <div className="text-xs" style={muted}><span className="text-white">{q.subject}</span> · {q.body.split("\n").find(l => l.trim() && !/^hi\b/i.test(l))?.slice(0, 120)}…</div>
                )}
                <div className="flex flex-wrap gap-3 text-xs">
                  <button onClick={() => showPreview(q)} className="text-blue-400 hover:text-blue-300">{preview?.id === q.id ? "Hide" : "Preview"}</button>
                  {open && editing?.id !== q.id && <button onClick={() => setEditing({ id: q.id, subject: q.subject, body: q.body })} className="text-blue-400 hover:text-blue-300">Change the words</button>}
                  {open && b?.approves && <button disabled={busy || !b.link || !q.email} onClick={() => act(q, "send")} className="text-emerald-400 hover:text-emerald-300 disabled:opacity-40">{q.status === "failed" ? "Try again" : "Send"}</button>}
                  {open && <button disabled={busy} onClick={() => act(q, "skip")} className="hover:text-white disabled:opacity-40" style={muted}>Don&apos;t send</button>}
                  {q.status === "skipped" && q.email && <button disabled={busy} onClick={() => act(q, "reopen")} className="text-blue-400 hover:text-blue-300">Send after all</button>}
                </div>
                {preview?.id === q.id && <iframe title="Review request preview" sandbox="" srcDoc={`<!doctype html><html><body style="margin:0;background:#fff">${preview.html}</body></html>`} className="w-full bg-white" style={{ height: 420, border: 0 }} />}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
