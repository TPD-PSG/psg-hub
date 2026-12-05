"use client";

// A meeting poll's results (Dec 2026): who said what for each time (must-attend people first), the
// totals with ★ on the best time, and the voting link to copy. Hub people vote right here. The
// organiser picks the time, turns the link off, cancels or deletes.
import { useState, useSyncExternalStore } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { ANSWER_LABEL, WHERE_LABEL, lengthText, slotText, type Answer, type WhereKind } from "@/lib/meetingPollsCore";

type Person = { key: string; name: string; userId: number | null; inviteeId: number | null; must: boolean; voted: boolean; answers: Record<number, Answer> };
type Score = { slotId: number; yes: number; maybe: number; no: number; mustMissing: number; rank: number };
export type Results = {
  poll: { id: number; code: string; title: string; lengthMins: number; whereKind: WhereKind; whereText: string | null; note: string | null; closesAt: string | null; ifNeedBe: boolean; showVotes: boolean; linkOn: boolean; status: string; confirmedSlotId: number | null; createdAt: string; owner: { id: number; name: string }; production: { id: number; name: string } | null };
  slots: { id: number; startAt: string }[]; scores: Score[]; bestSlotId: number | null; people: Person[];
  votedCount: number; invitedCount: number;
  me: { canRun: boolean; canVote: boolean; myAnswers: Record<number, Answer> };
  voting: { open: boolean; why: string | null };
};

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const CELL: Record<Answer, [string, string, string]> = { yes: ["rgba(52,211,153,0.22)", "#6ee7b7", "✓"], maybe: ["rgba(251,191,36,0.2)", "#fcd34d", "(✓)"], no: ["rgba(248,113,113,0.18)", "#fca5a5", "✕"] };
const btn = "text-sm px-3 py-1.5 rounded text-white disabled:opacity-40";
const line = { border: "1px solid var(--psg-card-border)" };
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

