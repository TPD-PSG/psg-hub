"use client";

// Events stage 3.7 (mock-up "Public info · Fieldguide later"): the event's public page: opening times, site map,
// getting there and parking, FAQs and accessibility (each a draft until published) and last-minute updates.
import { useEffect, useState } from "react";
import { Copy, ExternalLink, Plus, Trash2 } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import type { Faq, PartKey, PublicInfo } from "@/lib/eventPublicCore";
import { inputStyle } from "../eventUi";

type Row = { key: PartKey; title: string; detail: string; status: "Published" | "Draft" };
type Data = { canEdit: boolean; info: PublicInfo; code: string | null; link: string | null; rows: Row[]; docs: { id: number; name: string; folder: string }[] };
const muted = { color: "var(--nl-text-muted)" } as const;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/London" });

export default function PublicInfoPanel({ eventId }: { eventId: number }) {
  const base = `/api/event-records/${eventId}/public`;
  const [d, setD] = useState<Data | null>(null);
  const [part, setPart] = useState<PartKey | null>(null);
  const [update, setUpdate] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    fetch(base).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setMsg(j.error ?? "Couldn't load the public page"); }).catch(() => null);
  }, [base]);
  async function call(method: string, body?: unknown, url = base): Promise<boolean> {
    setMsg(null);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "That didn't save"); return false; }
    setD(j);
    return true;
  }
  if (!d) return <Panel title="Public info"><p className="text-sm m-0" style={muted}>{msg ?? "Loading…"}</p></Panel>;
  const full = d.link && typeof window !== "undefined" ? `${window.location.origin}${d.link}` : d.link;

  return (
    <Panel title="Public info">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <Chip tone={d.info.live ? "good" : undefined}>{d.info.live ? "Page on" : "Page off"}</Chip>
        <span className="text-xs" style={muted}>Fieldguide later: this page until Fieldguide is live.</span>
        {d.canEdit && (
          <span className="ml-auto flex gap-2">
            {d.info.live && full && <Button kind="outline" icon={Copy} onClick={() => { void navigator.clipboard?.writeText(full); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied" : "Copy link"}</Button>}
            {d.info.live && d.link && <a href={d.link} target="_blank" rel="noreferrer"><Button kind="outline" icon={ExternalLink}>Open</Button></a>}
            <Button kind={d.info.live ? "outline" : undefined} onClick={() => void call("PUT", { live: !d.info.live })}>{d.info.live ? "Switch off" : "Switch the page on"}</Button>
          </span>
        )}
      </div>
      {msg && !part && <p role="alert" className="text-sm m-0 mb-2" style={{ color: "var(--nl-bad)" }}>{msg}</p>}
      <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
        <tbody>{d.rows.map(r => (
          <tr key={r.key} style={{ borderTop: "1px solid var(--nl-border)" }}>
            <td className="py-2 pr-2 font-semibold" style={{ width: "34%" }}>{d.canEdit ? <button type="button" className="nl-focus text-left" style={{ background: "none", border: 0, padding: 0, color: "var(--nl-text)", cursor: "pointer", fontWeight: 600 }} onClick={() => setPart(r.key)}>{r.title}</button> : r.title}</td>
            <td className="py-2 pr-2" style={muted}>{r.detail}</td>
            <td className="py-2 text-right"><Chip tone={r.status === "Published" ? "good" : undefined}>{r.status}</Chip></td>
          </tr>
        ))}
          <tr style={{ borderTop: "1px solid var(--nl-border)" }}>
            <td className="py-2 pr-2 font-semibold align-top">Last-minute updates</td>
            <td className="py-2" colSpan={2}>
              {d.info.updates.length === 0 && <span style={muted}>None yet. They show at the top of the page as soon as they&apos;re posted.</span>}
              {d.info.updates.slice(0, 5).map(u => (
                <div key={u.id} className="flex items-start gap-2 mb-1"><span className="text-xs whitespace-nowrap" style={{ ...muted, paddingTop: 2 }}>{when(u.at)}</span><span className="flex-1">{u.text}</span>
                  {d.canEdit && <button type="button" aria-label="Take this update off" title="Take off" onClick={() => void call("DELETE", undefined, `${base}?update=${u.id}`)} style={{ background: "none", border: 0, color: "var(--nl-text-muted)", cursor: "pointer" }}><Trash2 size={14} /></button>}
                </div>
              ))}
              {d.canEdit && (
                <form className="flex gap-2 mt-1" onSubmit={async e => { e.preventDefault(); if (await call("POST", { text: update })) setUpdate(""); }}>
                  <input aria-label="New update" placeholder="e.g. Car park B is full: use the park and ride" value={update} onChange={e => setUpdate(e.target.value)} maxLength={500} style={{ ...inputStyle, flex: 1 }} />
                  <Button type="submit" kind="outline" icon={Plus} disabled={!update.trim()}>Post</Button>
                </form>
              )}
            </td>
          </tr>
        </tbody>
      </table>
      {part && <PartModal part={part} d={d} msg={msg} onClose={() => { setPart(null); setMsg(null); }} onSave={async b => { if (await call("PUT", { part, ...b })) setPart(null); }} />}
    </Panel>
  );
}

function PartModal({ part, d, msg, onClose, onSave }: { part: PartKey; d: Data; msg: string | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void }) {
  const i = d.info;
  const [text, setText] = useState(part === "opening" ? i.opening.text : part === "travel" ? i.travel.text : "");
  const [docId, setDocId] = useState(i.map.docId ? String(i.map.docId) : "");
  const [items, setItems] = useState<Faq[]>(i.faqs.items.length ? i.faqs.items : [{ q: "", a: "" }]);
  const [access, setAccess] = useState(i.faqs.access);
  const body = () => (part === "map" ? { docId: docId ? Number(docId) : null } : part === "faqs" ? { items: items.filter(f => f.q.trim() && f.a.trim()), access } : { text });
  const title = d.rows.find(r => r.key === part)?.title ?? "";
  return (
    <Modal title={title} onClose={onClose}>
      <div className="nl-scope flex flex-col gap-3">
        {part === "opening" && <label className="flex flex-col text-xs gap-1">Opening times<textarea rows={3} style={inputStyle} value={text} onChange={e => setText(e.target.value)} placeholder={"Fri–Sun, 11:00–22:00\nLast entry 20:30"} /></label>}
        {part === "travel" && <label className="flex flex-col text-xs gap-1">Getting there and parking<textarea rows={7} style={inputStyle} value={text} onChange={e => setText(e.target.value)} placeholder="Trains, buses, park and ride, blue badge parking, drop-off point…" /></label>}
        {part === "map" && (
          d.docs.length === 0 ? <p className="text-sm m-0" style={muted}>Put the site map in the event&apos;s Documents (an image or PDF) and pick it here.</p>
            : <label className="flex flex-col text-xs gap-1">Site map<select style={inputStyle} value={docId} onChange={e => setDocId(e.target.value)}><option value="">Not picked</option>{d.docs.map(x => <option key={x.id} value={x.id}>{`${x.name} (${x.folder})`}</option>)}</select></label>
        )}
        {part === "faqs" && (
          <>
            <label className="flex flex-col text-xs gap-1">Accessibility<textarea rows={4} style={inputStyle} value={access} onChange={e => setAccess(e.target.value)} placeholder="Step-free routes, accessible toilets, viewing platform, quiet space, carers go free…" /></label>
            {items.map((f, n) => (
              <div key={n} className="flex flex-col gap-1" style={{ borderTop: "1px solid var(--nl-border)", paddingTop: 8 }}>
                <input aria-label={`Question ${n + 1}`} placeholder="Question" value={f.q} onChange={e => setItems(items.map((x, j) => (j === n ? { ...x, q: e.target.value } : x)))} style={inputStyle} />
                <textarea aria-label={`Answer ${n + 1}`} placeholder="Answer" rows={2} value={f.a} onChange={e => setItems(items.map((x, j) => (j === n ? { ...x, a: e.target.value } : x)))} style={inputStyle} />
              </div>
            ))}
            <div><Button kind="outline" icon={Plus} onClick={() => setItems([...items, { q: "", a: "" }])}>Add a question</Button></div>
          </>
        )}
        {msg && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{msg}</p>}
        <div className="flex gap-2 justify-end">
          <Button kind="outline" onClick={onClose}>Cancel</Button>
          <Button kind="outline" onClick={() => onSave({ ...body(), status: "draft" })}>Save as draft</Button>
          <Button onClick={() => onSave({ ...body(), status: "published" })}>Publish</Button>
        </div>
      </div>
    </Modal>
  );
}
