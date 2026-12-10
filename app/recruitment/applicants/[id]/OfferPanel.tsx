"use client";

// Offer and onboarding (build plan stage 5, 10 Dec 2026): write the offer from the company's letter and
// contract templates, a director approves, send it to sign on their own link; then the onboarding
// checklist (right to work, references, new starter form, policies, kit and PPE, induction) and, from
// the start date, their staff record and staff file.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import type { RecOfferPanel } from "@/lib/recruitmentOffers";
import { fillOffer } from "@/lib/recruitmentCore";
import { Badge, Btn, Panel, day, field, fieldStyle, muted, shortDay } from "../../recUi";

type Data = RecOfferPanel & { staffFiles: { id: number; kind: string; name: string; createdAt: string }[] };
type Offer = Data["offers"][number];
type Draft = { offerId: number | null; jobTitle: string; salary: string; hours: string; startDate: string; probation: string; letter: string; contract: string };

const TONE: Record<string, "good" | "warn" | "bad" | "none"> = { accepted: "good", approved: "good", pending: "warn", sent: "warn", sent_back: "bad", declined: "bad", withdrawn: "none", draft: "none" };
const ukLong = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export default function OfferPanel({ applicantId, onChange }: { applicantId: number; onChange: () => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [showText, setShowText] = useState<number | null>(null);
  const [ref, setRef] = useState({ name: "", email: "", relationship: "", reply: "", manual: false });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [back, setBack] = useState<{ offerId: number; note: string } | null>(null);

  const get = useCallback(() => fetch(`/api/recruitment/applicants/${applicantId}/offer`, { cache: "no-store" }).then(r => (r.ok ? (r.json() as Promise<Data>) : null)).catch(() => null), [applicantId]);
  const load = async () => { const x = await get(); if (x) setD(x); };
  useEffect(() => {
    let on = true;
    get().then(x => { if (on && x) setD(x); });
    return () => { on = false; };
  }, [get]);

  const post = async (b: Record<string, unknown>) => {
    setBusy(true);
    const r = await fetch(`/api/recruitment/applicants/${applicantId}/offer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
    const x = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { await alertDialog(x.error ?? "That didn't work."); return false; }
    await load(); onChange();
    return x as Record<string, unknown>;
  };
  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const fd = new FormData(); fd.append("file", f);
    setBusy(true);
    const r = await fetch(`/api/recruitment/applicants/${applicantId}/offer`, { method: "POST", body: fd });
    const x = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return alertDialog(x.error ?? "That didn't work.");
    load(); onChange();
  };
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); await alertDialog("Link copied."); } catch { await alertDialog(text); }
  };

  if (!d) return null;
  const live = d.offers.find(o => ["draft", "pending", "sent_back", "approved", "sent", "accepted"].includes(o.status));
  const tpl = (kind: string) => d.templates.find(t => t.kind === kind)?.body ?? "";
  const start = (o?: Offer): Draft => o
    ? { offerId: o.id, jobTitle: o.jobTitle, salary: o.salary, hours: o.hours ?? "", startDate: o.startDate, probation: o.probation, letter: o.letter, contract: o.contract }
    : { offerId: null, jobTitle: d.defaults.jobTitle, salary: d.defaults.salary, hours: d.defaults.hours ?? "", startDate: "", probation: "", letter: "", contract: "" };
  const fill = (x: Draft, which: "both" | "offer" | "contract", tplOffer = tpl("offer"), tplContract = tpl("contract")) => {
    const v = { ...d.defaults, jobTitle: x.jobTitle, salary: x.salary || "[salary]", hours: x.hours || null, startDate: x.startDate ? `${x.startDate}T12:00:00Z` : new Date().toISOString(), probation: x.probation || "[probation]" };
    return { ...x, ...(which !== "contract" ? { letter: fillOffer(tplOffer, v) } : {}), ...(which !== "offer" ? { contract: fillOffer(tplContract, v) } : {}) };
  };
  const ob = d.onboarding;

  return (
    <Panel title="Offer and onboarding" note={live ? undefined : "Offers are written from the company's templates and need a director's approval before they're sent."}
      actions={!live && !draft ? <Btn onClick={() => setDraft(start())}>Make an offer</Btn> : undefined}>
      {draft && (
        <div className="space-y-2 mb-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs" style={muted}>Job title<input className={field} style={fieldStyle} value={draft.jobTitle} maxLength={120} onChange={e => setDraft({ ...draft, jobTitle: e.target.value })} /></label>
            <label className="text-xs" style={muted}>Salary<input className={field} style={fieldStyle} value={draft.salary} maxLength={120} placeholder="e.g. £32,000 a year" onChange={e => setDraft({ ...draft, salary: e.target.value })} /></label>
            <label className="text-xs" style={muted}>Hours<input className={field} style={fieldStyle} value={draft.hours} maxLength={120} placeholder="e.g. 40 a week, Monday to Friday" onChange={e => setDraft({ ...draft, hours: e.target.value })} /></label>
            <label className="text-xs" style={muted}>Start date<input type="date" min={d.today} className={field} style={fieldStyle} value={draft.startDate} onChange={e => setDraft({ ...draft, startDate: e.target.value })} /></label>
            <label className="text-xs sm:col-span-2" style={muted}>Probation (for this person and role)<input className={field} style={fieldStyle} value={draft.probation} maxLength={120} placeholder="e.g. 3 months, 6 months, or none" onChange={e => setDraft({ ...draft, probation: e.target.value })} /></label>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <select aria-label="Offer letter template" className="text-xs rounded px-2 py-1 border" style={fieldStyle} defaultValue="" onChange={e => { const t = d.templates.find(x => String(x.id) === e.target.value); if (t) setDraft(fill(draft, t.kind === "contract" ? "contract" : "offer", t.body, t.body)); }}>
              <option value="">Fill from a template…</option>{d.templates.map(t => <option key={t.id} value={t.id}>{t.kind === "contract" ? "Contract" : "Offer"}: {t.name}</option>)}
            </select>
            <Btn onClick={() => setDraft(fill(draft, "both"))}>Fill both from {d.company}&apos;s templates</Btn>
          </div>
          <label className="block text-xs" style={muted}>Offer letter (replace every [square bracket])<textarea className={field} style={{ ...fieldStyle, minHeight: 220 }} value={draft.letter} onChange={e => setDraft({ ...draft, letter: e.target.value })} /></label>
          <label className="block text-xs" style={muted}>Contract summary<textarea className={field} style={{ ...fieldStyle, minHeight: 220 }} value={draft.contract} onChange={e => setDraft({ ...draft, contract: e.target.value })} /></label>
          <div className="flex gap-2">
            <Btn kind="primary" disabled={busy} onClick={async () => { if (await post({ action: "save", ...draft })) setDraft(null); }}>Save draft</Btn>
            <Btn onClick={() => setDraft(null)}>Cancel</Btn>
          </div>
        </div>
      )}

      {d.offers.length > 0 && (
        <ul className="m-0 p-0 list-none space-y-2">
          {d.offers.map(o => (
            <li key={o.id} className="border-t pt-2 first:border-t-0 first:pt-0" style={{ borderColor: "var(--psg-card-border)" }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-white font-semibold text-sm">{o.jobTitle}</span>
                <Badge tone={TONE[o.status] ?? "none"}>{o.statusLabel}</Badge>
              </div>
              <p className="text-xs m-0 mt-0.5" style={muted}>{o.salary}{o.hours ? ` · ${o.hours}` : ""} · starts {ukLong(o.startDate)} · probation {o.probation}</p>
              {o.decisionNote && <p className="text-xs m-0 mt-0.5" style={{ color: o.status === "sent_back" ? "#FFB4A8" : "var(--psg-muted)" }}>{o.decidedBy}: {o.decisionNote}</p>}
              {o.signedAt && <p className="text-xs m-0 mt-0.5" style={{ color: "#7FE0A8" }}>Signed by {o.signedName} on {day(o.signedAt)}</p>}
              {o.declinedAt && <p className="text-xs m-0 mt-0.5" style={{ color: "#FFB4A8" }}>Declined on {day(o.declinedAt)}{o.declineNote ? `: ${o.declineNote}` : ""}</p>}
              <div className="flex flex-wrap gap-2 mt-1.5">
                <Btn onClick={() => setShowText(showText === o.id ? null : o.id)}>{showText === o.id ? "Hide wording" : "Read it"}</Btn>
                {(o.status === "draft" || o.status === "sent_back") && <>
                  <Btn onClick={() => setDraft(start(o))}>Change</Btn>
                  <Btn kind="primary" disabled={busy} onClick={() => post({ action: "ask", offerId: o.id })}>Ask for approval</Btn>
                </>}
                {o.status === "pending" && (d.canApprove ? <>
                  <Btn kind="primary" disabled={busy} onClick={() => post({ action: "approve", offerId: o.id })}>Approve</Btn>
                  <Btn disabled={busy} onClick={() => setBack({ offerId: o.id, note: "" })}>Send back</Btn>
                </> : <span className="text-xs self-center" style={muted}>Waiting for {d.approverNames.join(" or ")}</span>)}
                {o.status === "approved" && <Btn kind="primary" disabled={busy} onClick={async () => { const x = await post({ action: "send", offerId: o.id }); if (x && !x.emailed) await alertDialog(`It's ready to sign, but wasn't emailed. Send them this link:\n${x.link}`); }}>Send to {d.name.split(" ")[0]} to sign</Btn>}
                {o.link && o.status === "sent" && <Btn onClick={() => copy(o.link!)}>Copy their link</Btn>}
                {["draft", "pending", "sent_back", "approved", "sent"].includes(o.status) && <Btn disabled={busy} onClick={async () => { if (await confirmDialog("Withdraw this offer? They won't be able to sign it.", { confirmLabel: "Withdraw", danger: true })) post({ action: "withdraw", offerId: o.id }); }}>Withdraw</Btn>}
              </div>
              {back?.offerId === o.id && (
                <div className="mt-2 flex gap-1.5">
                  <input aria-label="What needs changing" placeholder="What needs changing?" className={field} style={fieldStyle} value={back.note} maxLength={1000} onChange={e => setBack({ ...back, note: e.target.value })} />
                  <Btn disabled={busy || !back.note.trim()} onClick={async () => { if (await post({ action: "send_back", offerId: o.id, note: back.note })) setBack(null); }}>Send back</Btn>
                  <Btn onClick={() => setBack(null)}>Cancel</Btn>
                </div>
              )}
              {showText === o.id && (
                <div className="mt-2 text-xs text-white whitespace-pre-wrap rounded p-2 max-h-80 overflow-y-auto" style={{ background: "rgba(255,255,255,0.04)" }}>
                  {o.letter}{"\n\n────────\n\n"}{o.contract}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {ob && (
        <div className="mt-3 border-t pt-3" style={{ borderColor: "var(--psg-card-border)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <h3 className="text-sm font-bold text-white m-0">Onboarding · starts {ukLong(ob.startDate)}</h3>
            <span className="text-xs" style={muted}>{ob.items.filter(i => i.done).length} of {ob.items.length} done</span>
          </div>
          <ul className="m-0 p-0 list-none space-y-2 text-sm">
            {ob.items.map(i => (
              <li key={i.key}>
                <div className="flex items-start gap-2">
                  <input type="checkbox" aria-label={i.label} className="mt-1" checked={i.done} disabled={i.auto || busy}
                    onChange={e => post({ action: "item", key: i.key, done: e.target.checked, note: notes[i.key] ?? i.text })} />
                  <div className="min-w-0 flex-1">
                    <span className={i.done ? "text-white" : "text-white font-semibold"}>{i.label}</span>
                    {i.done && <span className="text-xs" style={muted}> · {i.by ? `${i.by}, ` : ""}{i.at ? shortDay(i.at) : ""}</span>}
                    <div className="text-xs" style={muted}>{i.text || i.note}</div>

                    {i.key === "right_to_work" && (
                      <div className="mt-1 flex flex-wrap gap-1.5 items-center">
                        {ob.rtwFiles.map(f => <a key={f.id} href={`/api/recruitment/files/${f.id}`} target="_blank" rel="noreferrer" className="text-xs no-underline" style={{ color: "#C9D2F0" }}>{f.name}</a>)}
                        {!i.done && <label className="text-xs font-bold px-2 py-0.5 border cursor-pointer" style={{ color: "#C9D2F0", borderColor: "#C9D2F0" }}>+ Add a copy<input type="file" className="hidden" accept=".pdf,image/*" onChange={upload} /></label>}
                      </div>
                    )}

                    {i.key === "references" && (
                      <div className="mt-1 space-y-1">
                        {ob.references.map(r => (
                          <div key={r.id} className="text-xs">
                            <span className="text-white">{r.name}</span>{r.relationship ? <span style={muted}> ({r.relationship})</span> : null}
                            {r.repliedAt ? <span style={{ color: "#7FE0A8" }}> · replied {shortDay(r.repliedAt)}</span> : <>
                              <span style={muted}> · {r.requestedAt ? `asked ${shortDay(r.requestedAt)}` : "not asked yet"}</span>
                              <button type="button" className="ml-2 bg-transparent border-0 p-0 text-xs" style={{ color: "#C9D2F0" }} onClick={() => post({ action: "request_ref", refId: r.id })}>Ask again</button>
                            </>}
                            {r.reply && <details className="mt-0.5"><summary className="cursor-pointer" style={{ color: "#C9D2F0" }}>Read it</summary><p className="m-0 mt-1 text-white whitespace-pre-wrap">{r.reply}</p></details>}
                          </div>
                        ))}
                        <div className="grid gap-1.5 sm:grid-cols-3">
                          <input aria-label="Referee name" placeholder="Referee's name" className={field} style={fieldStyle} value={ref.name} maxLength={120} onChange={e => setRef({ ...ref, name: e.target.value })} />
                          {!ref.manual && <input aria-label="Referee email" placeholder="Their email" className={field} style={fieldStyle} value={ref.email} maxLength={200} onChange={e => setRef({ ...ref, email: e.target.value })} />}
                          <input aria-label="Relationship" placeholder="e.g. Last manager" className={field} style={fieldStyle} value={ref.relationship} maxLength={120} onChange={e => setRef({ ...ref, relationship: e.target.value })} />
                        </div>
                        {ref.manual && <textarea aria-label="The reference" placeholder="The reference you had (phone call notes, a letter…)" className={field} style={{ ...fieldStyle, minHeight: 70 }} value={ref.reply} onChange={e => setRef({ ...ref, reply: e.target.value })} />}
                        <div className="flex flex-wrap gap-2">
                          <Btn disabled={busy || !ref.name.trim() || (ref.manual ? !ref.reply.trim() : !ref.email.trim())} onClick={async () => {
                            const x = await post({ action: "referee", name: ref.name, email: ref.manual ? "" : ref.email, relationship: ref.relationship, reply: ref.manual ? ref.reply : "" });
                            if (x) { setRef({ name: "", email: "", relationship: "", reply: "", manual: false }); if (!ref.manual && !x.emailed) await alertDialog(`Not emailed (email isn't set up for this address). Send them this link:\n${x.link}`); }
                          }}>{ref.manual ? "Add this reference" : "Ask for a reference"}</Btn>
                          <button type="button" className="bg-transparent border-0 text-xs" style={{ color: "#C9D2F0" }} onClick={() => setRef({ ...ref, manual: !ref.manual })}>{ref.manual ? "Ask by email instead" : "Had one another way?"}</button>
                        </div>
                      </div>
                    )}

                    {i.key === "starter_form" && !i.done && (
                      <div className="mt-1 flex flex-wrap gap-2 items-center text-xs">
                        <span style={muted}>{ob.formSentAt ? `Link sent ${shortDay(ob.formSentAt)}` : "Not sent yet"}</span>
                        <button type="button" className="bg-transparent border-0 p-0 text-xs" style={{ color: "#C9D2F0" }} onClick={() => copy(ob.formLink)}>Copy their link</button>
                        <button type="button" className="bg-transparent border-0 p-0 text-xs" style={{ color: "#C9D2F0" }} onClick={async () => { const x = await post({ action: "send_form" }); if (x && !x.emailed) await alertDialog(`Not emailed (email isn't set up for this address). Send them this link:\n${x.link}`); }}>Email it again</button>
                      </div>
                    )}
                    {i.key === "policies" && !ob.policies && <div className="text-xs mt-0.5" style={{ color: "#F2C46B" }}>No policies set up for {d.company} yet: add them in Templates and approvers.</div>}

                    {(i.key === "kit" || i.key === "induction") && (
                      <div className="mt-1 flex gap-1.5">
                        <input aria-label={`${i.label} notes`} placeholder={i.key === "kit" ? "e.g. Boots size 9, hi-vis L, ordered" : "e.g. Mon 9am with the workshop manager"} className={field} style={fieldStyle} maxLength={1000}
                          value={notes[i.key] ?? i.text} onChange={e => setNotes({ ...notes, [i.key]: e.target.value })} />
                        <Btn disabled={busy || (notes[i.key] ?? i.text) === i.text} onClick={() => post({ action: "item", key: i.key, done: i.done, note: notes[i.key] })}>Save</Btn>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-3 border-t pt-2 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
            {ob.staffAt ? (
              <>
                <p className="m-0 text-white">Staff record made {day(ob.staffAt)}{ob.staffUserId ? "" : ". Their Hub login invite is waiting for them to set a password"}.</p>
                <p className="m-0 text-xs" style={muted}>Payroll: {ob.financeDoneAt ? `added to Sage by ${ob.financeDoneBy ?? "Finance"} on ${shortDay(ob.financeDoneAt)}` : ob.financeSentAt ? "with Finance to add to Sage" : "waiting for their new starter form"}</p>
                {d.staffFiles.length > 0 && <ul className="m-0 mt-1 p-0 list-none text-xs space-y-0.5">{d.staffFiles.map(f => <li key={f.id}><a href={`/api/recruitment/staff-files/${f.id}`} target="_blank" rel="noreferrer" className="no-underline" style={{ color: "#C9D2F0" }}>{f.name}</a></li>)}</ul>}
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs" style={muted}>On {ukLong(ob.startDate)} they become a staff record (a Hub login and a staff file), and Finance gets their payroll details for Sage. Their right to work must be checked first.</span>
                {ob.startDate <= d.today && <Btn kind="primary" disabled={busy} onClick={() => post({ action: "make_staff" })}>Make staff record now</Btn>}
              </div>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
