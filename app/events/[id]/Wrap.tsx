"use client";

// Events stage 4.5 (mock-up "Wrap and report"): budget against actual and margin, supplier and crew ratings, the
// final account (only agreed extras go to Finance), the debrief, the after-the-event list, re-book and close.
import { useEffect, useState } from "react";
import { Check, Lock, Repeat, Send, Star, Trash2 } from "lucide-react";
import { Button, Chip, Panel, StatTile } from "@/components/nl";
import { CARBON, CASE_STUDY, FEEDBACK, type Tone } from "@/lib/eventWrapCore";
import { inputStyle } from "../eventUi";

type Data = {
  status: string; canEdit: boolean; canClose: boolean;
  wrap: { clientScore: number | null; wentWell: string | null; changeNext: string | null; damage: string | null; feedback: string; testimonial: string | null; photos: number | null; photosLink: string | null; caseStudy: string; carbon: string; carbonNote: string | null };
  budget: { rows: { line: string; budget: number; actual: number; diff: number }[]; budget: number; actual: number; diff: number };
  margin: { income: number; profit: number; pct: number | null }; marginTarget: number | null;
  extras: { items: { id: number; title: string; amount: number; sent: boolean }[]; total: number; toSend: { id: number }[] };
  fee: { text: string; tone: Tone };
  safety: { accidents: number; nearMisses: number; other: number; issues: number };
  ratings: { id: number; kind: string; name: string; supplierId: number | null; score: number; note: string | null; byName: string }[];
  toRate: { name: string; supplierId: number | null }[];
  after: { key: string; label: string; value: string; tone: Tone }[];
  rebook: { id: number; name: string } | null; blockers: string[];
  extrasSentAt: string | null; extrasSentBy: string | null; closedAt: string | null; closedBy: string | null; closeMargin: number | null;
};
const muted = { color: "var(--nl-text-muted)" } as const;
const line = { borderTop: "1px solid var(--nl-border)" } as const;
const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`;
const signed = (n: number) => (n > 0 ? `+${gbp(n)}` : n < 0 ? `−${gbp(-n)}` : "£0");
const chip = (text: string, tone: Tone) => (tone === "plain" ? <Chip>{text}</Chip> : <Chip tone={tone}>{text}</Chip>);
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

function Stars({ value, onPick }: { value: number; onPick?: (n: number) => void }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${value} out of 5`}>
      {[1, 2, 3, 4, 5].map(n => {
        const s = <Star size={16} fill={n <= value ? "var(--nl-warn)" : "none"} color={n <= Math.ceil(value) ? "var(--nl-warn)" : "var(--nl-text-muted)"} />;
        return onPick ? <button key={n} type="button" className="nl-focus" aria-label={`${n} star${n === 1 ? "" : "s"}`} style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }} onClick={() => onPick(n)}>{s}</button> : <span key={n}>{s}</span>;
      })}
    </span>
  );
}

