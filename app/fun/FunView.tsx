"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import UserAvatar from "@/components/UserAvatar";
import { confirmDialog, alertDialog } from "@/components/Dialogs";
import { fmtMonthYear as fmtMonth, fmtDay as fmtDate } from "@/lib/format";

type MediaRef = { id: number; name: string; mime: string };
type Author = { id: number; name: string; avatarUrl?: string | null };
export type Submission = { id: number; title: string; story: string; monthYear: string; approved: boolean; author: Author; media: MediaRef[]; createdAt: string; entity?: { id: number; name: string; shortName: string | null; slug: string | null; color: string | null } | null };
export type Roundup = { id: number; monthYear: string; sentAt: string; submissions: Submission[] };


function MediaTile({ m }: { m: MediaRef }) {
  const isVideo = m.mime.startsWith("video/");
  const src = `/api/fun/media/${m.id}`;
  if (isVideo) {
    return (
      <video src={src} controls className="rounded-lg object-cover" style={{ maxHeight: 320, maxWidth: "100%" }} />
    );
  }
  return (
    <a href={src} target="_blank" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={m.name} className="rounded-lg object-cover cursor-pointer hover:opacity-90 transition-opacity" style={{ maxHeight: 320, maxWidth: "100%" }} />
    </a>
  );
}

function SubmissionCard({ sub, canDelete, onDelete, onApprove, onReject, isAdmin }: {
  sub: Submission;
  canDelete?: boolean;
  onDelete?: (id: number) => void;
  onApprove?: (id: number) => void;
  onReject?: (id: number) => void;
  isAdmin?: boolean;
}) {
  return (
    <div className="rounded-xl border p-5 space-y-3" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: sub.approved && isAdmin ? "#16a34a44" : "var(--psg-card-border)" }}>
      <div className="flex items-start gap-3">
        <UserAvatar name={sub.author.name} avatarUrl={sub.author.avatarUrl} size={36} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-white text-sm">{sub.author.name}</span>
            <span className="text-xs" style={{ color: "var(--psg-muted)" }}>{fmtDate(sub.createdAt)}</span>
            {isAdmin && sub.approved && <span className="text-xs px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: "#16a34a22", color: "#4ade80" }}>✓ Approved</span>}
          </div>
          <h3 className="text-base font-bold text-white mt-0.5">{sub.title}</h3>
          {sub.entity && <span className="inline-block mt-1 text-[10px] font-bold uppercase tracking-widest px-1.5 py-0.5" style={{ backgroundColor: "#1f2226", color: "#fff", borderBottom: `2px solid ${sub.entity.color ?? "#c49a6c"}` }}>From {sub.entity.shortName ?? sub.entity.name}</span>}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isAdmin && !sub.approved && onApprove && (
            <button onClick={() => onApprove(sub.id)} className="text-xs px-2.5 py-1 rounded font-medium transition-opacity hover:opacity-90" style={{ backgroundColor: "#16a34a", color: "white" }}>Approve</button>
          )}
          {isAdmin && sub.approved && onApprove && (
            <button onClick={() => onApprove(sub.id)} className="text-xs px-2.5 py-1 rounded font-medium transition-opacity hover:opacity-70" style={{ backgroundColor: "#16a34a22", color: "#4ade80" }}>✓ Approved</button>
          )}
          {isAdmin && onReject && (
            <button onClick={() => onReject(sub.id)} className="text-xs px-2 py-1 rounded opacity-40 hover:opacity-100 transition-opacity" style={{ color: "#f87171" }}>Delete</button>
          )}
          {!isAdmin && canDelete && onDelete && (
            <button onClick={() => onDelete(sub.id)} className="text-xs px-2 py-1 rounded opacity-50 hover:opacity-100 transition-opacity" style={{ color: "var(--psg-muted)" }}>✕</button>
          )}
        </div>
      </div>
      {sub.story ? <p className="text-sm leading-relaxed" style={{ color: "var(--psg-muted)", whiteSpace: "pre-wrap" }}>{sub.story}</p> : null}
      {sub.media.length > 0 && (
        <div className="flex flex-wrap gap-3 pt-1">
          {sub.media.map(m => <MediaTile key={m.id} m={m} />)}
        </div>
      )}
    </div>
  );
}

export type FunInitial = { pending: Submission[]; roundups: Roundup[] } | null;

