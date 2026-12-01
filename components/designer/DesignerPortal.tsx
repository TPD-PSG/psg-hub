"use client";

// A build's designer portal (TWS stage rework step 3): the scenic samples waiting for the
// designer, round by round (up to 3 images each). They pick an image and approve it, or say what to
// change for the next round; at the last round they can ask for more. Approved samples are shown
// for each piece. Used by the designer's login (/designer) and their private link (no login).
import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";

export type PortalImage = { id: number; caption: string | null; url: string };
export type PortalSample = {
  id: number; name: string; piece: string | null; status: string; statusLabel: string; round: number; maxRounds: number;
  approvedImageId: number | null; approvedAt: string | null; approvedBy: string | null; waiting: boolean;
  rounds: { round: number; sentAt: string; respondedAt: string | null; respondedBy: string | null; outcome: string | null; chosenImageId: number | null; feedback: string | null; images: PortalImage[] }[];
};
export type PortalPiece = {
  id: number; label: string; status: string; statusLabel: string; waiting: boolean; approvedAt: string | null; approvedBy: string | null; round: number;
  rounds: { round: number; note: string | null; sentAt: string; answer: string | null; feedback: string | null; answeredBy: string | null; answeredAt: string | null; url: string }[];
};
export type PortalData = { designer: string; job: { id: number; number: string; title: string; production: string | null }; workshop: { name: string; color: string | null; logoUrl: string | null } | null; samples: PortalSample[]; pieces?: PortalPiece[] };

const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const card: React.CSSProperties = { background: "var(--tws-card)", border: "1px solid var(--tws-line)", padding: 20 };