export default function PollResults({ initial }: { initial: Results }) {
  const router = useRouter();
  const justMade = useSearchParams().get("new") === "1";
  const [r, setR] = useState(initial);
  const [mine, setMine] = useState<Record<number, Answer>>(initial.me.myAnswers);
  const [voting, setVoting] = useState(initial.me.canVote && initial.voting.open && Object.keys(initial.me.myAnswers).length === 0 && !initial.me.canRun);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const p = r.poll;
  const origin = useSyncExternalStore(() => () => {}, () => window.location.origin, () => "");
  const link = `${origin}/p/${p.code}`;
  const score = (id: number) => r.scores.find(s => s.slotId === id)!;
  const chosen = r.slots.find(s => s.id === p.confirmedSlotId);
  const best = r.slots.find(s => s.id === r.bestSlotId);
  const answers: Answer[] = p.ifNeedBe ? ["yes", "maybe", "no"] : ["yes", "no"];

  async function call(url: string, method: string, body?: unknown) {
    setBusy(true);
    const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { await alertDialog(j.error ?? "That didn't work. Try again."); return null; }
    return j;
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { await alertDialog(`Copy this link: ${link}`); }
  }
  async function sendVote() {
    const j = await call(`/api/meeting-polls/${p.id}/vote`, "POST", { answers: mine });
    if (j) { setR(j); setVoting(false); }
  }
  async function change(body: Record<string, unknown>, ask?: string) {
    if (ask && !(await confirmDialog(ask))) return;
    const j = await call(`/api/meeting-polls/${p.id}`, "PATCH", body);
    if (j) setR(j);
  }
  async function remove() {
    if (!(await confirmDialog("Delete this poll, its votes and its link? This can't be undone.", { confirmLabel: "Delete", danger: true }))) return;
    if (await call(`/api/meeting-polls/${p.id}`, "DELETE")) router.push("/meeting-polls");
  }

  const statusLine = p.status === "confirmed" && chosen ? `Time chosen: ${slotText(chosen.startAt, p.lengthMins)}`
    : p.status === "cancelled" ? "This poll was cancelled"
    : best ? `Best time so far: ${slotText(best.startAt, p.lengthMins)}` : "No one has voted yet";
  const bestNote = best && p.status === "open" ? (() => { const s = score(best.id); return `${s.yes} yes${s.maybe ? `, ${s.maybe} if need be` : ""}${s.mustMissing ? ` · ${s.mustMissing} must-attend can't make it` : r.people.some(x => x.must) ? " · every must-attend person can come" : ""}`; })() : null;

  return (
    <div className="space-y-4 max-w-6xl">
      <div>
        <Link href="/meeting-polls" className="text-xs hover:underline" style={muted}>← Meeting polls</Link>
        <h1 className="text-2xl font-bold text-white mt-1">{p.title}</h1>
        <p className="text-sm mt-1" style={muted}>
          {lengthText(p.lengthMins)} · {WHERE_LABEL[p.whereKind]}{p.whereText ? ` (${p.whereText})` : ""}
          {p.production && <> · <Link className="hover:underline" href={`/productions/${p.production.id}`}>{p.production.name}</Link></>}
          {" "}· run by {p.owner.name}
          {p.closesAt && p.status === "open" && <> · voting closes {new Date(p.closesAt).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}</>}
        </p>
        {p.note && <p className="text-sm text-white mt-2 whitespace-pre-wrap">{p.note}</p>}
      </div>

      {justMade && r.me.canRun && <div role="status" className="rounded-lg px-4 py-3 text-sm" style={{ backgroundColor: "rgba(52,211,153,0.15)", color: "#6ee7b7" }}>Poll made. Copy the voting link below and send it to anyone outside the Hub. Hub people you invited have been told.</div>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-4 min-w-0">
          <div role="status" className="rounded-xl border px-4 py-3" style={{ ...card, ...(p.status === "confirmed" ? { borderColor: "rgba(52,211,153,0.6)" } : best ? { borderColor: "rgba(251,191,36,0.5)" } : {}) }}>
            <div className="text-[11px] uppercase tracking-wider" style={muted}>{p.status === "confirmed" ? "Chosen" : "Best time"}</div>
            <div className="text-lg font-bold text-white">{p.status === "open" && best ? "★ " : ""}{statusLine}</div>
            {bestNote && <div className="text-xs mt-0.5" style={muted}>{bestNote}</div>}
            {!r.voting.open && r.voting.why && p.status === "open" && <div className="text-xs mt-0.5" style={muted}>{r.voting.why}</div>}
          </div>

          <div className="rounded-xl border overflow-x-auto" style={card}>
            <table className="text-sm w-full" aria-label="Who can come when">
              <thead>
                <tr>
                  <th className="text-left px-3 py-2 text-[11px] uppercase tracking-wider font-semibold sticky left-0" style={{ ...muted, backgroundColor: "var(--psg-card-bg)" }}>{r.votedCount} voted{r.invitedCount ? ` · ${r.invitedCount} invited` : ""}</th>
                  {r.slots.map(s => { const isBest = s.id === r.bestSlotId && p.status === "open", isChosen = s.id === p.confirmedSlotId; return (
                    <th key={s.id} className="px-2 py-2 text-center font-semibold whitespace-nowrap" style={{ color: isChosen || isBest ? "#fff" : "var(--psg-muted)", backgroundColor: isChosen ? "rgba(52,211,153,0.15)" : isBest ? "rgba(251,191,36,0.1)" : undefined }}>
                      <div className="text-xs">{isBest ? "★ " : isChosen ? "✓ " : ""}{dayOf(s.startAt)}</div><div className="text-sm text-white">{timeOf(s.startAt)}</div>
                    </th>); })}
                </tr>
              </thead>
              <tbody>
                {r.people.map(x => (
                  <tr key={x.key} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <th scope="row" className="text-left px-3 py-2 font-semibold text-white whitespace-nowrap sticky left-0" style={{ backgroundColor: "var(--psg-card-bg)" }}>
                      {x.name}{x.must && <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded" style={{ backgroundColor: "rgba(251,191,36,0.2)", color: "#fcd34d" }}>MUST</span>}
                      {!x.voted && <span className="ml-1.5 text-xs font-normal" style={muted}>not voted</span>}
                    </th>
                    {r.slots.map(s => { const a = x.answers[s.id]; return (
                      <td key={s.id} className="px-1 py-1 text-center">
                        {a ? <span className="block rounded py-1.5 text-xs font-bold" style={{ backgroundColor: CELL[a][0], color: CELL[a][1] }} title={ANSWER_LABEL[a]}>{CELL[a][2]}<span className="sr-only"> {ANSWER_LABEL[a]}</span></span> : <span style={muted} aria-label="No answer">·</span>}
                      </td>); })}
                  </tr>
                ))}
                {r.people.length === 0 && <tr><td colSpan={r.slots.length + 1} className="px-3 py-4 text-sm" style={muted}>No one invited or voted yet. Share the link.</td></tr>}
                <tr className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <th scope="row" className="text-left px-3 py-2 text-[11px] uppercase tracking-wider font-semibold sticky left-0" style={{ ...muted, backgroundColor: "var(--psg-card-bg)" }}>Yes{p.ifNeedBe ? " (+ if need be)" : ""}</th>
                  {r.slots.map(s => { const sc = score(s.id); return <td key={s.id} className="px-2 py-2 text-center text-white font-bold">{sc.yes}{sc.maybe ? <span className="font-normal" style={muted}> +{sc.maybe}</span> : ""}</td>; })}
                </tr>
                {r.me.canRun && p.status !== "cancelled" && (
                  <tr>
                    <th scope="row" className="sticky left-0" style={{ backgroundColor: "var(--psg-card-bg)" }} />
                    {r.slots.map(s => <td key={s.id} className="px-1 pb-2 text-center">
                      {s.id === p.confirmedSlotId ? <span className="text-xs" style={{ color: "#6ee7b7" }}>Chosen</span>
                        : <button type="button" disabled={busy} onClick={() => change({ action: "confirm", slotId: s.id }, `Pick ${slotText(s.startAt, p.lengthMins)}? Voting closes and Hub people invited are told.`)} className="text-xs px-2 py-1 rounded text-white disabled:opacity-40" style={line}>Pick</button>}
                    </td>)}
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {r.me.canVote && r.voting.open && (
            <div className="rounded-xl border p-4 space-y-3" style={card}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-white">Your answers</h2>
                {!voting && <button type="button" onClick={() => setVoting(true)} className={btn} style={line}>{Object.keys(r.me.myAnswers).length ? "Change my answers" : "Vote"}</button>}
              </div>
              {voting && (
                <>
                  <ul className="space-y-2">
                    {r.slots.map(s => (
                      <li key={s.id} className="flex flex-wrap items-center gap-2">
                        <span className="text-sm text-white flex-1 min-w-[180px]">{slotText(s.startAt, p.lengthMins)}</span>
                        <div className="flex gap-1" role="radiogroup" aria-label={slotText(s.startAt, p.lengthMins)}>
                          {answers.map(a => <button key={a} type="button" role="radio" aria-checked={mine[s.id] === a} onClick={() => setMine({ ...mine, [s.id]: a })}
                            className="text-xs px-2.5 py-1 rounded-full font-semibold" style={mine[s.id] === a ? { backgroundColor: CELL[a][0], color: CELL[a][1], outline: `1px solid ${CELL[a][1]}` } : { ...muted, ...line }}>{ANSWER_LABEL[a]}</button>)}
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <button type="button" disabled={busy || !Object.keys(mine).length} onClick={sendVote} className="text-sm font-semibold px-3 py-1.5 rounded disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)", color: "#fff" }}>Save my answers</button>
                    <button type="button" onClick={() => { setVoting(false); setMine(r.me.myAnswers); }} className={btn} style={line}>Cancel</button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <aside className="space-y-4">
          {r.me.canRun && (
            <div className="rounded-xl border p-4 space-y-2" style={card}>
              <h2 className="text-sm font-bold text-white">Voting link</h2>
              <p className="text-xs" style={muted}>Anyone with it can vote, no login. It shows only this poll.</p>
              <input readOnly value={link} aria-label="Voting link" onFocus={e => e.currentTarget.select()} className="w-full text-xs rounded px-2 py-1.5 text-white" style={{ ...line, backgroundColor: "rgba(255,255,255,0.04)" }} />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={copy} disabled={!p.linkOn} className="text-sm font-semibold px-3 py-1.5 rounded disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)", color: "#fff" }}>{copied ? "Copied" : "Copy link"}</button>
                <button type="button" disabled={busy} onClick={() => change({ linkOn: !p.linkOn })} className={btn} style={line}>{p.linkOn ? "Turn link off" : "Turn link on"}</button>
              </div>
              {!p.linkOn && <p className="text-xs" style={{ color: "#fca5a5" }}>The link is off: no one can open it.</p>}
            </div>
          )}
          {r.me.canRun && (
            <div className="rounded-xl border p-4 space-y-2" style={card}>
              <h2 className="text-sm font-bold text-white">Poll</h2>
              <div className="flex flex-wrap gap-2">
                {p.status === "open" && best && <button type="button" disabled={busy} onClick={() => change({ action: "confirm", slotId: best.id }, `Pick ${slotText(best.startAt, p.lengthMins)}? Voting closes and Hub people invited are told.`)} className="text-sm font-semibold px-3 py-1.5 rounded" style={{ backgroundColor: "rgba(52,211,153,0.2)", color: "#6ee7b7" }}>Pick the best time</button>}
                {p.status !== "open" && <button type="button" disabled={busy} onClick={() => change({ action: "reopen" })} className={btn} style={line}>Reopen voting</button>}
                {p.status === "open" && <button type="button" disabled={busy} onClick={() => change({ action: "cancel" }, "Cancel this poll? Voting stops; you can reopen it.")} className={btn} style={line}>Cancel poll</button>}
                <button type="button" disabled={busy} onClick={remove} className="text-sm px-3 py-1.5 rounded" style={{ border: "1px solid rgba(248,113,113,0.5)", color: "#fca5a5" }}>Delete</button>
              </div>
              <p className="text-xs" style={muted}>Polls and votes are deleted 90 days after the last time offered.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