// Submissions and roundups arrive with the page (loaded on the server by page.tsx)
export default function FunView({ initial }: { initial: FunInitial }) {
  const { data: session } = useSession();
  const role = (session?.user as { id?: string; role?: string; permissions?: string | null } | undefined)?.role ?? "member";
  const userId = (session?.user as { id?: string; role?: string; permissions?: string | null } | undefined)?.id ? Number((session!.user as { id?: string }).id) : null;

  const [pending, setPending] = useState<Submission[]>(initial?.pending ?? []);
  const [roundups, setRoundups] = useState<Roundup[]>(initial?.roundups ?? []);
  // The most recent roundup starts open
  const [openRoundups, setOpenRoundups] = useState<Set<number>>(new Set(initial?.roundups?.[0] ? [initial.roundups[0].id] : []));
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [story, setStory] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [sending, setSending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const now = new Date();
  const currentMonthYear = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!initial) load(); }, []);

  async function load() {
    const data = await fetch("/api/fun/submissions").then(r => r.json());
    if (data.pending) setPending(data.pending);
    if (data.roundups) {
      setRoundups(data.roundups);
      // Auto-open the most recent roundup
      if (data.roundups.length > 0) setOpenRoundups(new Set([data.roundups[0].id]));
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const tooBig = files.find(f => f.size > 150 * 1024 * 1024);
    if (tooBig) { alertDialog(`"${tooBig.name}" is too large (${Math.round(tooBig.size / 1024 / 1024)}MB). Maximum file size is 150MB.`); return; }
    setSubmitting(true);
    const fd = new FormData();
    fd.append("title", title.trim());
    fd.append("story", story.trim());
    files.forEach(f => fd.append("media", f));
    let res: Response;
    try {
      res = await fetch("/api/fun/submissions", { method: "POST", body: fd });
    } catch {
      setSubmitting(false);
      return void alertDialog("Couldn't reach the Hub. Check your connection and try again.");
    }
    if (!res.ok) { const data = await res.json().catch(() => ({})); alertDialog(data.error ?? "Something went wrong"); setSubmitting(false); return; }
    setTitle(""); setStory(""); setFiles([]); setShowForm(false);
    setSubmitting(false);
    await load();
  }

  async function deleteSub(id: number) {
    if (!await confirmDialog("Remove your submission?")) return;
    await fetch(`/api/fun/submissions/${id}`, { method: "DELETE" });
    await load();
  }

  async function approveSub(id: number) {
    const sub = pending.find(s => s.id === id);
    const nowApproved = !sub?.approved;
    await fetch(`/api/fun/submissions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approved: nowApproved }),
    });
    await load();
  }

  async function rejectSub(id: number) {
    if (!await confirmDialog("Delete this submission? This cannot be undone.")) return;
    await fetch(`/api/fun/submissions/${id}`, { method: "DELETE" });
    await load();
  }

  async function sendRoundup() {
    if (!await confirmDialog(`Send the ${fmtMonth(currentMonthYear)} roundup to everyone? This can't be undone.`)) return;
    setSending(true);
    let res: Response, data: { error?: string };
    try {
      res = await fetch("/api/fun/roundup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthYear: currentMonthYear }),
      });
      data = await res.json();
    } catch {
      alertDialog("Couldn't reach the Hub. Check your connection and try again.");
      return;
    } finally {
      setSending(false);
    }
    if (!res.ok) { alertDialog(data.error ?? "Something went wrong"); return; }
    await load();
  }

  function toggleRoundup(id: number) {
    setOpenRoundups(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  const inp = "w-full rounded-lg px-3 py-2.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
  const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 space-y-8">

      {/* ── Header ── */}
      <div className="text-center space-y-2 pb-2">
        <div className="text-4xl mb-2">🎭</div>
        <h1 className="text-2xl font-bold text-white">This is not a place of entertainment.</h1>
        <p className="text-sm" style={{ color: "var(--psg-muted)" }}>
          Collected here each month — the moments, mishaps, and mayhem that make working at PSG exactly what it is.
          <br />Submissions are revealed in the monthly roundup.
        </p>
      </div>

      {/* ── Submit button / form ── */}
      {!showForm ? (
        <button
          onClick={() => setShowForm(true)}
          className="w-full py-3 rounded-xl font-semibold text-white text-sm transition-opacity hover:opacity-90"
          style={{ background: "linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%)" }}
        >
          + Add something funny
        </button>
      ) : (
        <form onSubmit={submit} className="rounded-xl border p-5 space-y-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
          <div className="flex items-center justify-between mb-1">
            <h2 className="font-semibold text-white">Your story</h2>
            <button type="button" onClick={() => { setShowForm(false); setTitle(""); setStory(""); setFiles([]); }} style={{ color: "var(--psg-muted)" }} className="text-xl leading-none">×</button>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Headline *</label>
            <input required className={inp} style={inpStyle} placeholder="Give it a title…" value={title} onChange={e => setTitle(e.target.value)} />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>The story</label>
            <textarea rows={5} className={inp} style={inpStyle} placeholder="Tell us what happened… (optional)" value={story} onChange={e => setStory(e.target.value)} />
          </div>

          {/* Media upload */}
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Photos / Videos (optional)</label>
            <div
              className="border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors"
              style={{ borderColor: "var(--psg-card-border)" }}
              onClick={() => fileRef.current?.click()}
              onDragOver={e => { e.preventDefault(); (e.currentTarget as HTMLElement).style.borderColor = "var(--psg-blue)"; (e.currentTarget as HTMLElement).style.backgroundColor = "rgba(59,130,246,0.06)"; }}
              onDragLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = "var(--psg-card-border)"; (e.currentTarget as HTMLElement).style.backgroundColor = ""; }}
              onDrop={e => { e.preventDefault(); (e.currentTarget as HTMLElement).style.borderColor = "var(--psg-card-border)"; (e.currentTarget as HTMLElement).style.backgroundColor = ""; const dropped = Array.from(e.dataTransfer.files); setFiles(f => [...f, ...dropped]); }}
            >
              <p className="text-xs" style={{ color: "var(--psg-muted)" }}>Drop files here or click to upload</p>
            </div>
            <input ref={fileRef} type="file" multiple accept="image/*,video/*" className="hidden" onChange={e => { const sel = Array.from(e.target.files ?? []); setFiles(f => [...f, ...sel]); e.target.value = ""; }} />
            {files.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {files.map((f, i) => (
                  <span key={i} className="flex items-center gap-1 text-xs px-2 py-1 rounded-full border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
                    {f.name}
                    <button type="button" onClick={() => setFiles(ff => ff.filter((_, j) => j !== i))} className="ml-1 hover:text-white">✕</button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-2 justify-end pt-1">
            <button type="button" onClick={() => { setShowForm(false); setTitle(""); setStory(""); setFiles([]); }} className="px-4 py-2 rounded text-sm" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.08)" }}>Cancel</button>
            <button type="submit" disabled={submitting} className="px-5 py-2 rounded text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)", opacity: submitting ? 0.7 : 1 }}>
              {submitting ? "Submitting…" : "Submit"}
            </button>
          </div>
        </form>
      )}

      {/* ── My pending submissions ── */}
      {pending.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--psg-muted)" }}>{role === "admin" ? "All pending submissions" : "Your pending submissions"} — {fmtMonth(currentMonthYear)}</p>
          <p className="text-xs" style={{ color: "var(--psg-muted)" }}>These will appear in the {fmtMonth(currentMonthYear)} roundup.</p>
          {pending.map(sub => (
            <SubmissionCard
              key={sub.id}
              sub={sub}
              isAdmin={role === "admin"}
              onApprove={role === "admin" ? approveSub : undefined}
              onReject={role === "admin" ? rejectSub : undefined}
              canDelete={sub.author.id === userId}
              onDelete={deleteSub}
            />
          ))}
        </div>
      )}

      {/* ── Admin: send roundup ── */}
      {role === "admin" && (() => {
        const approvedCount = pending.filter(s => s.approved).length;
        const totalCount = pending.length;
        return (
          <div className="rounded-xl border p-4 flex items-center justify-between gap-4" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.03)" }}>
            <div>
              <p className="text-sm font-semibold text-white">Send {fmtMonth(currentMonthYear)} Roundup</p>
              <p className="text-xs mt-0.5" style={{ color: "var(--psg-muted)" }}>
                {totalCount === 0
                  ? "No submissions yet."
                  : approvedCount === 0
                  ? `${totalCount} submission${totalCount === 1 ? "" : "s"} pending approval.`
                  : `${approvedCount} of ${totalCount} approved and ready to send.`}
              </p>
            </div>
            <button
              onClick={sendRoundup}
              disabled={sending || approvedCount === 0}
              className="px-4 py-2 rounded text-sm font-medium text-white shrink-0 transition-opacity"
              style={{ backgroundColor: approvedCount === 0 ? "rgba(255,255,255,0.1)" : "#16a34a", color: approvedCount === 0 ? "var(--psg-muted)" : "white", opacity: sending ? 0.7 : 1 }}
            >
              {sending ? "Sending…" : "🎉 Send Roundup"}
            </button>
          </div>
        );
      })()}

      {/* ── Past roundups ── */}
      {roundups.length > 0 && (
        <div className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--psg-muted)" }}>Past Roundups</p>
          {roundups.map(r => (
            <div key={r.id} className="rounded-xl border overflow-hidden" style={{ borderColor: "var(--psg-card-border)" }}>
              <button
                onClick={() => toggleRoundup(r.id)}
                className="w-full flex items-center justify-between px-5 py-4 text-left transition-colors hover:bg-white/5"
                style={{ backgroundColor: "var(--psg-card-bg)" }}
              >
                <div>
                  <span className="text-base font-bold text-white">{fmtMonth(r.monthYear)} Roundup 🎉</span>
                  <span className="ml-3 text-xs" style={{ color: "var(--psg-muted)" }}>{r.submissions.length} {r.submissions.length === 1 ? "story" : "stories"}</span>
                </div>
                <span className="text-lg" style={{ color: "var(--psg-muted)" }}>{openRoundups.has(r.id) ? "▾" : "▸"}</span>
              </button>

              {openRoundups.has(r.id) && (
                <div className="px-5 pb-5 space-y-4" style={{ backgroundColor: "var(--psg-card-bg)" }}>
                  <div className="border-t pt-4" style={{ borderColor: "var(--psg-card-border)" }} />
                  {r.submissions.map(sub => (
                    <SubmissionCard key={sub.id} sub={sub} />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {roundups.length === 0 && pending.length === 0 && (
        <div className="text-center py-12 rounded-xl border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
          <p className="text-3xl mb-3">🌵</p>
          <p className="text-sm">Nothing yet — be the first to add something.</p>
        </div>
      )}
    </div>
  );
}