export default function WrapPanel({ eventId, onStatus }: { eventId: number; onStatus?: () => void }) {
  const base = `/api/event-records/${eventId}/wrap`;
  const [d, setD] = useState<Data | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [rate, setRate] = useState({ name: "", kind: "supplier", supplierId: null as number | null, score: 0, note: "" });
  useEffect(() => {
    fetch(base).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setMsg(j.error ?? "Couldn't load the wrap-up"); }).catch(() => null);
  }, [base]);
  async function call(method: string, body?: unknown, url = base): Promise<boolean> {
    setMsg(null);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "That didn't save"); return false; }
    setD(j);
    return true;
  }
  if (!d) return <Panel title="Wrap-up"><p className="text-sm m-0" style={muted}>{msg ?? "Loading…"}</p></Panel>;
  const closed = d.status === "closed";
  const edit = d.canEdit && !closed;
  const w = d.wrap;
  const save = (patch: Record<string, unknown>) => void call("PUT", patch);
  const blurSave = (k: keyof Data["wrap"]) => (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => { if ((e.target.value || null) !== (w[k] ?? null)) save({ [k]: e.target.value }); };
  const crewAvg = (() => { const c = d.ratings.filter(r => r.kind === "crew"); return c.length ? Math.round((c.reduce((t, r) => t + r.score, 0) / c.length) * 10) / 10 : null; })();
  const mTone: Tone = d.margin.pct == null ? "plain" : d.marginTarget != null && d.margin.pct < d.marginTarget ? "warn" : d.margin.pct < 0 ? "bad" : "good";

  return (
    <div className="flex flex-col gap-4">
      {closed && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3" style={{ border: "1px solid var(--nl-good)" }}>
          <span className="flex items-center gap-2 text-sm"><Lock size={16} />{`Closed ${day(d.closedAt)}${d.closedBy ? ` by ${d.closedBy}` : ""} · margin ${d.closeMargin ?? "–"}% · client score ${w.clientScore ?? "–"}/10`}</span>
          {d.canClose && <Button kind="outline" onClick={async () => { if (window.confirm("Open this event again to change its wrap-up?") && (await call("POST", { action: "reopen" }))) onStatus?.(); }}>Open again</Button>}
        </div>
      )}
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
        <StatTile label="Budget" value={gbp(d.budget.budget)} line={`actual ${gbp(d.budget.actual)}`} />
        <StatTile label="Earned" value={gbp(d.margin.income)} line={d.extras.total ? `fee + ${gbp(d.extras.total)} extras` : "the fee"} />
        <StatTile label="Margin" value={d.margin.pct == null ? "–" : `${d.margin.pct}%`} line={`${gbp(d.margin.profit)}${d.marginTarget != null ? ` · target ${d.marginTarget}%` : ""}`} tone={mTone === "plain" ? undefined : mTone} />
        <StatTile label="Client score" value={w.clientScore == null ? "–" : `${w.clientScore} / 10`} line="from the debrief" />
      </div>
      {msg && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{msg}</p>}

      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
        <Panel title="Budget against actual">
          {d.budget.rows.length === 0 ? <p className="text-sm m-0" style={muted}>No budget lines on this event.</p> : (
            <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
              <thead><tr className="nl-caps text-left"><th className="py-1 font-normal">Line</th><th className="py-1 font-normal text-right">Budget</th><th className="py-1 font-normal text-right">Actual</th><th className="py-1 font-normal text-right">Diff</th></tr></thead>
              <tbody>
                {d.budget.rows.map(r => (
                  <tr key={r.line} style={line}><td className="py-2 pr-2">{r.line}</td><td className="py-2 text-right">{gbp(r.budget)}</td><td className="py-2 text-right">{gbp(r.actual)}</td><td className="py-2 text-right" style={{ color: r.diff > 0 ? "var(--nl-bad)" : r.diff < 0 ? "var(--nl-good)" : undefined }}>{signed(r.diff)}</td></tr>
                ))}
                <tr style={{ ...line, fontWeight: 600 }}><td className="py-2">Total</td><td className="py-2 text-right">{gbp(d.budget.budget)}</td><td className="py-2 text-right">{gbp(d.budget.actual)}</td><td className="py-2 text-right">{d.margin.pct == null ? "" : `margin ${d.margin.pct}%`}</td></tr>
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="Supplier and crew ratings">
          {d.ratings.length > 0 && (
            <table className="w-full text-sm mb-2" style={{ borderCollapse: "collapse" }}>
              <thead><tr className="nl-caps text-left"><th className="py-1 font-normal">Who</th><th className="py-1 font-normal">Rating</th><th /></tr></thead>
              <tbody>{d.ratings.map(r => (
                <tr key={r.id} style={line} title={r.note ?? undefined}>
                  <td className="py-2 pr-2">{r.name}<div className="text-xs" style={muted}>{`${r.kind === "crew" ? "Crew" : "Supplier"} · ${r.byName}${r.note ? ` · ${r.note}` : ""}`}</div></td>
                  <td className="py-2"><Stars value={r.score} /> <span className="text-xs">{r.score}</span></td>
                  <td className="py-2 text-right">{edit && <button type="button" className="nl-focus" aria-label={`Take off ${r.name}`} style={{ background: "none", border: 0, cursor: "pointer", color: "var(--nl-text-muted)" }} onClick={() => void call("DELETE", undefined, `${base}/ratings/${r.id}`)}><Trash2 size={14} /></button>}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          {crewAvg != null && <p className="text-xs m-0 mb-2" style={muted}>{`Crew ${crewAvg} average`}</p>}
          {d.ratings.length === 0 && !edit && <p className="text-sm m-0" style={muted}>No ratings yet.</p>}
          {edit && (
            <div className="flex flex-col gap-2 p-2" style={{ border: "1px solid var(--nl-border)" }}>
              {d.toRate.length > 0 && <div className="flex flex-wrap gap-1 text-xs"><span style={muted}>To rate:</span>{d.toRate.map(t => <button key={t.name} type="button" className="nl-focus px-2" style={{ border: "1px solid var(--nl-border)", background: rate.name === t.name ? "var(--nl-surface-2)" : "none", color: "var(--nl-text)", cursor: "pointer" }} onClick={() => setRate({ ...rate, name: t.name, supplierId: t.supplierId, kind: "supplier" })}>{t.name}</button>)}</div>}
              <div className="flex flex-wrap items-center gap-2">
                <select aria-label="Supplier or crew" style={{ ...inputStyle, width: 110 }} value={rate.kind} onChange={e => setRate({ ...rate, kind: e.target.value, supplierId: e.target.value === "crew" ? null : rate.supplierId })}><option value="supplier">Supplier</option><option value="crew">Crew</option></select>
                <input aria-label="Who" placeholder={rate.kind === "crew" ? "Build crew, or a name" : "Supplier"} style={{ ...inputStyle, flex: 1, minWidth: 140 }} value={rate.name} onChange={e => setRate({ ...rate, name: e.target.value, supplierId: null })} />
                <Stars value={rate.score} onPick={n => setRate({ ...rate, score: n })} />
              </div>
              <div className="flex gap-2"><input aria-label="Note" placeholder="Note (optional)" style={{ ...inputStyle, flex: 1 }} value={rate.note} onChange={e => setRate({ ...rate, note: e.target.value })} /><Button onClick={async () => { if (await call("POST", { rating: rate })) setRate({ name: "", kind: rate.kind, supplierId: null, score: 0, note: "" }); }}>Rate</Button></div>
            </div>
          )}
        </Panel>

        <Panel title="Final account">
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}><tbody>
            <tr><td className="py-2 pr-2">Management fee</td><td className="py-2 text-right">{chip(d.fee.text, d.fee.tone)}</td></tr>
            <tr style={line}><td className="py-2 pr-2">Agreed extras (signed variations)</td><td className="py-2 text-right">{d.extras.items.length ? `${d.extras.items.length} item${d.extras.items.length === 1 ? "" : "s"} · ${gbp(d.extras.total)}` : "None"}</td></tr>
            {d.extras.items.map(x => <tr key={x.id}><td className="py-1 pl-3 text-xs" style={muted}>{x.title}</td><td className="py-1 text-right text-xs">{gbp(x.amount)} {x.sent ? <Check size={12} style={{ display: "inline", color: "var(--nl-good)" }} aria-label="sent" /> : null}</td></tr>)}
            <tr style={line}><td className="py-2 pr-2">Damage or losses</td><td className="py-2 text-right">{edit ? <input aria-label="Damage or losses" style={{ ...inputStyle, width: 200 }} defaultValue={w.damage ?? ""} placeholder="None" onBlur={blurSave("damage")} /> : w.damage ?? "None"}</td></tr>
          </tbody></table>
          <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
            <span className="text-xs" style={muted}>{d.extrasSentAt ? `Sent to Finance ${day(d.extrasSentAt)}${d.extrasSentBy ? ` by ${d.extrasSentBy}` : ""}${d.extras.toSend.length ? `; ${d.extras.toSend.length} new since` : ""}` : "Only agreed extras are invoiced after the event."}</span>
            {d.canClose && d.extras.toSend.length > 0 && <Button icon={Send} onClick={() => { if (window.confirm(`Send ${d.extras.toSend.length} agreed extra${d.extras.toSend.length === 1 ? "" : "s"} to Finance to invoice?`)) void call("POST", { action: "extras" }); }}>Send extras to Finance</Button>}
          </div>
        </Panel>

        <Panel title="Debrief">
          <div className="flex flex-col gap-3">
            <label className="flex items-center justify-between gap-2 text-sm">Client score
              {edit ? <select aria-label="Client score" style={{ ...inputStyle, width: 90 }} value={w.clientScore ?? ""} onChange={e => save({ clientScore: e.target.value })}><option value="">–</option>{Array.from({ length: 11 }, (_, n) => <option key={n} value={n}>{`${n} / 10`}</option>)}</select> : <span>{w.clientScore == null ? "–" : `${w.clientScore} / 10`}</span>}
            </label>
            <label className="flex flex-col gap-1 text-xs">What went well{edit ? <textarea style={inputStyle} rows={2} defaultValue={w.wentWell ?? ""} onBlur={blurSave("wentWell")} /> : <span className="text-sm">{w.wentWell ?? "–"}</span>}</label>
            <label className="flex flex-col gap-1 text-xs">To change next year{edit ? <textarea style={inputStyle} rows={2} defaultValue={w.changeNext ?? ""} onBlur={blurSave("changeNext")} /> : <span className="text-sm">{w.changeNext ?? "–"}</span>}</label>
            <div className="flex items-center justify-between text-sm"><span>Accidents and near misses</span><span>{`${d.safety.accidents} accident${d.safety.accidents === 1 ? "" : "s"}, ${d.safety.nearMisses} near miss${d.safety.nearMisses === 1 ? "" : "es"}`}<span className="text-xs" style={muted}>{` · ${d.safety.issues} site log issue${d.safety.issues === 1 ? "" : "s"}`}</span></span></div>
          </div>
        </Panel>
      </div>

      <Panel title="After the event">
        <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}><tbody>
          {d.after.map((a, i) => (
            <tr key={a.key} style={i ? line : undefined}>
              <td className="py-2 pr-2">{a.label}</td>
              <td className="py-2 pr-2">
                {edit && a.key === "feedback" && <select aria-label={a.label} style={{ ...inputStyle, width: 120 }} value={w.feedback} onChange={e => save({ feedback: e.target.value })}>{Object.entries(FEEDBACK).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
                {edit && a.key === "photos" && <span className="flex gap-2"><input aria-label="Photos added" inputMode="numeric" style={{ ...inputStyle, width: 80 }} defaultValue={w.photos ?? ""} placeholder="How many" onBlur={e => { if (e.target.value !== String(w.photos ?? "")) save({ photos: e.target.value }); }} /><input aria-label="Photo library link" style={{ ...inputStyle, width: 200 }} defaultValue={w.photosLink ?? ""} placeholder="Link to the library" onBlur={blurSave("photosLink")} /></span>}
                {edit && a.key === "caseStudy" && <select aria-label={a.label} style={{ ...inputStyle, width: 150 }} value={w.caseStudy} onChange={e => save({ caseStudy: e.target.value })}>{Object.entries(CASE_STUDY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
                {edit && a.key === "carbon" && <select aria-label={a.label} style={{ ...inputStyle, width: 120 }} value={w.carbon} onChange={e => save({ carbon: e.target.value })}>{Object.entries(CARBON).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
                {a.key === "rebook" && (d.rebook ? <a href={`/events/${d.rebook.id}`} className="text-sm" style={{ color: "var(--nl-accent)" }}>{d.rebook.name}</a> : d.canEdit && <Button kind="outline" icon={Repeat} onClick={() => { if (window.confirm("Pencil this event for the same weekdays next year? Its suppliers, budget, site plans, contacts and checklist come across; bookings, funds and invoices don't.")) void call("POST", { action: "rebook" }); }}>Pencil next year</Button>)}
                {a.key === "photos" && !edit && w.photosLink && <a href={w.photosLink} target="_blank" rel="noreferrer" className="text-xs" style={{ color: "var(--nl-accent)" }}>Open the library</a>}
              </td>
              <td className="py-2 text-right">{chip(a.value, a.tone)}</td>
            </tr>
          ))}
        </tbody></table>
        {edit && <label className="flex flex-col gap-1 text-xs mt-2">Testimonial (for the website and tenders)<textarea style={inputStyle} rows={2} defaultValue={w.testimonial ?? ""} onBlur={blurSave("testimonial")} /></label>}
        {!edit && w.testimonial && <blockquote className="text-sm m-0 mt-2 pl-3" style={{ borderLeft: "3px solid var(--nl-border)" }}>{w.testimonial}</blockquote>}
        {d.rebook && <p className="text-xs m-0 mt-2" style={muted}>Follow next year up in BD: the pencilled event shows on the events list and the BD pipeline.</p>}
      </Panel>

      {!closed && d.canClose && (
        <Panel title="Close the event">
          {d.blockers.length ? <ul className="text-sm m-0 pl-5">{d.blockers.map(b => <li key={b}>{b}</li>)}</ul> : <p className="text-sm m-0">Ready to close. Finance get the margin and score; the event moves to Closed.</p>}
          <div className="flex justify-end mt-2"><Button icon={Lock} disabled={d.blockers.length > 0} onClick={async () => { if (window.confirm(`Close this event with a ${d.margin.pct ?? "–"}% margin?`) && (await call("POST", { action: "close" }))) onStatus?.(); }}>Close the event</Button></div>
        </Panel>
      )}
    </div>
  );
}
