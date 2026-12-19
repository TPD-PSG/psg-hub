"use client";

// Events stage 3.1b (mock-up "On the day": "Same tab, set by the event type"): the line-up (artists, speakers,
// hosts and presenters) with Add to run sheet, the cue sheet with script and show-calling notes, and stand artwork
// sign-off. Which parts show, and what they're called, follow the event type.
import { useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { ACT_KINDS, ARTWORK_STATUS, CUE_DEPTS, SLIDES, cleanTime, dayLabel, type Act, type Artwork, type Cue } from "@/lib/eventOnDayCore";
import { inputStyle } from "../eventUi";

export type ByType = { type: { key: string; title: string; parts: ("lineup" | "cues" | "artwork")[]; lineupLabel: string; defaultKind: string }; lineup: Act[]; cues: Cue[]; artwork: Artwork[]; chase: { slides: number; artwork: number } };
const muted = { color: "var(--nl-text-muted)" } as const;
const line = { borderTop: "1px solid var(--nl-border)" } as const;
const f = { ...inputStyle, width: "100%", boxSizing: "border-box" } as const;
const nid = () => Math.random().toString(36).slice(2, 10);
const PART_LABEL = { cues: "Cue sheet and script", artwork: "Artwork sign-off" } as const;

export default function OnDayByType({ eventId, d, days, canEdit, onSaved }: { eventId: number; d: ByType; days: { day: string; phase: string }[]; canEdit: boolean; onSaved: (j: unknown, msg?: string) => void }) {
  const [part, setPart] = useState(d.type.parts[0]);
  const [lineup, setLineup] = useState<Act[]>(d.lineup);
  const [cues, setCues] = useState<Cue[]>(d.cues);
  const [artwork, setArtwork] = useState<Artwork[]>(d.artwork);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [openScript, setOpenScript] = useState<string | null>(null);
  const ro = !canEdit;
  const conf = d.type.key === "conference";

  async function put(body: unknown, okText: string) {
    setMsg(null);
    const r = await fetch(`/api/event-records/${eventId}/onday`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg({ ok: false, text: j.error ?? "That didn't save" }); return null; }
    setLineup(j.lineup); setCues(j.cues); setArtwork(j.artwork); setDirty(false);
    setMsg({ ok: true, text: okText }); onSaved(j); return j;
  }
  const save = () => put(part === "lineup" ? { lineup } : part === "cues" ? { cues } : { artwork }, "Saved");
  const change = <T,>(set: (v: T[]) => void, list: T[], i: number, patch: Partial<T>) => { set(list.map((x, j) => (j === i ? { ...x, ...patch } : x))); setDirty(true); setMsg(null); };
  const dayName = (x: string) => (x ? dayLabel(x, false) : "–");
  const label = (p: "lineup" | "cues" | "artwork") => (p === "lineup" ? d.type.lineupLabel : PART_LABEL[p]);

  return (
    <Panel title={d.type.title}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {d.type.parts.length > 1 && d.type.parts.map(p => <button key={p} type="button" aria-pressed={p === part} onClick={() => { if (dirty && !window.confirm("Leave without saving?")) return; setPart(p); setDirty(false); setMsg(null); setLineup(d.lineup); setCues(d.cues); setArtwork(d.artwork); }} className="nl-focus text-xs" style={{ padding: "6px 10px", border: "1px solid var(--nl-border)", background: p === part ? "var(--nl-accent, #8fa2ff)" : "transparent", color: p === part ? "#000c3b" : "inherit", fontWeight: p === part ? 700 : 500, cursor: "pointer" }}>{label(p)}</button>)}
        {conf && d.chase.slides > 0 && <Chip tone="warn">{`${d.chase.slides} slides awaited`}</Chip>}
        {d.chase.artwork > 0 && d.type.parts.includes("artwork") && <Chip tone="warn">{`${d.chase.artwork} artwork to approve`}</Chip>}
        {!ro && <span className="ml-auto"><Button kind="outline" disabled={!dirty} onClick={() => void save()}>{dirty ? "Save" : "Saved"}</Button></span>}
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className="text-sm m-0 mb-2" style={{ color: msg.ok ? "var(--nl-good)" : "var(--nl-bad)" }}>{msg.text}</p>}

      {part === "lineup" && (
        <div className="overflow-x-auto">
          {lineup.length === 0 && <p className="text-sm m-0 mb-2" style={muted}>{`No ${d.type.lineupLabel.toLowerCase()} yet.`}</p>}
          {lineup.length > 0 && (
            <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 760 }}>
              <thead><tr className="nl-caps text-left">{["Name", "", "Day", conf ? "Room" : "Stage", conf ? "Tech check" : "Line check", "On", "Off", ...(conf ? ["Slides"] : []), ""].map((h, i) => <th key={i} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
              <tbody>{lineup.map((a, i) => ro ? (
                <tr key={a.id} style={line}><td className="py-2 pr-2"><strong>{a.name}</strong>{a.org && <div className="text-xs" style={muted}>{a.org}</div>}</td><td className="py-2 pr-2 text-xs">{ACT_KINDS[a.kind as keyof typeof ACT_KINDS]}</td><td className="py-2 pr-2">{dayName(a.day)}</td><td className="py-2 pr-2">{a.stage}</td><td className="py-2 pr-2">{a.lineCheck}</td><td className="py-2 pr-2 font-semibold">{a.start}</td><td className="py-2 pr-2">{a.end}</td>{conf && <td className="py-2 pr-2 text-xs">{SLIDES[a.slides as keyof typeof SLIDES]}</td>}<td /></tr>
              ) : (
                <tr key={a.id} style={line}>
                  <td className="py-1 pr-2" style={{ minWidth: 150 }}><input aria-label="Name" style={f} value={a.name} onChange={e => change(setLineup, lineup, i, { name: e.target.value })} /><input aria-label="Company or band" placeholder={conf ? "Company" : "Notes"} style={{ ...f, marginTop: 4, fontSize: 12 }} value={conf ? a.org : a.notes} onChange={e => change(setLineup, lineup, i, conf ? { org: e.target.value } : { notes: e.target.value })} /></td>
                  <td className="py-1 pr-2"><select aria-label="Kind" style={{ ...f, width: 100 }} value={a.kind} onChange={e => change(setLineup, lineup, i, { kind: e.target.value })}>{Object.entries(ACT_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                  <td className="py-1 pr-2"><select aria-label="Day" style={{ ...f, width: 120 }} value={a.day} onChange={e => change(setLineup, lineup, i, { day: e.target.value })}><option value="">Day…</option>{days.map(x => <option key={x.day} value={x.day}>{dayName(x.day)}</option>)}</select></td>
                  <td className="py-1 pr-2"><input aria-label={conf ? "Room" : "Stage"} style={{ ...f, width: 110 }} value={a.stage} onChange={e => change(setLineup, lineup, i, { stage: e.target.value })} /></td>
                  {(["lineCheck", "start", "end"] as const).map(k => <td key={k} className="py-1 pr-2"><input aria-label={k === "lineCheck" ? "Line check" : k === "start" ? "On" : "Off"} placeholder="13:30" style={{ ...f, width: 70 }} value={a[k]} onChange={e => change(setLineup, lineup, i, { [k]: e.target.value } as Partial<Act>)} onBlur={e => { const t = cleanTime(e.target.value); if (t && t !== a[k]) change(setLineup, lineup, i, { [k]: t } as Partial<Act>); }} /></td>)}
                  {conf && <td className="py-1 pr-2"><select aria-label="Slides" style={{ ...f, width: 130 }} value={a.slides} onChange={e => change(setLineup, lineup, i, { slides: e.target.value })}>{Object.entries(SLIDES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><label className="flex items-center gap-1 text-xs mt-1"><input type="checkbox" checked={a.streamed} onChange={e => change(setLineup, lineup, i, { streamed: e.target.checked })} />Streamed</label></td>}
                  <td className="py-1 whitespace-nowrap">
                    {!dirty && a.day && (a.start || a.lineCheck) && <button type="button" className="text-xs mr-2" style={{ background: "none", border: 0, color: "inherit", cursor: "pointer", textDecoration: "underline" }} onClick={() => void put({ addAct: a.id }, `${a.name} added to the ${dayName(a.day)} run sheet`)}>Add to run sheet</button>}
                    <button type="button" aria-label={`Remove ${a.name || "this entry"}`} onClick={() => { setLineup(lineup.filter((_, j) => j !== i)); setDirty(true); }} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer" }}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
          {!ro && <div className="mt-2"><Button kind="outline" icon={Plus} onClick={() => { setLineup([...lineup, { id: nid(), name: "", kind: d.type.defaultKind, org: "", day: days.find(x => x.phase === "Live")?.day ?? "", stage: "", lineCheck: "", start: "", end: "", slides: conf ? "awaited" : "none", streamed: false, notes: "" }]); setDirty(true); }}>{`Add to ${d.type.lineupLabel.toLowerCase()}`}</Button><span className="text-xs ml-3" style={muted}>Save, then Add to run sheet puts the line check and slot on that day&apos;s run sheet.</span></div>}
        </div>
      )}

      {part === "cues" && (
        <div className="overflow-x-auto">
          {cues.length === 0 && <p className="text-sm m-0 mb-2" style={muted}>No cues yet. Add them in running order, with the script where it&apos;s spoken.</p>}
          {cues.length > 0 && (
            <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 700 }}>
              <thead><tr className="nl-caps text-left">{["Cue", "Dept", "Day", "What happens", "Standby / go on", ""].map((h, i) => <th key={i} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
              <tbody>{cues.map((c, i) => (
                <tr key={c.id} style={line}>
                  {ro ? (
                    <><td className="py-2 pr-2 font-semibold">{c.ref}</td><td className="py-2 pr-2 text-xs">{c.dept}</td><td className="py-2 pr-2">{dayName(c.day)}</td><td className="py-2 pr-2">{c.cue}{c.script && <div className="text-xs mt-1" style={{ ...muted, whiteSpace: "pre-wrap" }}>{c.script}</div>}</td><td className="py-2 pr-2 text-xs">{c.standby}</td><td /></>
                  ) : (
                    <>
                      <td className="py-1 pr-2"><input aria-label="Cue number" placeholder="LX 1" style={{ ...f, width: 70, fontWeight: 700 }} value={c.ref} onChange={e => change(setCues, cues, i, { ref: e.target.value })} /></td>
                      <td className="py-1 pr-2"><select aria-label="Department" style={{ ...f, width: 100 }} value={c.dept} onChange={e => change(setCues, cues, i, { dept: e.target.value })}>{CUE_DEPTS.map(x => <option key={x}>{x}</option>)}</select></td>
                      <td className="py-1 pr-2"><select aria-label="Day" style={{ ...f, width: 110 }} value={c.day} onChange={e => change(setCues, cues, i, { day: e.target.value })}><option value="">–</option>{days.map(x => <option key={x.day} value={x.day}>{dayName(x.day)}</option>)}</select></td>
                      <td className="py-1 pr-2" style={{ minWidth: 220 }}>
                        <input aria-label="What happens" style={f} value={c.cue} onChange={e => change(setCues, cues, i, { cue: e.target.value })} />
                        {openScript === c.id || c.script ? <textarea aria-label="Script" placeholder="Script or show-calling notes" rows={3} style={{ ...f, marginTop: 4, fontSize: 12, padding: "6px 8px", minHeight: 0 }} value={c.script} onChange={e => change(setCues, cues, i, { script: e.target.value })} /> : <button type="button" className="text-xs mt-1" style={{ ...muted, background: "none", border: 0, cursor: "pointer", padding: 0, textDecoration: "underline" }} onClick={() => setOpenScript(c.id)}>+ Script</button>}
                      </td>
                      <td className="py-1 pr-2"><input aria-label="Standby" placeholder="On host's last line" style={{ ...f, width: 150 }} value={c.standby} onChange={e => change(setCues, cues, i, { standby: e.target.value })} /></td>
                      <td className="py-1"><button type="button" aria-label={`Remove cue ${c.ref}`} onClick={() => { setCues(cues.filter((_, j) => j !== i)); setDirty(true); }} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer" }}><Trash2 size={14} /></button></td>
                    </>
                  )}
                </tr>
              ))}</tbody>
            </table>
          )}
          {!ro && <div className="mt-2"><Button kind="outline" icon={Plus} onClick={() => { const last = cues[cues.length - 1]; setCues([...cues, { id: nid(), day: last?.day ?? days.find(x => x.phase === "Live")?.day ?? "", ref: "", dept: last?.dept ?? "LX", cue: "", standby: "", script: "" }]); setDirty(true); }}>Add a cue</Button></div>}
        </div>
      )}

      {part === "artwork" && (
        <div className="overflow-x-auto">
          {artwork.length === 0 && <p className="text-sm m-0 mb-2" style={muted}>No artwork listed yet: graphics, banners, screens and print to sign off.</p>}
          {artwork.length > 0 && (
            <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 640 }}>
              <thead><tr className="nl-caps text-left">{["Item", "Size", "Supplier", "Due", "Status", ""].map((h, i) => <th key={i} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
              <tbody>{artwork.map((a, i) => ro ? (
                <tr key={a.id} style={line}><td className="py-2 pr-2">{a.item}</td><td className="py-2 pr-2">{a.size}</td><td className="py-2 pr-2">{a.supplier}</td><td className="py-2 pr-2">{a.due ? dayName(a.due) : "–"}</td><td className="py-2 pr-2"><Chip tone={a.status === "approved" || a.status === "printed" ? "good" : "warn"}>{ARTWORK_STATUS[a.status as keyof typeof ARTWORK_STATUS]}</Chip></td><td /></tr>
              ) : (
                <tr key={a.id} style={line}>
                  <td className="py-1 pr-2"><input aria-label="Item" style={f} value={a.item} onChange={e => change(setArtwork, artwork, i, { item: e.target.value })} /></td>
                  <td className="py-1 pr-2"><input aria-label="Size" placeholder="3m × 2.4m" style={{ ...f, width: 110 }} value={a.size} onChange={e => change(setArtwork, artwork, i, { size: e.target.value })} /></td>
                  <td className="py-1 pr-2"><input aria-label="Supplier" style={{ ...f, width: 130 }} value={a.supplier} onChange={e => change(setArtwork, artwork, i, { supplier: e.target.value })} /></td>
                  <td className="py-1 pr-2"><input type="date" aria-label="Due" style={{ ...f, width: 140 }} value={a.due} onChange={e => change(setArtwork, artwork, i, { due: e.target.value })} /></td>
                  <td className="py-1 pr-2"><select aria-label="Status" style={{ ...f, width: 140 }} value={a.status} onChange={e => change(setArtwork, artwork, i, { status: e.target.value })}>{Object.entries(ARTWORK_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                  <td className="py-1"><button type="button" aria-label={`Remove ${a.item || "this item"}`} onClick={() => { setArtwork(artwork.filter((_, j) => j !== i)); setDirty(true); }} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer" }}><Trash2 size={14} /></button></td>
                </tr>
              ))}</tbody>
            </table>
          )}
          {!ro && <div className="mt-2"><Button kind="outline" icon={Plus} onClick={() => { setArtwork([...artwork, { id: nid(), item: "", size: "", supplier: "", due: "", status: "awaited" }]); setDirty(true); }}>Add artwork</Button></div>}
          <p className="text-xs m-0 mt-3" style={muted}>Keep stand plans and exhibitor packs in <Link href={`/events/${eventId}?section=documents`}>Documents</Link>.</p>
        </div>
      )}
    </Panel>
  );
}
