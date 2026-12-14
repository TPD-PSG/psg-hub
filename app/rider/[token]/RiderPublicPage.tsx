"use client";
// A venue's technical rider on its no-login link (stage 4): the rider as this venue gets it, with its own
// notes, and a PDF to save. Stage 5: the venue answers each section OK / Problem / Note.
import { useEffect, useState } from "react";
import { BAD, BLUE, LINE, MUTED, NAVY, TINT, button, card, input, label, page } from "@/lib/recPublicStyle";
import { NEED_GROUPS } from "@/lib/fitCheckCore";
import { showValue } from "@/lib/venueDirectoryCore";
import { REPLY_LABEL, REPLY_STATUSES, callsByPhase, isSubHeading, type ReplyStatus, type RiderContact, type RiderData, type RiderPictureInfo, type RiderSection } from "@/lib/riderCore";

type View = {
  productionName: string; hasLogo: boolean; venueName: string; version: number;
  rider: RiderData; venueNotes: Record<string, string>; contacts: RiderContact[]; needs: Record<string, unknown> | null;
  replies: Record<string, Reply>; pictures: RiderPictureInfo[];
};
type Reply = { sectionId: string; status: ReplyStatus; text: string | null; name: string; version: number; createdAt: string };
const STATUS_COLOUR: Record<ReplyStatus, string> = { ok: "#1a7f37", problem: BAD, note: BLUE };
const NAME_KEY = "psg-rider-name";