export default function DesignerPortal({ initial, answerBase }: { initial: PortalData; answerBase: string }) {
  const [data, setData] = useState(initial);
  const [pick, setPick] = useState<Record<number, number>>({});
  const [note, setNote] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [history, setHistory] = useState<number | null>(null);
  const [pieceNote, setPieceNote] = useState<Record<number, string>>({});
  const pieceBase = answerBase.replace(/\/samples$/, "/pieces");

  async function answerPiece(p: PortalPiece, answer: "approved" | "attention") {
    setBusy(-p.id);
    const r = await fetch(`${pieceBase}/${p.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answer, feedback: pieceNote[p.id] ?? "" }) });
    const d = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) return alertDialog(d.error ?? "That didn't go through. Try again.");
    setData(d);
    await alertDialog(answer === "approved" ? "Thank you: approved. The workshop has been told." : "Thank you: the workshop has your notes and will send it again once it's put right.");
  }

  async function answer(s: PortalSample, outcome: "approve" | "next" | "more") {
    setBusy(s.id);
    const r = await fetch(`${answerBase}/${s.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outcome, chosenImageId: pick[s.id], feedback: note[s.id] ?? "" }) });
    const d = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) return alertDialog(d.error ?? "That didn't go through. Try again.");
    setData(d);
    await alertDialog(outcome === "approve" ? "Thank you: approved. The workshop has been told." : "Thank you: the workshop has your notes and will send the next round.");
  }

  const waiting = data.samples.filter(s => s.waiting);
  const approved = data.samples.filter(s => s.status === "approved");
  const pieces = [...new Set(approved.map(s => s.piece ?? "Other samples"))];
  const imgOf = (s: PortalSample, id: number | null) => s.rounds.flatMap(r => r.images).find(i => i.id === id) ?? null;
  const finished = data.pieces ?? [];
  const piecesWaiting = finished.filter(p => p.waiting);

  return (
    <div className="px-4 sm:px-10 py-8 flex flex-col gap-6 max-w-5xl w-full">
      <div className="flex flex-col gap-1">
        <span className="text-xs font-bold uppercase" style={{ letterSpacing: "0.25em", color: "var(--tws-accent-ink)" }}>Designer portal{data.workshop ? ` · ${data.workshop.name}` : ""}</span>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>{data.job.title}</h1>
        <span className="text-sm" style={{ color: "var(--tws-muted)" }}>{[data.job.number, data.job.production].filter(Boolean).join(" · ")} · for {data.designer}</span>
      </div>

      {finished.length > 0 && (
        <section style={card} className="flex flex-col gap-5" aria-label="Finished pieces to approve">
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Finished pieces to approve{piecesWaiting.length ? ` (${piecesWaiting.length})` : ""}</h2>
          {piecesWaiting.length === 0 && <p className="text-sm m-0" style={{ color: "var(--tws-muted)" }}>No finished pieces waiting for you right now.</p>}
          {piecesWaiting.map(p => {
            const cur = p.rounds[p.rounds.length - 1], prev = p.rounds[p.rounds.length - 2];
            return (
              <article key={p.id} className="flex flex-col gap-3 pb-5" style={{ borderBottom: "1px solid var(--tws-line)" }} aria-label={`${p.label}, finished`}>
                <div className="flex flex-wrap justify-between gap-2 items-baseline">
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>{p.label}</h3>
                  <span className="text-xs font-bold" style={{ color: "var(--tws-muted)" }}>{p.round > 1 ? `Sent again (${p.round})` : "Ready for approval"}</span>
                </div>
                {prev?.feedback && <p className="text-sm m-0" style={{ color: "var(--tws-muted)" }}>You asked: “{prev.feedback}”</p>}
                {cur && (
                  <a href={cur.url} target="_blank" rel="noreferrer" className="block" style={{ maxWidth: 640 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                    <img src={cur.url} alt={`${p.label}, finished`} style={{ width: "100%", maxHeight: 480, objectFit: "contain", background: "var(--tws-ground)" }} />
                  </a>
                )}
                {cur?.note && <p className="text-sm m-0">The workshop says: “{cur.note}”</p>}
                <label className="text-sm font-semibold" htmlFor={`pf-${p.id}`}>Your notes (needed if it requires attention)</label>
                <textarea id={`pf-${p.id}`} rows={3} maxLength={3000} value={pieceNote[p.id] ?? ""} onChange={e => setPieceNote({ ...pieceNote, [p.id]: e.target.value })}
                  style={{ width: "100%", border: "1px solid var(--tws-line)", padding: 8, fontSize: 14, background: "var(--tws-field, #fff)", color: "var(--tws-ink)" }}
                  placeholder="e.g. The top edge needs more ageing, and the hinge side is too clean" />
                <div className="flex gap-2 flex-wrap">
                  <button type="button" disabled={busy === -p.id} onClick={() => answerPiece(p, "approved")} className="px-4 py-2.5 text-sm font-bold disabled:opacity-50"
                    style={{ background: "var(--tws-char)", color: "var(--tws-on-char, #fff)", border: 0 }}>Approve</button>
                  <button type="button" disabled={busy === -p.id || !(pieceNote[p.id] ?? "").trim()} onClick={() => answerPiece(p, "attention")} className="px-4 py-2.5 text-sm font-bold disabled:opacity-50"
                    style={{ background: "transparent", color: "var(--tws-char)", border: "2px solid var(--tws-char)" }}>Requires attention</button>
                </div>
              </article>
            );
          })}
          {finished.some(p => !p.waiting) && (
            <div className="flex flex-col gap-2">
              <h3 className="m-0 text-sm font-extrabold uppercase" style={{ letterSpacing: "0.12em" }}>Answered</h3>
              <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
                {finished.filter(p => !p.waiting).map(p => {
                  const cur = p.rounds[p.rounds.length - 1];
                  return (
                    <figure key={p.id} className="m-0 flex flex-col" style={{ background: "var(--tws-ground)" }}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                      {cur && <img src={cur.url} alt={`${p.label}, ${p.statusLabel.toLowerCase()}`} style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover" }} />}
                      <figcaption className="text-xs px-2 py-1.5"><strong>{p.label}</strong><br />{p.status === "approved" ? `Approved${p.approvedAt ? `, ${when(p.approvedAt)}` : ""}` : `${p.statusLabel}: the workshop is putting it right`}</figcaption>
                    </figure>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      <section style={card} className="flex flex-col gap-5" aria-label="Samples waiting for you">
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Scenic samples to look at{waiting.length ? ` (${waiting.length})` : ""}</h2>
        {waiting.length === 0 && <p className="text-sm m-0" style={{ color: "var(--tws-muted)" }}>Nothing waiting for you right now. We&apos;ll let you know when the next samples are ready.</p>}
        {waiting.map(s => {
          const cur = s.rounds.find(r => r.round === s.round);
          const last = s.round >= s.maxRounds;
          return (
            <article key={s.id} className="flex flex-col gap-3 pb-5" style={{ borderBottom: "1px solid var(--tws-line)" }} aria-label={`${s.name} sample`}>
              <div className="flex flex-wrap justify-between gap-2 items-baseline">
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>{s.name}{s.piece ? <span className="font-normal" style={{ color: "var(--tws-muted)" }}> · {s.piece}</span> : null}</h3>
                <span className="text-xs font-bold" style={{ color: "var(--tws-muted)" }}>Round {s.round} of {s.maxRounds}</span>
              </div>
              {s.rounds.filter(r => r.round < s.round && r.feedback).slice(-1).map(r => <p key={r.round} className="text-sm m-0" style={{ color: "var(--tws-muted)" }}>Your notes on round {r.round}: “{r.feedback}”</p>)}
              <div className="grid gap-3 grid-cols-1 sm:grid-cols-3" role="radiogroup" aria-label={`Pick an image for ${s.name}`}>
                {cur?.images.map((img, i) => {
                  const on = pick[s.id] === img.id;
                  return (
                    <button key={img.id} type="button" role="radio" aria-checked={on} onClick={() => setPick({ ...pick, [s.id]: img.id })} className="flex flex-col text-left"
                      style={{ border: on ? "4px solid var(--tws-accent)" : "4px solid transparent", background: "var(--tws-ground)", padding: 0, cursor: "pointer" }}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                      <img src={img.url} alt={img.caption ?? `${s.name}, option ${i + 1}`} style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover" }} />
                      <span className="text-sm px-2 py-1.5 font-semibold">{on ? "✓ " : ""}Option {i + 1}{img.caption ? `: ${img.caption}` : ""}</span>
                    </button>
                  );
                })}
              </div>
              <label className="text-sm font-semibold" htmlFor={`fb-${s.id}`}>Your notes {last ? "(needed if you ask for more rounds)" : "(needed if you ask for the next round)"}</label>
              <textarea id={`fb-${s.id}`} rows={3} maxLength={3000} value={note[s.id] ?? ""} onChange={e => setNote({ ...note, [s.id]: e.target.value })}
                style={{ width: "100%", border: "1px solid var(--tws-line)", padding: 8, fontSize: 14, background: "var(--tws-field, #fff)", color: "var(--tws-ink)" }}
                placeholder="e.g. Option 2 but darker, and less texture at the base" />
              <div className="flex gap-2 flex-wrap">
                <button type="button" disabled={busy === s.id || !pick[s.id]} onClick={() => answer(s, "approve")} className="px-4 py-2.5 text-sm font-bold disabled:opacity-50"
                  style={{ background: "var(--tws-char)", color: "var(--tws-on-char, #fff)", border: 0 }}>Approve the chosen image</button>
                <button type="button" disabled={busy === s.id || !(note[s.id] ?? "").trim()} onClick={() => answer(s, last ? "more" : "next")} className="px-4 py-2.5 text-sm font-bold disabled:opacity-50"
                  style={{ background: "transparent", color: "var(--tws-char)", border: "2px solid var(--tws-char)" }}>{last ? "Ask for more rounds" : `Ask for round ${s.round + 1}`}</button>
              </div>
              {!pick[s.id] && <span className="text-xs" style={{ color: "var(--tws-muted)" }}>Tap an image to choose it. You can mention a favourite in your notes when asking for another round.</span>}
            </article>
          );
        })}
      </section>

      <section style={card} className="flex flex-col gap-4" aria-label="Approved samples">
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Approved samples</h2>
        {approved.length === 0 ? <p className="text-sm m-0" style={{ color: "var(--tws-muted)" }}>None approved yet.</p> : pieces.map(p => (
          <div key={p} className="flex flex-col gap-2">
            <h3 className="m-0 text-sm font-extrabold uppercase" style={{ letterSpacing: "0.12em" }}>{p}</h3>
            <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
              {approved.filter(s => (s.piece ?? "Other samples") === p).map(s => {
                const img = imgOf(s, s.approvedImageId);
                return (
                  <figure key={s.id} className="m-0 flex flex-col" style={{ background: "var(--tws-ground)" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                    {img && <img src={img.url} alt={`${s.name}, approved`} style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover" }} />}
                    <figcaption className="text-xs px-2 py-1.5"><strong>{s.name}</strong><br />Approved{s.approvedBy ? ` by ${s.approvedBy}` : ""}{s.approvedAt ? `, ${when(s.approvedAt)}` : ""}</figcaption>
                  </figure>
                );
              })}
            </div>
          </div>
        ))}
      </section>

      {data.samples.some(s => s.rounds.length > 1 || s.status !== "with_designer") && (
        <section style={card} className="flex flex-col gap-2" aria-label="Earlier rounds">
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Earlier rounds</h2>
          {data.samples.map(s => (
            <div key={s.id} className="flex flex-col gap-2">
              <button type="button" className="text-left text-sm font-semibold" onClick={() => setHistory(history === s.id ? null : s.id)} aria-expanded={history === s.id}>{history === s.id ? "▾" : "▸"} {s.name} · {s.statusLabel}</button>
              {history === s.id && s.rounds.map(r => (
                <div key={r.round} className="flex flex-col gap-1 pl-4 text-sm">
                  <span className="font-semibold">Round {r.round} · sent {when(r.sentAt)}{r.respondedAt ? ` · answered ${when(r.respondedAt)}` : " · waiting"}</span>
                  <div className="flex gap-2 flex-wrap">{r.images.map(i => (
                    // eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub
                    <img key={i.id} src={i.url} alt={i.caption ?? ""} width={96} height={72} style={{ width: 96, height: 72, objectFit: "cover", outline: r.chosenImageId === i.id ? "3px solid var(--tws-accent)" : undefined }} />
                  ))}</div>
                  {r.feedback && <span style={{ color: "var(--tws-muted)" }}>Notes: “{r.feedback}”</span>}
                </div>
              ))}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
