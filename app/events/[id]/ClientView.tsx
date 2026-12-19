"use client";

// Events stage 4.2: the event's Client view section, for the team. Who logs in to see the event (everyone with a
// client login at the client company, plus anyone let in by email, such as a venue or planner), what's shared for
// them to sign off, comment on or read, the key dates they see, and messages. Their fund and invoices to approve
// come from Client funds.
import { useEffect, useState } from "react";
import { Paperclip, Plus, Send, Trash2 } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { inputStyle } from "../eventUi";

type Show = { line: string; label: string; tone: "good" | "warn" | "bad" | "plain" };
type Item = { id: number; title: string; kind: string; kindLabel: string; note: string | null; fileName: string | null; status: string; decidedBy: string | null; comment: string | null; show: Show };
type Data = {
  canEdit: boolean; client: { id: number; name: string } | null;
  companyLogins: { id: number; name: string; email: string }[];
  access: { id: number; name: string; email: string; kind: string; state: "login" | "invited" | "none" | "staff" }[];
  items: Item[]; customDates: { label: string; date: string; time: string | null }[];
  messages: { id: number; fromClient: boolean; name: string; body: string; at: string }[];
  invite?: string; emailed?: boolean; told?: boolean;
};
const muted = { color: "var(--nl-text-muted)" } as const;
const line = { borderTop: "1px solid var(--nl-border)" } as const;
const dmt = (d: string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const toDataUrl = (file: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(file); });
const STATE = { login: { label: "Has a login", tone: "good" }, invited: { label: "Invited", tone: "warn" }, none: { label: "No login yet", tone: "bad" }, staff: { label: "Staff login", tone: "bad" } } as const;

