"use client";
// Marketing › Approvals (stage 1d, 6 Dec 2026, mockup 02): the week's batch as cards, all ticked.
// Untick anything to change, add a note, and press Approve & schedule: ticked posts are scheduled
// for their set time and unticked ones go back to the bot with the note. Only a brand's approvers
// can tick its posts; others see them greyed.
// Reject (19 Dec 2026): any one post can be rejected on its own card. Say what you want instead and
// the bot redrafts it there and then (it comes back into the batch to approve), or just drop it.
import { useCallback, useEffect, useMemo, useState } from "react";
import { channelLabel } from "@/lib/marketingCore";
import { SOURCE_LABEL } from "@/lib/marketingBotCore";
import { card, eyebrow, inp, inpStyle, muted, type Post } from "./marketingTypes";

type BatchRow = { id: number; weekStart: string; label: string; counts: Record<string, number>; approvedAt: string | null };
type Detail = { id: number; weekStart: string; label: string; approvedAt: string | null; approvedBy: { name: string } | null; posts: Post[]; approves: Record<number, boolean> };

const dayTime = (s: string | null) => (s ? new Date(s).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }) : "No time");

export default function ApprovalsTab({ initialBatch }: { initialBatch: number | null }) {
  const [list, setList] = useState<BatchRow[] | null>(null);
  const [batchId, setBatchId] = useState<number | null>(initialBatch);
  const [d, setD] = useState<Detail | null>(null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [brand, setBrand] = useState<number | "all">("all");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // Rejecting one post: which card is open, the note, and each card's result
  const [rejecting, setRejecting] = useState<number | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [rejectBusy, setRejectBusy] = useState<number | null>(null);
  const [cardMsg, setCardMsg] = useState<Record<number, { ok: boolean; text: string }>>({});

  useEffect(() => {
    fetch("/api/marketing/batches").then(r => (r.ok ? r.json() : null)).then(x => {
      const rows: BatchRow[] = x?.batches ?? [];
      setList(rows);
      // Open the week with posts waiting, else the newest
      setBatchId(cur => cur ?? (rows.find(b => (b.counts.in_batch ?? 0) > 0) ?? rows[0])?.id ?? null);
    }).catch(() => setList([]));
  }, []);

  // keepUnticked: posts the approver had already unticked stay unticked after a reload
  const load = useCallback(async (id: number, keepUnticked?: Set<number>) => {
    const r = await fetch(`/api/marketing/batches/${id}`);
    if (!r.ok) { setD(null); return; }
    const x: Detail = await r.json();
    setD(x);
    setTicked(new Set(x.posts.filter(p => p.status === "in_batch" && p.brandId != null && x.approves[p.brandId] && !keepUnticked?.has(p.id)).map(p => p.id)));
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- load the chosen week
  useEffect(() => { if (batchId) load(batchId); }, [batchId, load]);

  const brands = useMemo(() => {
    const seen = new Map<number, { id: number; name: string }>();
    for (const p of d?.posts ?? []) if (p.brand) seen.set(p.brand.id, { id: p.brand.id, name: p.brand.name });
    return [...seen.values()];
  }, [d]);
  const shown = (d?.posts ?? []).filter(p => brand === "all" || p.brandId === brand);
  const mine = (d?.posts ?? []).filter(p => p.status === "in_batch" && p.brandId != null && d!.approves[p.brandId]);
  const unticked = mine.filter(p => !ticked.has(p.id));

  const decide = async (approveTicked: boolean) => {
    if (!d) return;
    setMsg(null);
    if (unticked.length && !note.trim()) { setMsg({ ok: false, text: "Add a note so the bot knows what to change in the unticked posts." }); return; }
    setBusy(true);
    const body = { approve: approveTicked ? mine.filter(p => ticked.has(p.id)).map(p => p.id) : [], sendBack: unticked.map(p => p.id), note };
    const r = await fetch(`/api/marketing/batches/${d.id}/approve`, { method: "POST", body: JSON.stringify(body) });
    const x = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: x.error ?? "Couldn't save" }); return; }
    const done = [x.approved ? `${x.approved} scheduled` : null, x.briefs ? `${x.briefs} website brief${x.briefs === 1 ? "" : "s"} made` : null].filter(Boolean);
    // The unticked ones are redrafted straight away from the note, all at once (19 Dec 2026)
    const back = body.sendBack;
    if (back.length) {
      setBusy(true);
      setMsg({ ok: true, text: [...done, `the bot is redrafting ${back.length} post${back.length === 1 ? "" : "s"} now…`].join(", ") });
      load(d.id);
      const res = await Promise.all(back.map(id => fetch(`/api/marketing/${id}/reject`, { method: "POST", body: JSON.stringify({ note, redraft: true }) }).then(r => r.ok).catch(() => false)));
      setBusy(false);
      const good = res.filter(Boolean).length;
      done.push(`${good} redrafted${good ? ": check them and tick to approve" : ""}`);
      if (good < back.length) done.push(`${back.length - good} couldn't be redrafted now and will be in the weekly run`);
      setMsg({ ok: good === back.length, text: done.join(", ") + "." });
    } else setMsg({ ok: true, text: done.join(", ") + "." });
    setNote("");
    load(d.id);
  };

  const reject = async (p: Post, redraft: boolean) => {
    if (!d) return;
    if (redraft && !rejectNote.trim()) { setCardMsg(c => ({ ...c, [p.id]: { ok: false, text: "Say what you want instead first." } })); return; }
    setRejectBusy(p.id);
    setCardMsg(c => { const n = { ...c }; delete n[p.id]; return n; });
    const r = await fetch(`/api/marketing/${p.id}/reject`, { method: "POST", body: JSON.stringify({ note: rejectNote, redraft }) });
    const x = await r.json().catch(() => ({}));
    setRejectBusy(null);
    if (r.ok) { setRejecting(null); setRejectNote(""); }
    setCardMsg(c => ({ ...c, [p.id]: r.ok
      ? { ok: true, text: redraft ? "Redrafted: check the new version, then tick it to approve." : "Rejected. It won't go out." }
      : { ok: false, text: x.error ?? "Couldn't reject it" } }));
    // Keep the approver's other unticks; the redrafted post comes back ticked
    const keep = new Set(mine.filter(q => !ticked.has(q.id) && q.id !== p.id).map(q => q.id));
    load(d.id, keep);
  };

  if (list && !list.length) {
    return <div className="border p-8 text-center text-sm" style={{ ...card, ...muted }}>No batches yet. The bot makes the first one on Thursday night, or an admin can press &ldquo;Draft next week now&rdquo; on the Overview.</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className={eyebrow} style={muted}>Batch approval</div>
          <h2 className="text-2xl font-bold text-white mt-1">{d ? `Week of ${new Date(`${d.weekStart}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}` : "…"}</h2>
          <p className="text-sm mt-1" style={muted}>
            {d?.approvedAt ? `Approved${d.approvedBy ? ` by ${d.approvedBy.name}` : ""}.` : "Drafted by the marketing bot from Hub activity · untick anything you want changed"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          {list && list.length > 1 && (
            <select value={batchId ?? ""} onChange={e => setBatchId(Number(e.target.value))} className="rounded px-3 py-2 text-sm text-white border" style={inpStyle} aria-label="Week">
              {list.map(b => <option key={b.id} value={b.id}>{b.label}{b.counts.in_batch ? ` · ${b.counts.in_batch} waiting` : ""}</option>)}
            </select>
          )}
          {brands.length > 1 && [{ id: "all" as const, name: "All brands" }, ...brands].map(b => (
            <button key={b.id} onClick={() => setBrand(b.id)} className="text-sm px-3 py-2 border" style={{ borderColor: "var(--psg-card-border)", backgroundColor: brand === b.id ? "var(--psg-blue)" : "transparent", color: brand === b.id ? "#fff" : "var(--psg-muted)" }}>{b.name}</button>
          ))}
        </div>
      </div>

      {d && shown.length === 0 && <div className="border p-8 text-center text-sm" style={{ ...card, ...muted }}>No posts in this batch.</div>}

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {shown.map(p => {
          const waiting = p.status === "in_batch";
          const can = waiting && p.brandId != null && !!d!.approves[p.brandId];
          const on = ticked.has(p.id);
          const canReject = p.brandId != null && !!d!.approves[p.brandId] && ["in_batch", "scheduled", "approved", "failed"].includes(p.status);
          const open = rejecting === p.id;
          const cm = cardMsg[p.id];
          const pic = p.assets?.find(a => a.asset.fileMime.startsWith("image/"))?.asset;
          return (
            <div key={p.id} className="border flex flex-col" style={{ ...card, borderColor: on ? "#e5e7eb" : "var(--psg-card-border)", opacity: waiting ? 1 : 0.6 }}>
              <div className="relative h-32 flex items-center justify-center text-xs" style={{ backgroundColor: "rgba(37,99,235,0.35)", color: "#dbeafe" }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a stored file served by the Hub */}
                {pic ? <img src={`/api/marketing/assets/${pic.id}/file`} alt={pic.title} className="w-full h-full object-cover" /> : <span>{(p.assets?.length ?? 0) ? p.assets![0].asset.title : "No picture"}</span>}
                {can && (
                  <input type="checkbox" checked={on} aria-label={`Approve ${p.title}`} className="absolute top-3 right-3 w-5 h-5"
                    onChange={e => setTicked(prev => { const n = new Set(prev); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} />
                )}
              </div>
              <div className="p-4 flex-1 space-y-2">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-white">{channelLabel(p.channel)} · {p.brand?.name ?? "No brand"}</span>
                  <span style={muted}>{dayTime(p.scheduledAt)}</span>
                </div>
                <p className="text-sm text-white whitespace-pre-wrap break-words line-clamp-6">{p.caption}</p>
                {p.sourceLabel && <p className="text-xs" style={muted}>From: {SOURCE_LABEL[p.sourceType ?? ""] ?? "Hub"} · {p.sourceLabel}</p>}
                {p.notes && <p className="text-xs" style={{ color: "#fcd34d" }}>{p.notes}</p>}
                {!waiting && !cm && <p className="text-xs" style={muted}>{p.status === "scheduled" ? "Scheduled" : p.status === "sent_back" ? "Sent back to the bot" : p.status === "cancelled" ? "Rejected" : p.status}</p>}
                {waiting && !can && <p className="text-xs" style={muted}>Waiting for {p.brand?.name ?? "its"} approver</p>}
                {cm && <p className="text-xs" style={{ color: cm.ok ? "#86efac" : "#fca5a5" }}>{cm.text}</p>}
              </div>
              {canReject && (
                <div className="px-4 pb-4 space-y-2">
                  {!open ? (
                    <button disabled={rejectBusy != null} onClick={() => { setRejecting(p.id); setRejectNote(""); }} className="text-xs px-3 py-1.5 border disabled:opacity-50" style={{ borderColor: "rgba(252,165,165,0.6)", color: "#fca5a5" }}>Reject</button>
                  ) : (
                    <>
                      <textarea value={rejectNote} onChange={e => setRejectNote(e.target.value)} rows={3} autoFocus className={`${inp} w-full`} style={inpStyle}
                        placeholder="What do you want instead? e.g. 'Make it about the get-in at the Lyceum, shorter, and thank the crew'" aria-label={`What you want instead of ${p.title}`} />
                      <div className="flex flex-wrap gap-2">
                        <button disabled={rejectBusy != null} onClick={() => reject(p, true)} className="text-xs px-3 py-1.5 font-semibold bg-white disabled:opacity-50" style={{ color: "#0b1437" }}>{rejectBusy === p.id ? "Redrafting…" : "Reject & redraft now"}</button>
                        <button disabled={rejectBusy != null} onClick={() => reject(p, false)} className="text-xs px-3 py-1.5 border disabled:opacity-50" style={{ borderColor: "rgba(252,165,165,0.6)", color: "#fca5a5" }}>Just reject it</button>
                        <button disabled={rejectBusy != null} onClick={() => setRejecting(null)} className="text-xs px-3 py-1.5" style={muted}>Keep it</button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {mine.length > 0 && (
        <div className="sticky bottom-0 z-30 border" style={{ backgroundColor: "var(--psg-blue)", borderColor: "rgba(255,255,255,0.2)" }}>
          <div className="px-4 py-3 flex flex-wrap items-center gap-3">
            <div className="text-sm text-white"><b>{ticked.size} of {mine.length}</b> selected · each goes out at its set time</div>
            {unticked.length > 0 && <input value={note} onChange={e => { setNote(e.target.value); if (msg && !msg.ok) setMsg(null); }} className={`${inp} flex-1 min-w-[12rem]`} style={inpStyle} placeholder="What do you want instead? The bot redrafts the unticked posts straight away" aria-label="What you want instead of the unticked posts" />}
            <div className="flex flex-wrap gap-2 ml-auto">
              {unticked.length > 0 && <button disabled={busy} onClick={() => decide(false)} className="text-sm px-4 py-2 border text-white" style={{ borderColor: "rgba(255,255,255,0.6)" }}>{busy ? "Redrafting…" : "Redraft unticked now"}</button>}
              <button disabled={busy || ticked.size === 0} onClick={() => decide(true)} className="text-sm px-4 py-2 font-semibold bg-white disabled:opacity-50" style={{ color: "#0b1437" }}>Approve &amp; schedule {ticked.size}</button>
            </div>
          </div>
          {msg && <div className="px-4 pb-2 text-xs" style={{ color: msg.ok ? "#bbf7d0" : "#fecaca" }}>{msg.text}</div>}
        </div>
      )}
      {msg && mine.length === 0 && <p className="text-sm" style={{ color: msg.ok ? "#86efac" : "#fca5a5" }}>{msg.text}</p>}
    </div>
  );
}
