"use client";

// What someone sees from a meeting poll link (Dec 2026): the meeting, each time with Yes / If need be
// / No, their name, and "Send my answers". Made for a phone. Their browser keeps a random key (no
// cookies) so they can come back and change their answers; nothing about other voters but names and
// answers is ever sent, and only if the organiser allows it.
import { useCallback, useEffect, useState } from "react";
import { ANSWER_LABEL, WHERE_LABEL, lengthText, slotText, type Answer, type WhereKind } from "@/lib/meetingPollsCore";

type Slot = { id: number; startAt: string; yes?: number; maybe?: number; no?: number };
type View = { title: string; organiser: string; production: string | null; showLogo?: boolean; lengthMins: number; whereKind: WhereKind; whereText: string | null; note: string | null; closesAt: string | null;
  ifNeedBe: boolean; showVotes: boolean; status: string; confirmedSlotId: number | null; slots: Slot[]; others: { name: string; answers: Record<number, Answer> }[]; voterCount: number;
  mine: { name: string; answers: Record<number, Answer> } | null; voting: { open: boolean; why: string | null } };

const page: React.CSSProperties = { minHeight: "100vh", background: "#f4f5f7", color: "#1a1d21", fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", padding: "24px max(16px, env(safe-area-inset-left, 0px)) 40px" };
const cardS: React.CSSProperties = { background: "#fff", border: "1px solid #dfe2e7", borderRadius: 12, padding: 20, maxWidth: 520, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 };
const MUTED = "#5f626a";
const ON: Record<Answer, React.CSSProperties> = { yes: { background: "#dcfce7", color: "#14532d", borderColor: "#16a34a" }, maybe: { background: "#fef3c7", color: "#78350f", borderColor: "#d97706" }, no: { background: "#fee2e2", color: "#7f1d1d", borderColor: "#dc2626" } };
const KEY = "psg-poll-voter";

function voterKey(): string {
  try {
    let k = localStorage.getItem(KEY);
    if (!k || !/^[A-Za-z0-9_-]{16,64}$/.test(k)) {
      const b = new Uint8Array(18); crypto.getRandomValues(b);
      k = btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      localStorage.setItem(KEY, k);
    }
    return k;
  } catch {
    const b = new Uint8Array(18); crypto.getRandomValues(b);
    return Array.from(b, x => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
  }
}

function Broken({ text }: { text: string }) {
  return (
    <main style={{ ...page, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ ...cardS, textAlign: "center" }}><h1 style={{ fontSize: 20, margin: 0 }}>This link isn&apos;t working</h1><p style={{ color: MUTED, margin: 0 }}>{text}</p></div>
    </main>
  );
}

export default function VotePage({ code }: { code: string | null }) {
  const [key, setKey] = useState<string | null>(null);
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [sendErr, setSendErr] = useState<string | null>(null);

  const load = useCallback(async (k: string) => {
    const r = await fetch(`/api/p/${code}?voter=${encodeURIComponent(k)}`, { cache: "no-store" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { setErr(j.error ?? "Check you have the whole link, or ask whoever sent it."); return; }
    setV(j);
    if (j.mine) { setName(j.mine.name); setAnswers(j.mine.answers); }
  }, [code]);

  useEffect(() => {
    if (!code) return;
    const k = voterKey();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the key lives in this browser only, so it's read after load
    setKey(k);
    void load(k);
  }, [code, load]);

  if (!code) return <Broken text="Check you have the whole link, or ask whoever sent it." />;
  if (err) return <Broken text={err} />;
  if (!v || !key) return <main style={page}><div style={cardS}><p style={{ margin: 0, color: MUTED }}>Loading…</p></div></main>;

  const opts: Answer[] = v.ifNeedBe ? ["yes", "maybe", "no"] : ["yes", "no"];
  const chosen = v.slots.find(s => s.id === v.confirmedSlotId);
  const answered = Object.keys(answers).length;

  async function send() {
    if (!name.trim()) { setSendErr("Type your name so the organiser knows who you are."); return; }
    if (!answered) { setSendErr("Answer at least one time."); return; }
    setBusy(true); setSendErr(null); setSaved(false);
    const r = await fetch(`/api/p/${code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voter: key, name, answers }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r || !r.ok) { setSendErr(j.error ?? "That didn't send. Try again."); return; }
    setV(j); setSaved(true);
  }

  const details: [string, string | null][] = [["Organiser", v.organiser], ["For", v.production], ["How long", lengthText(v.lengthMins)], ["Where", `${WHERE_LABEL[v.whereKind] ?? v.whereKind}${v.whereText ? ` · ${v.whereText}` : ""}`],
    ["Voting closes", v.closesAt && v.voting.open ? new Date(v.closesAt).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }) : null]];

  return (
    <main style={page}>
      <div style={cardS}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 40 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- small fixed logos on a public page */}
          <img src="/psg-logo.png" alt="Production Solutions Group" style={{ height: 36, width: "auto" }} />
          {/* eslint-disable-next-line @next/next/no-img-element -- the show's own logo, served for this poll only */}
          {v.showLogo && <img src={`/api/p/${code}/logo`} alt={v.production ?? "Show logo"} style={{ maxHeight: 56, maxWidth: "45%", width: "auto", objectFit: "contain" }} />}
        </div>
        <div style={{ fontSize: 12, letterSpacing: "0.2em", textTransform: "uppercase", color: MUTED }}>Meeting poll</div>
        <h1 style={{ fontSize: 24, lineHeight: 1.2, margin: 0, textWrap: "balance" }}>{v.title}</h1>
        <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "auto 1fr", gap: "6px 16px", fontSize: 15 }}>
          {details.filter(([, val]) => val).map(([k, val]) => <div key={k} style={{ display: "contents" }}><dt style={{ color: MUTED }}>{k}</dt><dd style={{ margin: 0, fontWeight: 600, overflowWrap: "anywhere" }}>{val}</dd></div>)}
        </dl>
        {v.note && <p style={{ margin: 0, whiteSpace: "pre-wrap", background: "#f4f5f7", padding: 12, borderRadius: 8 }}>{v.note}</p>}

        {chosen && <div role="status" style={{ background: "#dcfce7", color: "#14532d", padding: "12px 14px", borderRadius: 8, fontWeight: 600 }}>The time is set: {slotText(chosen.startAt, v.lengthMins)}<span style={{ display: "block", fontWeight: 400, fontSize: 14, marginTop: 4 }}>Everyone invited by email has been sent the details and a calendar invite. If you haven&apos;t had it, ask {v.organiser}.</span></div>}
        {!chosen && !v.voting.open && <div role="status" style={{ background: "#eef0f3", color: "#3f434a", padding: "12px 14px", borderRadius: 8, fontWeight: 600 }}>{v.voting.why}</div>}

        {v.voting.open && (
          <>
            <div>
              <label htmlFor="vote-name" style={{ display: "block", fontSize: 13, color: MUTED, marginBottom: 4 }}>Your name</label>
              <input id="vote-name" value={name} maxLength={80} autoComplete="name" onChange={e => setName(e.target.value)}
                style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", fontSize: 16, borderRadius: 8, border: "1px solid #c9cdd4", background: "#fff", color: "#1a1d21" }} />
            </div>
            <div>
              <h2 style={{ fontSize: 14, margin: "0 0 8px", color: MUTED, fontWeight: 600 }}>Which times work for you?</h2>
              <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
                {v.slots.map(s => (
                  <li key={s.id} style={{ border: "1px solid #dfe2e7", borderRadius: 10, padding: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                      <span style={{ fontWeight: 700 }}>{slotText(s.startAt, v.lengthMins)}</span>
                      {v.showVotes && <span style={{ fontSize: 13, color: MUTED }}>{s.yes ?? 0} yes{v.ifNeedBe ? ` · ${s.maybe ?? 0} if need be` : ""}</span>}
                    </div>
                    <div role="radiogroup" aria-label={slotText(s.startAt, v.lengthMins)} style={{ display: "grid", gridTemplateColumns: `repeat(${opts.length}, 1fr)`, gap: 6 }}>
                      {opts.map(a => (
                        <button key={a} type="button" role="radio" aria-checked={answers[s.id] === a} onClick={() => { setAnswers({ ...answers, [s.id]: a }); setSaved(false); }}
                          style={{ padding: "10px 4px", fontSize: 14, fontWeight: 700, borderRadius: 8, border: "2px solid #dfe2e7", background: "#fff", color: "#3f434a", cursor: "pointer", ...(answers[s.id] === a ? ON[a] : {}) }}>
                          {ANSWER_LABEL[a]}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            {sendErr && <p role="alert" style={{ margin: 0, color: "#b91c1c", fontWeight: 600 }}>{sendErr}</p>}
            {saved && <p role="status" style={{ margin: 0, color: "#14532d", fontWeight: 600 }}>Thanks, your answers are in. You can change them here until voting closes.</p>}
            <button type="button" onClick={send} disabled={busy} style={{ padding: "14px 16px", fontSize: 17, fontWeight: 700, borderRadius: 10, border: "none", background: "#1a1d21", color: "#fff", cursor: "pointer", opacity: busy ? 0.6 : 1 }}>
              {busy ? "Sending…" : v.mine ? "Update my answers" : "Send my answers"}
            </button>
          </>
        )}

        {v.showVotes && v.others.length > 0 && (
          <details>
            <summary style={{ cursor: "pointer", color: MUTED, fontSize: 14 }}>What others said ({v.others.length})</summary>
            <ul style={{ margin: "8px 0 0", padding: 0, listStyle: "none", fontSize: 14, display: "flex", flexDirection: "column", gap: 6 }}>
              {v.others.map((o, i) => (
                <li key={i}><strong>{o.name}</strong>: {v.slots.filter(s => o.answers[s.id] && o.answers[s.id] !== "no").map(s => `${slotText(s.startAt, v.lengthMins).split(",")[0]} ${new Date(s.startAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}${o.answers[s.id] === "maybe" ? " (if need be)" : ""}`).join(", ") || "none of these"}</li>
              ))}
            </ul>
          </details>
        )}

        <p style={{ margin: 0, fontSize: 12, color: MUTED }}>Your name and answers are shared with the organiser{v.showVotes ? " and others voting on this poll" : ""}, and deleted 90 days after the meeting. No account needed; this browser remembers your answers so you can change them.</p>
      </div>
    </main>
  );
}
