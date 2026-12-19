"use client";

// Events stage 3.1 (19 Dec 2026, mock-up "On the day"): a run sheet per day, timed to the minute (time, what, where,
// who), with radio channels and site contacts beside it. Ready marks a sheet checked; sending to phones is stage 3.2.
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { RUN_STATUS, cleanTime, dayLabel, starterRows, type Channel, type RunRow } from "@/lib/eventOnDayCore";
import { inputStyle } from "../eventUi";
import OnDayByType, { type ByType } from "./OnDayByType";
import LiveIssues from "./LiveIssues";
import CrewHours from "./CrewHours";
import PublicInfoPanel from "./PublicInfo";

type Sheet = { id: number; day: string; status: string; notes: string | null; rows: RunRow[]; publishedAt: string | null; updatedAt: string; sentCount: number; changedSinceSent: boolean };
type Contact = { id: number; section: string; name: string; company: string | null; role: string | null; phone: string | null; email: string | null };
type Site = { contactId: number; radio: number | null; name: string; role: string | null; company: string | null; phone: string | null; email: string | null };
type Data = ByType & { event: string; days: { day: string; phase: string }[]; sheets: Sheet[]; channels: Channel[]; siteContacts: Site[]; contacts: Contact[]; canEdit: boolean; phones: { crew: number; withApp: number } | null };
const muted = { color: "var(--nl-text-muted)" } as const;
const line = { borderTop: "1px solid var(--nl-border)" } as const;
const field = { ...inputStyle, width: "100%", boxSizing: "border-box" } as const;
const blank = (): RunRow => ({ id: Math.random().toString(36).slice(2, 10), time: "", what: "", where: "", who: "", notes: "" });