export default function ClientViewPanel({ eventId }: { eventId: number }) {
  const base = `/api/event-records/${eventId}/client`;
  const [d, setD] = useState<Data | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [modal, setModal] = useState<null | "access" | "item" | "dates">(null);
  const [reply, setReply] = useState("");
  useEffect(() => {
    fetch(base).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setMsg(j.error ?? "Couldn't load the client view"); }).catch(() => null);
  }, [base]);
  async function call(url: string, method: string, body?: unknown): Promise<Data | null> {
    setMsg(null); setNote(null);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "That didn't save"); return null; }
    setD(j);
    return j;
  }
  if (!d) return <Panel title="Client view"><p className="text-sm m-0" style={muted}>{msg ?? "Loading…"}</p></Panel>;
  const close = () => { setModal(null); setMsg(null); };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm m-0" style={muted}>The client logs in with the same client login as TWS clients and sees what&apos;s shared below, the key dates, their event fund (approving invoices over the limit in Client funds) and messages with you.</p>
      {msg && !modal && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{msg}</p>}
      {note && <p role="status" className="text-sm m-0" style={{ color: "var(--nl-good)" }}>{note}</p>}
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
        <Panel title="Who can log in">
          {d.canEdit && <div className="flex justify-end mb-2"><Button icon={Plus} onClick={() => setModal("access")}>Let someone in</Button></div>}
          {!d.client && <p className="text-xs m-0 mb-2" style={{ color: "var(--nl-warn)" }}>No client company is set on this event: set it in Edit so the client&apos;s own logins see it. People let in by email still can.</p>}
          {d.companyLogins.length + d.access.length === 0 ? <p className="text-sm m-0" style={muted}>Nobody yet.</p> : (
            <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}><tbody>
              {d.companyLogins.map(u => <tr key={`u${u.id}`} style={line}><td className="py-2 pr-2"><div className="font-semibold">{u.name}</div><div className="text-xs" style={muted}>{u.email}</div></td><td className="py-2 pr-2 text-xs" style={muted}>{d.client?.name}</td><td className="py-2"><Chip tone="good">Has a login</Chip></td><td /></tr>)}
              {d.access.map(a => (
                <tr key={`a${a.id}`} style={line}>
                  <td className="py-2 pr-2"><div className="font-semibold">{a.name}</div><div className="text-xs" style={muted}>{a.email}</div></td>
                  <td className="py-2 pr-2 text-xs" style={muted}>{a.kind === "venue_planner" ? "Venue or planner" : "Client"}</td>
                  <td className="py-2"><Chip tone={STATE[a.state].tone}>{STATE[a.state].label}</Chip></td>
                  <td className="py-2 text-right">{d.canEdit && <button type="button" aria-label={`Stop letting ${a.name} in`} style={{ background: "none", border: 0, cursor: "pointer", color: "var(--nl-text-muted)" }} onClick={() => { if (window.confirm(`Stop ${a.name} seeing this event?`)) void call(`${base}/access/${a.id}`, "DELETE"); }}><Trash2 size={15} /></button>}</td>
                </tr>
              ))}
            </tbody></table>
          )}
        </Panel>

        <Panel title="Key dates the client sees">
          <p className="text-xs m-0 mb-2" style={muted}>The build, opening and de-rig, and SAG meetings from Safety and licensing, show on their own. Add any others here.</p>
          {d.customDates.length === 0 ? <p className="text-sm m-0" style={muted}>No other dates.</p> : d.customDates.map((k, n) => <div key={n} className="flex justify-between py-2 text-sm" style={line}><span>{k.label}</span><span className="font-semibold">{new Date(`${k.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}{k.time ? `, ${k.time}` : ""}</span></div>)}
          {d.canEdit && <div className="mt-2"><Button kind="outline" onClick={() => setModal("dates")}>Edit key dates</Button></div>}
        </Panel>
      </div>

      <Panel title="Shared with the client">
        {d.canEdit && <div className="flex justify-end mb-2"><Button icon={Plus} onClick={() => setModal("item")}>Share something</Button></div>}
        {d.items.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing shared yet.</p> : (
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr className="nl-caps text-left"><th className="py-1 font-normal">What</th><th className="py-1 font-normal">For</th><th className="py-1 font-normal">Where it&apos;s up to</th><th /></tr></thead>
            <tbody>{d.items.map(i => (
              <tr key={i.id} style={line}>
                <td className="py-2 pr-2"><div className="font-semibold">{i.title}</div>{i.fileName && <a href={`${base}/items/${i.id}`} target="_blank" rel="noreferrer" className="text-xs flex items-center gap-1" style={{ color: "var(--nl-accent)" }}><Paperclip size={12} />{i.fileName}</a>}</td>
                <td className="py-2 pr-2">{i.kindLabel}</td>
                <td className="py-2 pr-2"><div className="flex items-center gap-2">{i.show.tone === "plain" ? <Chip>{i.show.line}</Chip> : <Chip tone={i.show.tone}>{i.status === "open" ? "Waiting" : i.show.label}</Chip>}{i.decidedBy && <span className="text-xs" style={muted}>{i.decidedBy}</span>}</div>{i.comment && <div className="text-xs mt-1" style={{ whiteSpace: "pre-wrap" }}>{`“${i.comment}”`}</div>}</td>
                <td className="py-2 text-right">{d.canEdit && <button type="button" aria-label={`Take ${i.title} off`} style={{ background: "none", border: 0, cursor: "pointer", color: "var(--nl-text-muted)" }} onClick={() => { if (window.confirm(`Take ${i.title} off the client view?`)) void call(`${base}/items/${i.id}`, "DELETE"); }}><Trash2 size={15} /></button>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Panel>

      <Panel title="Messages with the client">
        <div className="flex flex-col gap-2" style={{ maxHeight: 360, overflowY: "auto" }}>
          {d.messages.length === 0 ? <p className="text-sm m-0" style={muted}>No messages yet.</p> : d.messages.map(m => (
            <div key={m.id} className="text-sm p-2" style={{ border: "1px solid var(--nl-border)", background: m.fromClient ? "var(--nl-surface-2, transparent)" : "transparent", marginLeft: m.fromClient ? 0 : 32, marginRight: m.fromClient ? 32 : 0 }}>
              <div className="text-xs" style={muted}>{`${m.name}${m.fromClient ? " (client)" : ""} · ${dmt(m.at)}`}</div>
              <div style={{ whiteSpace: "pre-wrap" }}>{m.body}</div>
            </div>
          ))}
        </div>
        {d.canEdit && (
          <form className="flex gap-2 mt-3 items-end" onSubmit={async e => { e.preventDefault(); if (reply.trim() && (await call(base, "POST", { message: { body: reply } }))) setReply(""); }}>
            <textarea aria-label="Message to the client" style={{ ...inputStyle, flex: 1 }} rows={2} value={reply} onChange={e => setReply(e.target.value)} placeholder="Write to the client" />
            <Button type="submit" icon={Send}>Send</Button>
          </form>
        )}
      </Panel>

      {modal === "access" && <AccessModal msg={msg} onClose={close} onSave={async b => { const j = await call(base, "POST", { access: b }); if (j) { setModal(null); setNote(j.told ? "They already had a client login: they'll see this event now." : j.emailed ? "Invitation emailed: they'll see the event once they've set up their login." : j.invite ? `Invitation made. Send them this link: ${window.location.origin}${j.invite}` : null); } }} />}
      {modal === "item" && <ItemModal msg={msg} onClose={close} onSave={async (b, file) => { if (await call(base, "POST", { item: b, file })) setModal(null); }} />}
      {modal === "dates" && <DatesModal initial={d.customDates} msg={msg} onClose={close} onSave={async dates => { if (await call(base, "PUT", { dates })) setModal(null); }} />}
    </div>
  );
}

function Err({ msg }: { msg: string | null }) { return msg ? <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{msg}</p> : null; }

function AccessModal({ msg, onClose, onSave }: { msg: string | null; onClose: () => void; onSave: (b: Record<string, string>) => void }) {
  const [f, setF] = useState({ name: "", email: "", kind: "client" });
  return (
    <Modal title="Let someone see the client view" onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave(f); }}>
        <label className="flex flex-col text-xs gap-1">Name<input style={inputStyle} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required /></label>
        <label className="flex flex-col text-xs gap-1">Email<input type="email" style={inputStyle} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} required /></label>
        <label className="flex flex-col text-xs gap-1">They are<select style={inputStyle} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="client">At the client</option><option value="venue_planner">The venue or planner</option></select></label>
        <p className="text-xs m-0" style={{ color: "var(--nl-text-muted)" }}>If they don&apos;t have a client login, they&apos;re invited to make one. A venue or planner sees this event only.</p>
        <Err msg={msg} />
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Let them in</Button></div>
      </form>
    </Modal>
  );
}

function ItemModal({ msg, onClose, onSave }: { msg: string | null; onClose: () => void; onSave: (b: Record<string, string>, file: { name: string; dataUrl: string } | null) => void }) {
  const [f, setF] = useState({ title: "", kind: "signoff", note: "" });
  const [file, setFile] = useState<{ name: string; dataUrl: string } | null>(null);
  return (
    <Modal title="Share with the client" onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave(f, file); }}>
        <label className="flex flex-col text-xs gap-1">What<input style={inputStyle} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Site plan v3" required /></label>
        <label className="flex flex-col text-xs gap-1">For them to<select style={inputStyle} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="signoff">Sign off</option><option value="comment">Comment on</option><option value="info">Read (for info)</option></select></label>
        <label className="flex flex-col text-xs gap-1">A note for them<textarea style={inputStyle} rows={3} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></label>
        <label className="flex flex-col text-xs gap-1">File (PDF or picture)<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={async e => { const x = e.target.files?.[0]; setFile(x ? { name: x.name, dataUrl: await toDataUrl(x) } : null); }} /></label>
        <Err msg={msg} />
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Share</Button></div>
      </form>
    </Modal>
  );
}

function DatesModal({ initial, msg, onClose, onSave }: { initial: { label: string; date: string; time: string | null }[]; msg: string | null; onClose: () => void; onSave: (d: { label: string; date: string; time: string }[]) => void }) {
  const [rows, setRows] = useState(initial.length ? initial.map(r => ({ label: r.label, date: r.date, time: r.time ?? "" })) : [{ label: "", date: "", time: "" }]);
  const set = (n: number, k: "label" | "date" | "time", v: string) => setRows(rows.map((r, i) => (i === n ? { ...r, [k]: v } : r)));
  return (
    <Modal title="Key dates the client sees" onClose={onClose}>
      <form className="nl-scope flex flex-col gap-2" onSubmit={e => { e.preventDefault(); onSave(rows); }}>
        {rows.map((r, n) => (
          <div key={n} className="grid gap-2 items-end" style={{ gridTemplateColumns: "2fr 1.2fr 0.8fr auto" }}>
            <label className="flex flex-col text-xs gap-1">Date of<input style={inputStyle} value={r.label} onChange={e => set(n, "label", e.target.value)} placeholder="Final site plan" /></label>
            <label className="flex flex-col text-xs gap-1">Date<input type="date" style={inputStyle} value={r.date} onChange={e => set(n, "date", e.target.value)} /></label>
            <label className="flex flex-col text-xs gap-1">Time<input type="time" style={inputStyle} value={r.time} onChange={e => set(n, "time", e.target.value)} /></label>
            <button type="button" aria-label="Take this date off" style={{ background: "none", border: 0, cursor: "pointer", color: "var(--nl-text-muted)", paddingBottom: 8 }} onClick={() => setRows(rows.filter((_, i) => i !== n))}><Trash2 size={15} /></button>
          </div>
        ))}
        <div><Button kind="outline" icon={Plus} onClick={() => setRows([...rows, { label: "", date: "", time: "" }])}>Add a date</Button></div>
        <Err msg={msg} />
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Save</Button></div>
      </form>
    </Modal>
  );
}
