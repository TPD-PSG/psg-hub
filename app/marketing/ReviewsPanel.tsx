"use client";
// Marketing › Email, Google & reviews: Google Business Profile (stage 3b, 6 Dec 2026). Each brand's
// Google location (admins choose it), its stars, and its reviews. A reply is written here or drafted
// by the bot, and goes on Google only when the brand's approver approves it. Posts on the "Google"
// channel go out from Posts like any other channel once their batch is approved.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { REPLY_MAX, reviewStatus } from "@/lib/marketingGbpCore";
import { card, inp, inpStyle, muted } from "./marketingTypes";

type Brand = { id: number; name: string; color: string | null; accountsFromId: number | null; gbpLocation: string | null; gbpTitle: string | null; gbpReviewUrl: string | null; gbpLastRunAt: string | null; gbpLastError: string | null; figures: { count: number; average: number | null; waiting: number }; approves: boolean };
type Review = { id: number; brandId: number; reviewer: string; rating: number; comment: string | null; reviewedAt: string; theirReply: string | null; replyDraft: string | null; draftedBy: string | null; status: string; approvedAt: string | null; repliedAt: string | null; lastError: string | null; approvedBy: { name: string } | null };
type Loc = { name: string; title: string; reviewUrl: string | null; address: string | null };
type Data = { admin: boolean; aiReady: boolean; google: { ready: boolean; connected: boolean; gbpAllowed: boolean }; brands: Brand[]; reviews: Review[]; locations: Loc[] };

const send = (url: string, method: string, body?: unknown) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const stars = (n: number) => `${"★".repeat(n)}${"☆".repeat(Math.max(0, 5 - n))}`;