export default function OnDayPanel({ eventId }: { eventId: number }) {
  const base = `/api/event-records/${eventId}/onday`;
  const [d, setD] = useState<Data | null>(null);
  const [day, setDay] = useState("");
  const [rows, setRows] = useState<RunRow[]>([]);
  const [notes, setNotes] = useState("");
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [modal, setModal] = useState<"channels" | "site" | "copy" | null>(null);
  const [chDraft, setChDraft] = useState<{ ch: string; label: string }[]>([]);
  const [siteDraft, setSiteDraft] = useState<{ contactId: number; radio: string }[]>([]);
  const [copyFrom, setCopyFrom] = useState("");

  const take = (j: Data, keepDay?: string) => {
    setD(j);
    const dd = keepDay && j.days.some(x => x.day === keepDay) ? keepDay : (j.days.find(x => x.day === new Date().toISOString().slice(0, 10)) ?? j.days.find(x => x.phase === "Live") ?? j.days[0])?.day ?? "";
    setDay(dd);
    const sh = j.sheets.find(x => x.day === dd);
    setRows(sh?.rows ?? []); setNotes(sh?.notes ?? ""); setDirty(false);
  };
  useEffect(() => {
    fetch(base).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) take(j); else setMsg({ ok: false, text: j.error ?? "Couldn't load the run sheets" }); }).catch(() => setMsg({ ok: false, text: "Couldn't load the run sheets" }));
  }, [base]);
  async function call(url: string, method: string, body?: unknown, keep = day) {
    setMsg(null);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg({ ok: false, text: j.error ?? "That didn't save" }); return false; }
    take(j, keep); return true;
  }
  if (!d) return msg ? <p role="alert" className="text-sm" style={{ color: "var(--nl-bad)" }}>{msg.text}</p> : <p className="text-sm" style={muted}>Loading…</p>;

  const sheet = d.sheets.find(x => x.day === day) ?? null;
  const phase = d.days.find(x => x.day === day)?.phase ?? "Event";
  const ro = !d.canEdit;
  const pick = (dd: string) => {
    if (dirty && !window.confirm("Leave without saving this run sheet?")) return;
    setDay(dd); const sh = d.sheets.find(x => x.day === dd); setRows(sh?.rows ?? []); setNotes(sh?.notes ?? ""); setDirty(false); setMsg(null);
  };
  const edit = (i: number, k: keyof RunRow, v: string) => { setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r))); setDirty(true); setMsg(null); };
  const save = (extra: Record<string, unknown> = {}) => call(`${base}/sheets`, "PUT", { day, rows, notes, ...extra }).then(ok => ok && setMsg({ ok: true, text: extra.status === "ready" ? "Saved and marked Ready" : "Saved" }));
  async function sendToPhones() {
    const ph = d!.phones;
    if (!window.confirm(ph?.withApp ? `Send ${dayLabel(day)} to the phones of ${ph.withApp} crew on this event?` : "No crew on this event have the app yet. Send it anyway, so it's there when they do?")) return;
    setMsg(null);
    const r = await fetch(`${base}/sheets`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ day, send: true }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg({ ok: false, text: j.error ?? "That didn't send" }); return; }
    take(j, day);
    setMsg({ ok: true, text: `Sent to ${j.sent.sent} phone${j.sent.sent === 1 ? "" : "s"}${j.sent.noLogin ? `. ${j.sent.noLogin} crew don't have the app yet` : ""}.` });
  }
  async function print() {
    const { buildRunSheetPdf } = await import("@/lib/eventRunSheetPdf");
    const doc = await buildRunSheetPdf({ event: d!.event, day, status: sheet?.status ?? "draft", notes: notes || null, rows: rows.filter(r => r.what && cleanTime(r.time)).map(r => ({ ...r, time: cleanTime(r.time)! })).sort((a, b) => a.time.localeCompare(b.time)), channels: d!.channels, site: d!.siteContacts });
    doc.save(`${d!.event} run sheet ${day}.pdf`.replace(/[\\/:*?"<>|]+/g, "-"));
  }

  return (
    <div className="flex flex-wrap gap-4 items-start">
      <div className="flex flex-col gap-3" style={{ flex: "1 1 560px", minWidth: 0 }}>
        {d.days.length === 0 ? (
          <Panel title="Run sheets"><p className="text-sm m-0" style={muted}>{ro ? "No run sheets are ready yet." : "Add the build, live and de-rig dates on the Overview first: each day gets its own run sheet."}</p></Panel>
        ) : (
          <>
            <div className="flex flex-wrap gap-1" role="tablist" aria-label="Days">
              {d.days.map(x => { const sh = d.sheets.find(s => s.day === x.day); return (
                <button key={x.day} type="button" role="tab" aria-selected={x.day === day} onClick={() => pick(x.day)} className="nl-focus text-xs" style={{ padding: "6px 10px", border: "1px solid var(--nl-border)", background: x.day === day ? "var(--nl-accent, #8fa2ff)" : "transparent", color: x.day === day ? "#000c3b" : "inherit", fontWeight: x.day === day ? 700 : 500, cursor: "pointer" }}>
                  {dayLabel(x.day, false)}<span style={{ opacity: 0.75 }}>{` · ${x.phase}`}</span>{sh ? (sh.status === "ready" ? " ✓" : " ·") : ""}
                </button>
              ); })}
            </div>
            <Panel title={`Run sheet: ${dayLabel(day)}`}>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <Chip tone={sheet?.status === "ready" ? "good" : undefined}>{sheet ? RUN_STATUS[sheet.status as keyof typeof RUN_STATUS] ?? sheet.status : "Not started"}</Chip>
                <span className="text-xs" style={muted}>{phase}</span>
                {sheet?.publishedAt && <Chip tone={sheet.changedSinceSent ? "warn" : "good"}>{sheet.changedSinceSent ? "Changed since sent" : `Sent to phones ${new Date(sheet.publishedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}`}</Chip>}
                <span className="ml-auto flex flex-wrap gap-2">
                  {rows.length > 0 && <Button kind="outline" onClick={() => void print()}>Print</Button>}
                  {!ro && d.sheets.some(s => s.day !== day) && <Button kind="outline" onClick={() => { setCopyFrom(d.sheets.find(s => s.day !== day)!.day); setModal("copy"); }}>Copy another day</Button>}
                  {!ro && <Button kind="outline" disabled={!dirty} onClick={() => void save()}>{dirty ? "Save" : "Saved"}</Button>}
                  {!ro && sheet?.status !== "ready" && <Button disabled={!rows.length} onClick={() => void save({ status: "ready" })}>Mark Ready</Button>}
                  {!ro && sheet?.status === "ready" && <Button kind="outline" onClick={() => void save({ status: "draft" })}>Back to Draft</Button>}
                  {!ro && sheet?.status === "ready" && (!sheet.publishedAt || sheet.changedSinceSent) && <Button disabled={dirty} onClick={() => void sendToPhones()}>{sheet.publishedAt ? "Send again" : "Send to phones"}</Button>}
                </span>
              </div>
              {msg && <p role={msg.ok ? "status" : "alert"} className="text-sm m-0 mb-2" style={{ color: msg.ok ? "var(--nl-good)" : "var(--nl-bad)" }}>{msg.text}</p>}
              {rows.length === 0 ? (
                <div className="flex flex-col gap-2 items-start">
                  <p className="text-sm m-0" style={muted}>{ro ? "Nothing on this day's run sheet yet." : "No run sheet for this day yet."}</p>
                  {!ro && <div className="flex gap-2"><Button kind="outline" onClick={() => { setRows(starterRows(phase)); setDirty(true); }}>Start with the usual lines</Button><Button kind="outline" icon={Plus} onClick={() => { setRows([blank()]); setDirty(true); }}>Add a line</Button></div>}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 620 }}>
                    <thead><tr className="nl-caps text-left">{["Time", "What", "Where", "Who", ""].map((h, i) => <th key={i} className="py-1 pr-2 font-normal" style={i === 0 ? { width: 78 } : i === 4 ? { width: 28 } : undefined}>{h}</th>)}</tr></thead>
                    <tbody>{rows.map((r, i) => (
                      <tr key={r.id} style={line}>
                        {ro ? (
                          <><td className="py-2 pr-2 font-semibold">{r.time}</td><td className="py-2 pr-2">{r.what}{r.notes && <div className="text-xs" style={muted}>{r.notes}</div>}</td><td className="py-2 pr-2">{r.where}</td><td className="py-2 pr-2">{r.who}</td><td /></>
                        ) : (
                          <>
                            <td className="py-1 pr-2"><input aria-label="Time" placeholder="13:30" inputMode="numeric" style={{ ...field, fontWeight: 700 }} value={r.time} onChange={e => edit(i, "time", e.target.value)} onBlur={e => { const t = cleanTime(e.target.value); if (t && t !== r.time) edit(i, "time", t); }} /></td>
                            <td className="py-1 pr-2"><input aria-label="What" style={field} value={r.what} onChange={e => edit(i, "what", e.target.value)} />{(r.notes || i === rows.length - 1) && <input aria-label="Notes" placeholder="Notes (optional)" style={{ ...field, marginTop: 4, fontSize: 12 }} value={r.notes} onChange={e => edit(i, "notes", e.target.value)} />}</td>
                            <td className="py-1 pr-2"><input aria-label="Where" style={field} value={r.where} onChange={e => edit(i, "where", e.target.value)} /></td>
                            <td className="py-1 pr-2"><input aria-label="Who" style={field} value={r.who} onChange={e => edit(i, "who", e.target.value)} /></td>
                            <td className="py-1"><button type="button" aria-label={`Remove the ${r.time || "new"} line`} onClick={() => { setRows(rows.filter((_, j) => j !== i)); setDirty(true); }} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer" }}><Trash2 size={14} /></button></td>
                          </>
                        )}
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              {!ro && rows.length > 0 && <div className="mt-2"><Button kind="outline" icon={Plus} onClick={() => { setRows([...rows, blank()]); setDirty(true); }}>Add a line</Button><span className="text-xs ml-3" style={muted}>Lines sort into time order when you save.</span></div>}
              {(!ro || notes) && <label className="flex flex-col text-xs gap-1 mt-3">Notes for the day<textarea rows={2} disabled={ro} style={{ ...field, padding: "8px 10px", minHeight: 0 }} value={notes} onChange={e => { setNotes(e.target.value); setDirty(true); }} /></label>}
              {!ro && sheet && !sheet.publishedAt && <div className="mt-3"><button type="button" className="text-xs" style={{ ...muted, background: "none", border: 0, cursor: "pointer", padding: 0, textDecoration: "underline" }} onClick={() => { if (window.confirm("Delete this day's run sheet?")) void call(`${base}/sheets?day=${day}`, "DELETE"); }}>Delete this day&apos;s run sheet</button></div>}
            </Panel>
          </>
        )}
        {day && <LiveIssues key={day} eventId={eventId} day={day} canEdit={d.canEdit} />}
        {day && d.canEdit && <CrewHours key={`h${day}`} eventId={eventId} day={day} />}
        {d.canEdit && <PublicInfoPanel eventId={eventId} />}
        {(d.canEdit || d.lineup.length > 0 || d.cues.length > 0 || d.artwork.length > 0) && <OnDayByType key={d.type.key} eventId={eventId} d={d} days={d.days} canEdit={d.canEdit} onSaved={j => { const nd = j as Data; setD(nd); const sh = nd.sheets.find(x => x.day === day); if (!dirty) { setRows(sh?.rows ?? []); setNotes(sh?.notes ?? ""); } }} />}
      </div>

      <div className="flex flex-col gap-4" style={{ flex: "1 1 260px", maxWidth: 360 }}>
        <Panel title="Radio channels">
          {d.channels.length === 0 ? <p className="text-sm m-0" style={muted}>No channels set.</p> : d.channels.map(c => <div key={c.ch} className="flex gap-3 py-1 text-sm" style={line}><strong style={{ width: 44 }}>{`Ch ${c.ch}`}</strong><span>{c.label}</span></div>)}
          {!ro && <div className="mt-3"><Button kind="outline" onClick={() => { setChDraft(d.channels.length ? d.channels.map(c => ({ ch: String(c.ch), label: c.label })) : [{ ch: "1", label: "Site and production" }, { ch: "2", label: "Security and stewards" }, { ch: "3", label: "Stage" }, { ch: "4", label: "Medical" }]); setModal("channels"); }}>{d.channels.length ? "Change" : "Set the channels"}</Button></div>}
        </Panel>
        <Panel title="Site contacts">
          {d.siteContacts.length === 0 ? <p className="text-sm m-0" style={muted}>None picked yet. They show on crew phones on the day.</p> : d.siteContacts.map(s => (
            <div key={s.contactId} className="py-1 text-sm" style={line}>
              <div className="flex justify-between gap-2"><span className="font-semibold">{s.role || s.company || "Contact"}</span>{s.radio && <span className="text-xs" style={muted}>{`Ch ${s.radio}`}</span>}</div>
              <div style={muted}>{[s.name, s.phone].filter(Boolean).join(" · ")}</div>
            </div>
          ))}
          {!ro && <div className="mt-3"><Button kind="outline" onClick={() => { setSiteDraft(d.siteContacts.map(s => ({ contactId: s.contactId, radio: s.radio ? String(s.radio) : "" }))); setModal("site"); }}>Pick site contacts</Button></div>}
        </Panel>
        <p className="text-xs m-0" style={muted}>{d.phones ? `${d.phones.crew} crew on this event (booked, or on the team); ${d.phones.withApp} with the app. ` : ""}Send to phones puts a Ready day in their crew app with the radio channels and site contacts, saved for no signal. Changes reach phones when you send again.</p>
      </div>

      {modal === "channels" && (
        <Modal title="Radio channels" onClose={() => setModal(null)}>
          <div className="nl-scope flex flex-col gap-2">
            {chDraft.map((c, i) => (
              <div key={i} className="grid gap-2 items-end" style={{ gridTemplateColumns: "70px minmax(0,1fr) 28px" }}>
                <label className="flex flex-col text-xs gap-1">Ch<input type="number" min={1} max={99} style={field} value={c.ch} onChange={e => setChDraft(chDraft.map((x, j) => (j === i ? { ...x, ch: e.target.value } : x)))} /></label>
                <label className="flex flex-col text-xs gap-1">For<input style={field} value={c.label} onChange={e => setChDraft(chDraft.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /></label>
                <button type="button" aria-label="Remove" onClick={() => setChDraft(chDraft.filter((_, j) => j !== i))} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer" }}><Trash2 size={14} /></button>
              </div>
            ))}
            {chDraft.length < 16 && <div><Button kind="outline" icon={Plus} onClick={() => setChDraft([...chDraft, { ch: String(Math.max(0, ...chDraft.map(c => Number(c.ch) || 0)) + 1), label: "" }])}>Add a channel</Button></div>}
            <div className="flex justify-end gap-2 mt-2"><Button kind="outline" onClick={() => setModal(null)}>Cancel</Button><Button onClick={() => void call(base, "PUT", { channels: chDraft }).then(ok => ok && setModal(null))}>Save</Button></div>
          </div>
        </Modal>
      )}
      {modal === "site" && (
        <Modal title="Site contacts" onClose={() => setModal(null)}>
          <div className="nl-scope flex flex-col gap-2">
            <p className="text-xs m-0" style={muted}>From the event&apos;s Contacts. Tick who crew should see on the day, and their radio channel.</p>
            {d.contacts.length === 0 ? <p className="text-sm m-0">Add people in Contacts first.</p> : (
              <div style={{ maxHeight: "55vh", overflowY: "auto" }}>
                {d.contacts.map(c => { const on = siteDraft.find(x => x.contactId === c.id); return (
                  <div key={c.id} className="flex items-center gap-2 py-1 text-sm" style={line}>
                    <input type="checkbox" aria-label={`Show ${c.name} on crew phones`} checked={!!on} onChange={e => setSiteDraft(e.target.checked ? [...siteDraft, { contactId: c.id, radio: "" }] : siteDraft.filter(x => x.contactId !== c.id))} />
                    <span className="flex-1">{c.name}<span style={muted}>{[c.role, c.company].filter(Boolean).length ? ` · ${[c.role, c.company].filter(Boolean).join(", ")}` : ""}</span></span>
                    {on && <select aria-label={`${c.name}'s radio channel`} style={{ ...inputStyle, width: 90 }} value={on.radio} onChange={e => setSiteDraft(siteDraft.map(x => (x.contactId === c.id ? { ...x, radio: e.target.value } : x)))}><option value="">No radio</option>{d.channels.map(ch => <option key={ch.ch} value={ch.ch}>{`Ch ${ch.ch}`}</option>)}</select>}
                  </div>
                ); })}
              </div>
            )}
            <div className="flex justify-end gap-2 mt-2"><Button kind="outline" onClick={() => setModal(null)}>Cancel</Button><Button onClick={() => void call(base, "PUT", { siteContacts: siteDraft }).then(ok => ok && setModal(null))}>Save</Button></div>
          </div>
        </Modal>
      )}
      {modal === "copy" && (
        <Modal title={`Copy another day into ${dayLabel(day)}`} onClose={() => setModal(null)}>
          <div className="nl-scope flex flex-col gap-3">
            <label className="flex flex-col text-xs gap-1">Copy from<select style={field} value={copyFrom} onChange={e => setCopyFrom(e.target.value)}>{d.sheets.filter(s => s.day !== day).map(s => <option key={s.day} value={s.day}>{`${dayLabel(s.day)} (${s.rows.length} lines)`}</option>)}</select></label>
            <p className="text-xs m-0" style={muted}>{rows.length ? "This replaces the lines on this day. " : ""}It comes in as a Draft to check.</p>
            <div className="flex justify-end gap-2"><Button kind="outline" onClick={() => setModal(null)}>Cancel</Button><Button onClick={() => void call(`${base}/sheets`, "PUT", { day, copyFrom }).then(ok => ok && setModal(null))}>Copy</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