/** Stage 5: one section's answer. Shows the last one; tap to give a new one. */
function Answer({ token, sectionId, last, onSaved }: { token: string; sectionId: string; last?: Reply; onSaved: (r: Record<string, Reply>) => void }) {
  const [status, setStatus] = useState<ReplyStatus | null>(null);
  const [text, setText] = useState("");
  const [name, setName] = useState(() => (typeof window !== "undefined" ? localStorage.getItem(NAME_KEY) ?? "" : ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(st: ReplyStatus) {
    setBusy(true); setError("");
    const r = await fetch(`/api/rider/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sectionId, status: st, text, name }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r || !r.ok) { setError(j.error ?? "That didn't save. Please try again."); return; }
    localStorage.setItem(NAME_KEY, name.trim());
    setStatus(null); setText(""); onSaved(j.replies);
  }
  const pill = (st: ReplyStatus, on: boolean): React.CSSProperties => ({ border: `1px solid ${STATUS_COLOUR[st]}`, background: on ? STATUS_COLOUR[st] : "#fff", color: on ? "#fff" : STATUS_COLOUR[st], padding: "6px 12px", fontSize: 14, fontWeight: 600, cursor: "pointer" });
  return (
    <div style={{ marginTop: 10, paddingTop: 8, borderTop: `1px dashed ${LINE}` }}>
      {last && (
        <p style={{ margin: "0 0 6px", fontSize: 13 }}>
          <strong style={{ color: STATUS_COLOUR[last.status] }}>{REPLY_LABEL[last.status]}</strong> from {last.name}, {new Date(last.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}{last.text ? `: ${last.text}` : ""}
        </p>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ ...label, fontSize: 11 }}>{last ? "Change your answer" : "Your answer"}</span>
        {REPLY_STATUSES.map(st => <button key={st} type="button" style={pill(st, status === st)} onClick={() => setStatus(st)} aria-pressed={status === st}>{REPLY_LABEL[st]}</button>)}
      </div>
      {status && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
          <textarea style={{ ...input, minHeight: 70 }} maxLength={2000} placeholder={status === "ok" ? "Anything to add (optional)" : status === "problem" ? "What can't you do, and what could work instead?" : "Your note"} value={text} onChange={e => setText(e.target.value)} />
          <input style={input} maxLength={80} placeholder="Your name" aria-label="Your name" value={name} onChange={e => setName(e.target.value)} />
          {error && <p style={{ color: BAD, margin: 0, fontSize: 14 }} role="alert">{error}</p>}
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" style={button(busy)} disabled={busy} onClick={() => save(status)}>{busy ? "Saving…" : `Send ${REPLY_LABEL[status]}`}</button>
            <button type="button" style={{ ...button(), background: "#fff", color: NAVY, border: `1px solid ${LINE}` }} onClick={() => setStatus(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

const td: React.CSSProperties = { padding: "4px 8px 4px 0", verticalAlign: "top", fontSize: 14 };

function Wording({ text }: { text: string }) {
  if (!text.trim()) return null;
  return <div>{text.split("\n").map((l, i) => (l.trim() ? <p key={i} style={{ margin: "2px 0", fontSize: 14, lineHeight: 1.5, fontWeight: isSubHeading(l) ? 700 : 400 }}>{l}</p> : <div key={i} style={{ height: 6 }} />))}</div>;
}

function Body({ s, v }: { s: RiderSection; v: View }) {
  const r = v.rider;
  return (
    <>
      {s.kind === "company" && r.company.map(c => <p key={c.id} style={{ margin: "2px 0", fontSize: 14 }}>{c.count != null ? `${c.count} x ` : ""}{c.role}</p>)}
      {s.kind === "running" && <table><tbody>{r.running.map(x => <tr key={x.id}><td style={td}>{x.label}</td><td style={td}>{x.text}</td></tr>)}</tbody></table>}
      {s.kind === "power" && <table><tbody>{r.power.map(x => <tr key={x.id}><td style={{ ...td, fontWeight: 600 }}>{x.dept}</td><td style={td}>{x.supply}</td></tr>)}</tbody></table>}
      {s.kind === "crew" && callsByPhase(r.crewCalls).map(g => (
        <div key={g.phase} style={{ marginBottom: 8 }}>
          <p style={{ ...label, margin: "6px 0 2px" }}>{g.label}</p>
          {g.calls.map(c => (
            <div key={c.id} style={{ marginBottom: 4, fontSize: 14 }}>
              {c.when && <strong>{c.when}</strong>}
              <div>{c.lines.map(l => `${l.count} ${l.dept}`).join(" · ")}</div>
              {c.note && <div style={{ color: MUTED, fontSize: 13 }}>{c.note}</div>}
            </div>
          ))}
        </div>
      ))}
      {s.kind === "contacts" && v.contacts.length > 0 && (
        <div style={{ overflowX: "auto" }}><table style={{ borderCollapse: "collapse" }}><tbody>{v.contacts.map(c => (
          <tr key={c.key} style={{ borderBottom: `1px solid ${LINE}` }}><td style={{ ...td, fontWeight: 600 }}>{c.printRole}</td><td style={td}>{c.name}</td><td style={td}>{c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}</td><td style={td}>{c.phone && <a href={`tel:${c.phone}`}>{c.phone}</a>}</td></tr>
        ))}</tbody></table></div>
      )}
      {s.kind === "needs" && v.needs && NEED_GROUPS.map(g => {
        const rows = g.fields.flatMap(f => { const val = showValue(f, v.needs?.[f.key]); return val ? [[f.label, val]] : []; });
        return rows.length ? <div key={g.title}><p style={{ ...label, margin: "6px 0 2px" }}>{g.title}</p><table><tbody>{rows.map(([a, b]) => <tr key={a}><td style={td}>{a}</td><td style={td}>{b}</td></tr>)}</tbody></table></div> : null;
      })}
      {s.kind === "needs" && typeof v.needs?.notes === "string" && <Wording text={v.needs.notes} />}
      <Wording text={s.body} />
      {(v.pictures ?? []).filter(p => p.sectionId === s.id).map(p => (
        <figure key={p.id} style={{ margin: "12px 0" }}>
          {p.caption && <figcaption style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>{p.caption}</figcaption>}
          <a href={p.url} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private file behind the venue's link */}
            <img src={p.url} alt={p.caption || "Rider picture"} loading="lazy" style={{ maxWidth: "100%", height: "auto", border: `1px solid ${LINE}`, borderRadius: 4 }} />
          </a>
        </figure>
      ))}
      {v.venueNotes[s.id] && (
        <div style={{ background: TINT, borderLeft: `4px solid ${BLUE}`, padding: "8px 12px", marginTop: 8 }}>
          <p style={{ ...label, margin: 0 }}>For {v.venueName}</p>
          <Wording text={v.venueNotes[s.id]} />
        </div>
      )}
    </>
  );
}

export default function RiderPublicPage({ token }: { token: string | null }) {
  const [v, setV] = useState<View | null | "missing">(token ? null : "missing");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!token) return;
    fetch(`/api/rider/${token}`, { cache: "no-store" }).then(r => (r.ok ? r.json() : "missing")).then(setV).catch(() => setV("missing"));
  }, [token]);

  async function pdf() {
    if (!v || v === "missing" || !token) return;
    setBusy(true);
    try {
      const { exportRiderPdf } = await import("@/lib/riderPdf");
      await exportRiderPdf({ productionName: v.productionName, logoUrl: v.hasLogo ? `/api/rider/${token}/logo` : null, rider: v.rider, version: v.version, contacts: v.contacts, needs: v.needs, venueName: v.venueName, venueNotes: v.venueNotes, pictures: v.pictures });
    } finally { setBusy(false); }
  }

  if (v === "missing") return <main style={page}><div style={card()}><h1 style={{ margin: 0, fontSize: 20 }}>Rider not found</h1><p>This rider link isn&apos;t working any more. Please ask the production team for the latest rider.</p></div></main>;
  if (!v) return <main style={page}><div style={card()}><p>Loading…</p></div></main>;
  return (
    <main style={page}>
      <div style={card(760)}>
        <div>
          <p style={{ ...label, margin: 0 }}>{v.rider.title} · V{v.version}</p>
          <h1 style={{ margin: "4px 0", fontSize: 22 }}>{v.productionName}</h1>
          <p style={{ margin: 0, color: MUTED }}>{[v.rider.tourLabel, v.venueName].filter(Boolean).join(" · ")}</p>
        </div>
        <button type="button" style={button(busy)} disabled={busy} onClick={pdf}>{busy ? "Making the PDF…" : "Save as PDF"}</button>
        <p style={{ margin: 0, fontWeight: 700, fontSize: 13 }}>PLEASE ENSURE THAT THIS DOCUMENT IS DISTRIBUTED TO ALL RELEVANT DEPARTMENTS</p>
        <p style={{ margin: 0, fontSize: 14, color: MUTED }}>Under each section, tell us it&apos;s OK, or if there&apos;s a problem or something we should know. The production team sees your answers straight away.</p>
        {v.rider.sections.filter(s => !s.hidden).map(s => (
          <section key={s.id} style={{ borderTop: `1px solid ${LINE}`, paddingTop: 10 }}>
            <h2 style={{ fontSize: 15, letterSpacing: "0.04em", textTransform: "uppercase", margin: "0 0 6px" }}>{s.title}</h2>
            <Body s={s} v={v} />
            {token && <Answer token={token} sectionId={s.id} last={v.replies[s.id]} onSaved={replies => setV(cur => (cur && cur !== "missing" ? { ...cur, replies } : cur))} />}
          </section>
        ))}
      </div>
    </main>
  );
}