export default function ReviewsPanel() {
  const [d, setD] = useState<Data | null>(null);
  const [filter, setFilter] = useState({ status: "open", brandId: "" });
  const [text, setText] = useState<Record<number, string>>({});
  const [choosing, setChoosing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const sp = new URLSearchParams({ status: filter.status, ...(filter.brandId ? { brandId: filter.brandId } : {}) });
    const r = await fetch(`/api/marketing/reviews?${sp}`);
    if (r.ok) setD(await r.json());
  }, [filter]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server, and again when the filter changes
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
  const act = async (rv: Review, action: string, extra: Record<string, unknown> = {}) => {
    if (action === "approve" && !(await confirmDialog(`Put this reply on Google, under ${rv.reviewer}'s review? It's public as soon as it's there.`))) return;
    const x = await call(send(`/api/marketing/reviews/${rv.id}`, "PATCH", { action, ...extra }), "Couldn't do that");
    if (x) setText(t => { const n = { ...t }; delete n[rv.id]; return n; });
    if (x?.note) await alertDialog(`Approved, but it isn't on Google yet: ${x.note}`);
  };
  async function findLocations() {
    const x = await call(send("/api/marketing/reviews/settings", "POST"), "Couldn't reach Google");
    if (x) await alertDialog(`Google found ${(x.locations as Loc[]).length} location${(x.locations as Loc[]).length === 1 ? "" : "s"}.`);
  }
  async function choose(brandId: number, location: string) {
    if (await call(send("/api/marketing/reviews/settings", "PUT", { brandId, location }), "Couldn't save it")) setChoosing(null);
  }
  async function checkNow() {
    const x = await call(send("/api/marketing/reviews/run", "POST"), "Couldn't reach Google");
    if (x) await alertDialog(`Checked ${x.brands} brand${x.brands === 1 ? "" : "s"}: ${x.added} new review${x.added === 1 ? "" : "s"}.${(x.failed as string[])?.length ? ` Problems: ${(x.failed as string[]).join("; ")}` : ""}`);
  }

  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const g = d.google;
  const line = !g.ready ? "Google isn't set up yet: it needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Railway."
    : !g.connected ? "Google isn't connected: an admin connects it on the SEO tab (tick Business Profile when Google asks)."
    : !g.gbpAllowed ? "Google is connected without Business Profile access: connect again on the SEO tab and tick it."
    : "Google Business Profile connected. New reviews are read every hour.";
  const own = d.brands.filter(b => !b.accountsFromId);

  return (
    <section className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Google Business Profile</h2>
          <p style={muted}>{line} Posts for Google are made on Posts and go out when their batch is approved. Replies to reviews go on Google only when the brand&apos;s approver approves them. Reviews are only ever asked for, never written for anyone.</p>
        </div>
        {d.admin && g.connected && g.gbpAllowed && (
          <div className="flex gap-3">
            <button disabled={busy} onClick={findLocations} className="text-blue-400 hover:text-blue-300 disabled:opacity-50">Find locations</button>
            <button disabled={busy} onClick={checkNow} className="text-blue-400 hover:text-blue-300 disabled:opacity-50">Check reviews now</button>
          </div>
        )}
      </div>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {own.map(b => (
          <div key={b.id} className="border p-4 space-y-2" style={{ ...card, borderTop: `3px solid ${b.color ?? "#34a853"}` }}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold text-white">{b.name}</span>
              <span className="text-xs" style={muted}>{b.gbpTitle ?? "No Google location"}</span>
            </div>
            {b.gbpLocation && (
              <p className="text-xs" style={muted}>
                {b.figures.average != null ? <span className="text-amber-300">{stars(Math.round(b.figures.average))} {b.figures.average}</span> : "No reviews yet"}
                {b.figures.count ? ` from ${b.figures.count}` : ""}
                {b.figures.waiting ? <span className="text-amber-400"> · {b.figures.waiting} waiting for a reply</span> : ""}
              </p>
            )}
            {b.gbpReviewUrl && <p className="text-xs" style={muted}>Review link (for review requests): <span className="text-white break-all select-all">{b.gbpReviewUrl}</span></p>}
            {b.gbpLastError && <p className="text-xs text-red-400">{b.gbpLastError}</p>}
            {d.admin && (choosing === b.id ? (
              <div className="space-y-2 pt-2 border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                {d.locations.length ? (
                  <select className={inp} style={inpStyle} defaultValue={b.gbpLocation ?? ""} onChange={e => choose(b.id, e.target.value)} disabled={busy}>
                    <option value="">— none —</option>
                    {d.locations.map(l => <option key={l.name} value={l.name}>{l.title}{l.address ? ` · ${l.address}` : ""}</option>)}
                  </select>
                ) : <p className="text-xs" style={muted}>Press Find locations first.</p>}
                <button onClick={() => setChoosing(null)} className="text-xs" style={muted}>Close</button>
              </div>
            ) : (
              <button onClick={() => setChoosing(b.id)} className="text-xs text-blue-400 hover:text-blue-300">Choose its Google location</button>
            ))}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-3 items-end">
        <label className="block"><span className="block text-xs mb-1" style={muted}>Showing</span>
          <select className={inp} style={inpStyle} value={filter.status} onChange={e => setFilter({ ...filter, status: e.target.value })}>
            <option value="open">Waiting for a reply</option>
            <option value="replied">Replied</option>
            <option value="skipped">No reply needed</option>
            <option value="all">All</option>
          </select></label>
        <label className="block"><span className="block text-xs mb-1" style={muted}>Brand</span>
          <select className={inp} style={inpStyle} value={filter.brandId} onChange={e => setFilter({ ...filter, brandId: e.target.value })}>
            <option value="">All brands</option>
            {own.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select></label>
      </div>

      {d.reviews.length === 0 ? <p style={muted}>No reviews here.</p> : (
        <div className="space-y-3">
          {d.reviews.map(rv => {
            const st = reviewStatus(rv.status);
            const b = d.brands.find(x => x.id === rv.brandId);
            const editable = ["new", "draft", "failed", "skipped"].includes(rv.status);
            const value = text[rv.id] ?? rv.replyDraft ?? "";
            const changed = text[rv.id] !== undefined && text[rv.id] !== (rv.replyDraft ?? "");
            return (
              <div key={rv.id} className="border p-4 space-y-2" style={card}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div><span className="text-amber-300">{stars(rv.rating)}</span> <span className="text-white font-medium">{rv.reviewer}</span> <span className="text-xs" style={muted}>· {b?.name} · {day(rv.reviewedAt)}</span></div>
                  <span className="text-xs" style={{ color: st.color }}>{st.label}{rv.repliedAt ? ` ${day(rv.repliedAt)}` : ""}</span>
                </div>
                <p className="text-white whitespace-pre-wrap">{rv.comment ?? <span style={muted}>Stars only, no words.</span>}</p>
                {rv.status === "replied" && rv.theirReply && <p className="text-xs border-l-2 pl-3 whitespace-pre-wrap" style={{ ...muted, borderColor: "#34a853" }}>Our reply: {rv.theirReply}</p>}
                {rv.lastError && <p className="text-xs text-red-400">{rv.lastError}</p>}
                {editable && rv.status !== "skipped" && (
                  <div className="space-y-2">
                    <textarea rows={3} className={inp} style={inpStyle} value={value} maxLength={REPLY_MAX} onChange={e => setText(t => ({ ...t, [rv.id]: e.target.value }))} placeholder="Write the reply, or ask the bot for a draft" />
                    <div className="flex flex-wrap gap-3 text-xs items-center">
                      {rv.draftedBy === "bot" && !changed && <span style={muted}>Drafted by the bot: check it before approving.</span>}
                      <button disabled={busy || !value.trim() || !changed} onClick={() => act(rv, "save", { reply: value })} className="text-blue-400 hover:text-blue-300 disabled:opacity-40">Save reply</button>
                      {d.aiReady && <button disabled={busy} onClick={() => act(rv, "draft")} className="text-blue-400 hover:text-blue-300 disabled:opacity-40">{rv.replyDraft ? "Redraft with the bot" : "Draft with the bot"}</button>}
                      {b?.approves && rv.status === "draft" && !changed && <button disabled={busy} onClick={() => act(rv, "approve")} className="text-emerald-400 hover:text-emerald-300 disabled:opacity-40">Approve and put on Google</button>}
                      {b?.approves && rv.status === "failed" && !changed && <button disabled={busy} onClick={() => act(rv, "retry")} className="text-emerald-400 hover:text-emerald-300 disabled:opacity-40">Try again</button>}
                      <button disabled={busy} onClick={() => act(rv, "skip")} className="hover:text-white disabled:opacity-40" style={muted}>No reply needed</button>
                    </div>
                  </div>
                )}
                {rv.status === "skipped" && <button disabled={busy} onClick={() => act(rv, "reopen")} className="text-xs text-blue-400 hover:text-blue-300">Reply after all</button>}
                {rv.status === "approved" && <p className="text-xs" style={muted}>Approved by {rv.approvedBy?.name ?? "the approver"}: going on Google.</p>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
