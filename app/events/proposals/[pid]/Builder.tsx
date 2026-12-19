"use client";

// Events stage 2.7 (19 Dec 2026, mock-up "Proposal builder"): sections down the left (drag ⠿ or the arrows to reorder,
// + Add), the chosen section in the middle with ✦ Draft with Claude, the library on the right. Save keeps it all;
// Preview shows it as the client will. Sending, tracking and accepting come in stage 2.8.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { SECTION_KINDS, SECTION_STATUS, blankSection, sectionChip, timeSpent, type Section, type SectionKind } from "@/lib/eventProposalCore";
import { inputStyle } from "../../eventUi";
import ProposalView, { type Library } from "../ProposalView";
import { PROPOSAL_STATUS } from "../ProposalsView";

export type Proposal = {
  id: number; title: string; clientName: string; venue: string | null; eventDate: string | null; guests: number | null; version: number; status: string; quoteId: number | null; quoteNumber: string | null;
  enquiry: { id: number; name: string; organisation: string | null; email: string | null; message: string | null } | null; sections: (Section & { chip: string })[]; gaps: string[]; canEdit: boolean;
  depositPercent: number; link: string | null; sentAt: string | null; sentTo: string | null; emailed: boolean; openedAt: string | null; lastOpenedAt: string | null; replacedById: number | null; eventRecordId: number | null;
  accepted: { option: string | null; price: number | null; at: string; name: string | null; position: string | null } | null;
  tracking: { opens: number; seconds: number; mostViewed: string | null; topOption: string | null };
};
const when = (d: string | null) => (d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }) : "–");
const muted = { color: "var(--nl-text-muted)" } as const;
const field = { ...inputStyle, width: "100%", boxSizing: "border-box" } as const;
const area = { ...field, minHeight: 0, padding: "8px 10px", lineHeight: 1.5 } as const;

export default function Builder({ initial }: { initial: Proposal }) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [head, setHead] = useState({ title: initial.title, clientName: initial.clientName, venue: initial.venue ?? "", eventDate: initial.eventDate ?? "", guests: initial.guests == null ? "" : String(initial.guests), depositPercent: String(initial.depositPercent) });
  const [send, setSend] = useState({ to: initial.sentTo ?? initial.enquiry?.email ?? "", email: true, message: "" });
  const [sections, setSections] = useState<Section[]>(initial.sections);
  const [sel, setSel] = useState(initial.sections[0]?.id ?? "");
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [lib, setLib] = useState<Library>({ cases: [], cvs: [], photos: [] });
  const [drag, setDrag] = useState<string | null>(null);
  const [modal, setModal] = useState<"preview" | "add" | "photos" | "send" | null>(null);
  const [drafting, setDrafting] = useState(false);
  const ro = !p.canEdit || p.status !== "draft";
  useEffect(() => { fetch("/api/event-records/proposals/library").then(r => (r.ok ? r.json() : null)).then(j => j && setLib(j)).catch(() => null); }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const cur = sections.find(x => x.id === sel) ?? null;
  const change = (next: Section[]) => { setSections(next); setDirty(true); setMsg(null); };
  const edit = (patch: Partial<Section>) => cur && change(sections.map(x => (x.id === cur.id ? { ...x, ...patch } : x)));
  const move = (id: string, to: number) => { const from = sections.findIndex(x => x.id === id); if (from < 0 || to < 0 || to >= sections.length) return; const next = [...sections]; const [m] = next.splice(from, 1); next.splice(to, 0, m); change(next); };

  async function save() {
    setMsg(null);
    const r = await fetch(`/api/event-records/proposals/${p.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...head, sections }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg({ ok: false, text: j.error ?? "That didn't save" }); return false; }
    setP(j); setSections(j.sections); setDirty(false); setMsg({ ok: true, text: "Saved" }); return true;
  }
  async function draft() {
    if (!cur) return;
    if (dirty && !(await save())) return;
    setDrafting(true); setMsg(null);
    const r = await fetch(`/api/event-records/proposals/${p.id}/draft`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sectionId: cur.id, current: cur.body }) });
    const j = await r.json().catch(() => ({}));
    setDrafting(false);
    if (!r.ok) setMsg({ ok: false, text: j.error ?? "Couldn't draft it" }); else { edit({ body: j.text }); setMsg({ ok: true, text: "Drafted: check it, then Save" }); }
  }
  async function sendIt() {
    if (dirty && !(await save())) { setModal(null); return; }
    setMsg(null);
    const r = await fetch(`/api/event-records/proposals/${p.id}/send`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(send) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg({ ok: false, text: j.error ?? "It didn't send" }); setModal(null); return; }
    setP(j); setModal(null);
    setMsg({ ok: true, text: j.emailed ? `Sent to ${send.to}` : "The link is ready: Copy link and send it yourself" });
  }
  async function takeBack() {
    const r = await fetch(`/api/event-records/proposals/${p.id}/send`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg({ ok: false, text: j.error ?? "That didn't work" }); else { setP(j); setMsg({ ok: true, text: "Taken back: it's a draft again and the link has stopped working" }); }
  }
  async function newVersion() {
    const r = await fetch(`/api/event-records/proposals/${p.id}/version`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg({ ok: false, text: j.error ?? "That didn't work" }); else router.push(`/events/proposals/${j.id}`);
  }
  async function copyLink() {
    if (!p.link) return;
    try { await navigator.clipboard.writeText(`${window.location.origin}${p.link}`); setMsg({ ok: true, text: "Link copied" }); } catch { setMsg({ ok: false, text: `Copy this link: ${window.location.origin}${p.link}` }); }
  }
  async function remove() {
    if (!window.confirm("Delete this draft proposal?")) return;
    const r = await fetch(`/api/event-records/proposals/${p.id}`, { method: "DELETE" });
    if (r.ok) router.push("/events/proposals"); else setMsg({ ok: false, text: (await r.json().catch(() => ({}))).error ?? "Couldn't delete it" });
  }
  async function download() {
    const { buildProposalPdf } = await import("@/lib/eventProposalPdf");
    const doc = await buildProposalPdf({ ...preview, version: p.version }, lib);
    doc.save(`${head.title.replace(/[^\w\- ]+/g, "").trim() || "Proposal"} v${p.version}.pdf`);
  }
  const preview = { title: head.title, clientName: head.clientName, venue: head.venue || null, eventDate: head.eventDate || null, guests: head.guests ? Number(head.guests) : null, sections };
  const date = head.eventDate ? new Date(`${head.eventDate}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          <Link href="/events/proposals" className="nl-focus text-sm" style={muted}>← Proposals</Link>
          <h1 className="m-0" style={{ fontSize: 26, fontWeight: 800 }}>{head.title}: proposal</h1>
          <p className="m-0 text-sm" style={muted}>{["For " + head.clientName, head.venue, date, `v${p.version}`].filter(Boolean).join(" · ")}</p>
          <div><Chip tone={PROPOSAL_STATUS[p.status]?.tone}>{PROPOSAL_STATUS[p.status]?.label ?? p.status}</Chip></div>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button kind="outline" onClick={() => setModal("preview")}>Preview</Button>
          <Button kind="outline" onClick={() => void download()}>Download PDF</Button>
          {!ro && <Button kind="outline" disabled={!dirty} onClick={() => void save()}>{dirty ? "Save" : "Saved"}</Button>}
          {!ro && <Button onClick={() => { setSend(x => ({ ...x, message: x.message || `Dear ${head.clientName},\n\nThank you for asking us to plan your event. Here is our proposal, with the options to choose from. You can accept and sign it online.\n\nKind regards` })); setModal("send"); }}>Send link</Button>}
          {p.canEdit && p.status === "sent" && <Button kind="outline" onClick={() => void copyLink()}>Copy link</Button>}
          {p.canEdit && p.status === "sent" && !p.openedAt && <Button kind="outline" onClick={() => void takeBack()}>Take back</Button>}
          {p.canEdit && (p.status === "sent" || p.status === "declined") && <Button kind="outline" onClick={() => void newVersion()}>New version</Button>}
          {p.eventRecordId && <Button href={`/events/${p.eventRecordId}`}>Open the event</Button>}
          {p.replacedById && <Button kind="outline" href={`/events/proposals/${p.replacedById}`}>The newer version</Button>}
        </div>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className="text-sm m-0" style={{ color: msg.ok ? "var(--nl-good)" : "var(--nl-bad)" }}>{msg.text}</p>}

      <div className="flex flex-wrap gap-4 items-start">
        <div style={{ flex: "0 0 250px", maxWidth: "100%" }}><Panel title="Sections">
          <ol className="m-0 p-0 flex flex-col" style={{ listStyle: "none" }}>
            {sections.map((x, i) => (
              <li key={x.id} draggable={!ro} onDragStart={() => setDrag(x.id)} onDragOver={e => e.preventDefault()} onDrop={() => { if (drag) move(drag, i); setDrag(null); }}
                className="flex items-center gap-1 py-1" style={{ borderTop: "1px solid var(--nl-border)", background: x.id === sel ? "var(--nl-panel-2, rgba(255,255,255,0.06))" : undefined, opacity: drag === x.id ? 0.5 : 1 }}>
                {!ro && <span aria-hidden style={{ cursor: "grab", ...muted }}>⠿</span>}
                <button type="button" className="nl-focus flex-1 text-left text-sm" style={{ background: "none", border: 0, color: "inherit", cursor: "pointer", padding: "6px 2px", fontWeight: x.id === sel ? 700 : 500 }} onClick={() => setSel(x.id)}>{x.title}</button>
                <Chip tone={x.status === "done" ? "good" : x.status === "check" ? "warn" : undefined}>{sectionChip(x)}</Chip>
                {!ro && <span className="flex flex-col"><button type="button" aria-label={`Move ${x.title} up`} disabled={i === 0} onClick={() => move(x.id, i - 1)} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer", padding: 0, opacity: i === 0 ? 0.3 : 0.8 }}><ArrowUp size={12} /></button><button type="button" aria-label={`Move ${x.title} down`} disabled={i === sections.length - 1} onClick={() => move(x.id, i + 1)} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer", padding: 0, opacity: i === sections.length - 1 ? 0.3 : 0.8 }}><ArrowDown size={12} /></button></span>}
              </li>
            ))}
          </ol>
          {!ro && <div className="mt-3"><Button kind="outline" icon={Plus} onClick={() => setModal("add")}>Add</Button></div>}
          {p.gaps.length > 0 && <div className="mt-4 text-xs flex flex-col gap-1" style={muted}><span className="nl-caps">Before it goes</span>{p.gaps.map(g => <span key={g}>· {g}</span>)}</div>}
        </Panel></div>

        <div style={{ flex: "1 1 420px", minWidth: 0 }}>

        <Panel title={cur?.title ?? "Details"}>
          {!cur ? <p className="text-sm m-0" style={muted}>Pick a section.</p> : (
            <div className="flex flex-col gap-3">
              {cur.kind === "cover" && (
                <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
                  <label className="flex flex-col text-xs gap-1">Title<input style={field} disabled={ro} value={head.title} onChange={e => { setHead({ ...head, title: e.target.value }); setDirty(true); }} /></label>
                  <label className="flex flex-col text-xs gap-1">For<input style={field} disabled={ro} value={head.clientName} onChange={e => { setHead({ ...head, clientName: e.target.value }); setDirty(true); }} /></label>
                  <label className="flex flex-col text-xs gap-1">Venue<input style={field} disabled={ro} value={head.venue} onChange={e => { setHead({ ...head, venue: e.target.value }); setDirty(true); }} /></label>
                  <label className="flex flex-col text-xs gap-1">Date<input type="date" style={field} disabled={ro} value={head.eventDate} onChange={e => { setHead({ ...head, eventDate: e.target.value }); setDirty(true); }} /></label>
                  <label className="flex flex-col text-xs gap-1">Guests<input type="number" min={1} style={field} disabled={ro} value={head.guests} onChange={e => { setHead({ ...head, guests: e.target.value }); setDirty(true); }} /></label>
                </div>
              )}
              <div className="grid gap-2" style={{ gridTemplateColumns: "minmax(0, 1fr) 150px" }}>
                <label className="flex flex-col text-xs gap-1">Section title<input style={field} disabled={ro || cur.kind === "cover"} value={cur.title} onChange={e => edit({ title: e.target.value })} /></label>
                <label className="flex flex-col text-xs gap-1">Status<select style={field} disabled={ro} value={cur.status} onChange={e => edit({ status: e.target.value as Section["status"] })}>{Object.entries(SECTION_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs flex-1">{cur.kind === "cover" ? "Introduction" : "Text"}</span>
                {!ro && <Button kind="outline" icon={Sparkles} disabled={drafting} onClick={() => void draft()}>{drafting ? "Drafting…" : "Draft with Claude"}</Button>}
              </div>
              <textarea rows={cur.kind === "concept" ? 5 : 3} style={area} disabled={ro} value={cur.body} onChange={e => edit({ body: e.target.value })} aria-label="Section text" placeholder={cur.kind === "concept" ? "Two or three lines on the look and feel, written for this client." : ""} />

              {(cur.kind === "concept" || cur.kind === "venue" || cur.kind === "text") && (
                <div className="flex flex-col gap-2">
                  <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))" }}>
                    {cur.images.map(id => { const ph = lib.photos.find(x => x.id === id); return (
                      <div key={id} style={{ position: "relative" }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {ph ? <img src={ph.src} alt={ph.title} style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover", display: "block" }} /> : <div style={{ aspectRatio: "4 / 3", border: "1px dashed var(--nl-border)" }} />}
                        {!ro && <button type="button" aria-label="Take the picture off" onClick={() => edit({ images: cur.images.filter(x => x !== id) })} style={{ position: "absolute", top: 4, right: 4, background: "rgba(0,0,0,0.6)", color: "#fff", border: 0, cursor: "pointer" }}>✕</button>}
                      </div>
                    ); })}
                  </div>
                  {!ro && <div><Button kind="outline" onClick={() => setModal("photos")}>Pick from photo library</Button></div>}
                </div>
              )}

              {cur.kind === "venue" && (
                <div className="flex flex-col gap-2">
                  {cur.venues.map((v, i) => (
                    <div key={i} className="grid gap-2 items-end" style={{ gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr) minmax(0,2fr) minmax(0,1fr) 28px" }}>
                      {(["name", "capacity", "layout", "hold"] as const).map(k => <label key={k} className="flex flex-col text-xs gap-1">{{ name: "Venue", capacity: "Capacity", layout: "Layout", hold: "Hold" }[k]}<input style={field} disabled={ro} value={v[k]} onChange={e => edit({ venues: cur.venues.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) })} /></label>)}
                      {!ro && <button type="button" aria-label="Remove" onClick={() => edit({ venues: cur.venues.filter((_, j) => j !== i) })} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer" }}><Trash2 size={14} /></button>}
                    </div>
                  ))}
                  {!ro && cur.venues.length < 4 && <div><Button kind="outline" icon={Plus} onClick={() => edit({ venues: [...cur.venues, { name: "", capacity: "", layout: "", hold: "" }] })}>Add a venue option</Button></div>}
                </div>
              )}

              {cur.kind === "prices" && (
                <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
                  {cur.options.map((o, i) => (
                    <div key={i} className="flex flex-col gap-2 p-3" style={{ border: `1px solid ${o.recommended ? "var(--nl-accent, #8fa2ff)" : "var(--nl-border)"}` }}>
                      <input style={field} disabled={ro} aria-label="Option name" value={o.name} onChange={e => edit({ options: cur.options.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                      <label className="flex flex-col text-xs gap-1">Price (£, before VAT)<input type="number" min={0} step="0.01" style={field} disabled={ro} value={o.price ?? ""} onChange={e => edit({ options: cur.options.map((x, j) => (j === i ? { ...x, price: e.target.value === "" ? null : Number(e.target.value) } : x)) })} /></label>
                      <label className="flex flex-col text-xs gap-1">What&apos;s in it (one a line)<textarea rows={4} style={area} disabled={ro} value={o.items.join("\n")} onChange={e => edit({ options: cur.options.map((x, j) => (j === i ? { ...x, items: e.target.value.split("\n") } : x)) })} /></label>
                      <label className="flex items-center gap-2 text-xs"><input type="radio" name="recommended" disabled={ro} checked={o.recommended} onChange={() => edit({ options: cur.options.map((x, j) => ({ ...x, recommended: j === i })) })} />Recommended</label>
                      {!ro && cur.options.length > 1 && <button type="button" className="text-xs text-left" style={{ ...muted, background: "none", border: 0, cursor: "pointer", padding: 0, textDecoration: "underline" }} onClick={() => edit({ options: cur.options.filter((_, j) => j !== i) })}>Remove this option</button>}
                    </div>
                  ))}
                  {!ro && cur.options.length < 4 && <div><Button kind="outline" icon={Plus} onClick={() => edit({ options: [...cur.options, { name: `Option ${cur.options.length + 1}`, price: null, items: [], recommended: false }] })}>Add an option</Button></div>}
                </div>
              )}

              {cur.kind === "cases" && (
                <div className="flex flex-col gap-1">
                  <span className="text-xs" style={muted}>Pick up to 6 from the library shared with Tenders</span>
                  {lib.cases.length === 0 ? <p className="text-sm m-0" style={muted}>No case studies in the library yet (Tenders and bids › Library).</p> : lib.cases.map(c => (
                    <label key={c.id} className="flex items-start gap-2 text-sm py-1" style={{ borderTop: "1px solid var(--nl-border)" }}>
                      <input type="checkbox" disabled={ro || (!cur.caseStudyIds.includes(c.id) && cur.caseStudyIds.length >= 6)} checked={cur.caseStudyIds.includes(c.id)} onChange={e => edit({ caseStudyIds: e.target.checked ? [...cur.caseStudyIds, c.id] : cur.caseStudyIds.filter(x => x !== c.id) })} style={{ marginTop: 4 }} />
                      <span><strong>{c.title}</strong><span style={muted}>{[c.client, c.year].filter(Boolean).length ? ` · ${[c.client, c.year].filter(Boolean).join(" · ")}` : ""}</span></span>
                    </label>
                  ))}
                </div>
              )}

              {cur.kind === "team" && (
                <div className="flex flex-col gap-2">
                  {cur.team.map((t, i) => (
                    <div key={i} className="grid gap-2 items-end" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr) 28px" }}>
                      <label className="flex flex-col text-xs gap-1">Name<input style={field} disabled={ro} value={t.name} onChange={e => edit({ team: cur.team.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} /></label>
                      <label className="flex flex-col text-xs gap-1">Role<input style={field} disabled={ro} value={t.role} onChange={e => edit({ team: cur.team.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)) })} /></label>
                      {!ro && <button type="button" aria-label="Remove" onClick={() => edit({ team: cur.team.filter((_, j) => j !== i) })} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer" }}><Trash2 size={14} /></button>}
                    </div>
                  ))}
                  {!ro && <div><Button kind="outline" icon={Plus} onClick={() => edit({ team: [...cur.team, { name: "", role: "" }] })}>Add a person</Button></div>}
                </div>
              )}

              {cur.kind === "timeline" && (
                <div className="flex flex-col gap-2">
                  {cur.timeline.map((t, i) => (
                    <div key={i} className="grid gap-2 items-end" style={{ gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr) 28px" }}>
                      <label className="flex flex-col text-xs gap-1">Step<input style={field} disabled={ro} value={t.label} onChange={e => edit({ timeline: cur.timeline.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} /></label>
                      <label className="flex flex-col text-xs gap-1">When<input style={field} disabled={ro} placeholder="15 Jan" value={t.when} onChange={e => edit({ timeline: cur.timeline.map((x, j) => (j === i ? { ...x, when: e.target.value } : x)) })} /></label>
                      {!ro && <button type="button" aria-label="Remove" onClick={() => edit({ timeline: cur.timeline.filter((_, j) => j !== i) })} style={{ background: "none", border: 0, color: "inherit", cursor: "pointer" }}><Trash2 size={14} /></button>}
                    </div>
                  ))}
                  {!ro && <div><Button kind="outline" icon={Plus} onClick={() => edit({ timeline: [...cur.timeline, { label: "", when: "" }] })}>Add a step</Button></div>}
                </div>
              )}

              {cur.kind === "terms" && (
                <div className="flex flex-col gap-2">
                  <label className="flex flex-col text-xs gap-1" style={{ maxWidth: 260 }}>First payment on signing (% of the option)<input type="number" min={0} max={100} style={field} disabled={ro} value={head.depositPercent} onChange={e => { setHead({ ...head, depositPercent: e.target.value }); setDirty(true); setMsg(null); }} /></label>
                  <p className="text-xs m-0" style={muted}>The client accepts and signs online against the PSG Event T&amp;Cs (Events › Set up). Then the quote is won, the event is set up with a signed contract, and Finance are asked to invoice the first payment; the rest falls due four weeks before the event.</p>
                </div>
              )}
              {!ro && cur.kind !== "cover" && <div className="mt-2"><button type="button" className="text-xs" style={{ ...muted, background: "none", border: 0, cursor: "pointer", padding: 0, textDecoration: "underline" }} onClick={() => { const next = sections.filter(x => x.id !== cur.id); change(next); setSel(next[0]?.id ?? ""); }}>Remove this section</button></div>}
            </div>
          )}
        </Panel>
        </div>

        <div className="flex flex-col gap-4" style={{ flex: "1 1 240px", maxWidth: 320 }}>
          <Panel title="Tracking">
            {!p.sentAt ? <p className="text-sm m-0" style={muted}>Once it&apos;s sent, this shows when it was opened, how often, time spent and the option looked at most, with a Teams alert to the events lead.</p> : (
              <div className="flex flex-col text-sm">
                {([
                  ["Sent", `${when(p.sentAt)}${p.sentTo ? ` to ${p.sentTo}` : ""}${p.emailed ? "" : " (link copied)"}`],
                  ["Opened", p.openedAt ? `${when(p.openedAt)}${p.lastOpenedAt && p.lastOpenedAt !== p.openedAt ? `, last ${when(p.lastOpenedAt)}` : ""}` : "Not yet"],
                  ["Visits", String(p.tracking.opens)],
                  ["Time spent", p.tracking.seconds ? timeSpent(p.tracking.seconds) : "–"],
                  ["Most viewed", p.tracking.mostViewed ?? "–"],
                  ["Option looked at most", p.tracking.topOption ?? "–"],
                ] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-1" style={{ borderTop: "1px solid var(--nl-border)" }}><span style={muted}>{k}</span><span className="text-right">{v}</span></div>)}
                {p.accepted && <div className="mt-2"><Chip tone="good">{`Accepted: ${p.accepted.option}`}</Chip><p className="text-xs m-0 mt-1" style={muted}>{`Signed by ${p.accepted.name}${p.accepted.position ? `, ${p.accepted.position}` : ""} on ${when(p.accepted.at)}.${p.quoteNumber ? ` Quote ${p.quoteNumber} is won.` : ""}`}</p></div>}
              </div>
            )}
          </Panel>
          <Panel title="From the library">
            <p className="text-xs m-0 mb-2" style={muted}>Shared with Tenders: case studies, CVs, answers, photos.</p>
            {lib.cases.slice(0, 4).map(c => <div key={`c${c.id}`} className="flex justify-between gap-2 py-1 text-sm" style={{ borderTop: "1px solid var(--nl-border)" }}><span>{c.title}</span><span className="text-xs" style={muted}>Case study</span></div>)}
            {lib.cvs.slice(0, 4).map(c => (
              <div key={`v${c.id}`} className="flex items-center justify-between gap-2 py-1 text-sm" style={{ borderTop: "1px solid var(--nl-border)" }}>
                <span>{c.name} CV</span>
                {!ro && <button type="button" className="text-xs" style={{ background: "none", border: 0, color: "inherit", cursor: "pointer", textDecoration: "underline" }} onClick={() => { const t = sections.find(x => x.kind === "team"); if (t && !t.team.some(m => m.name === c.name)) { change(sections.map(x => (x.id === t.id ? { ...x, team: [...x.team, { name: c.name, role: c.role ?? "" }], cvIds: [...new Set([...x.cvIds, c.id])] } : x))); setSel(t.id); } }}>Team</button>}
              </div>
            ))}
            {lib.cases.length + lib.cvs.length === 0 && <p className="text-sm m-0" style={muted}>The library is empty so far.</p>}
          </Panel>
          {p.enquiry && <Panel title="The enquiry"><p className="text-sm m-0" style={{ whiteSpace: "pre-wrap" }}>{p.enquiry.message ?? "No message"}</p></Panel>}
          {!ro && <button type="button" className="text-xs text-left" style={{ ...muted, background: "none", border: 0, cursor: "pointer", textDecoration: "underline" }} onClick={() => void remove()}>Delete this draft</button>}
        </div>
      </div>

      {modal === "send" && (
        <Modal title="Send the proposal" onClose={() => setModal(null)}>
          <div className="nl-scope flex flex-col gap-3">
            <label className="flex flex-col text-xs gap-1">Client&apos;s email<input type="email" style={field} value={send.to} onChange={e => setSend({ ...send, to: e.target.value })} /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={send.email} onChange={e => setSend({ ...send, email: e.target.checked })} />Email it from the Hub (untick to copy the link and send it yourself)</label>
            {send.email && <label className="flex flex-col text-xs gap-1">Message<textarea rows={7} style={area} value={send.message} onChange={e => setSend({ ...send, message: e.target.value })} /></label>}
            <p className="text-xs m-0" style={muted}>Once it&apos;s sent it can&apos;t be changed: make a new version instead. You&apos;ll get an alert when the client opens it.</p>
            <div className="flex justify-end gap-2"><Button kind="outline" onClick={() => setModal(null)}>Cancel</Button><Button onClick={() => void sendIt()}>{send.email ? "Send" : "Make the link"}</Button></div>
          </div>
        </Modal>
      )}
      {modal === "preview" && <Modal title="Preview: as the client will see it" onClose={() => setModal(null)}><div style={{ maxHeight: "75vh", overflowY: "auto" }}><ProposalView p={preview} lib={lib} /></div></Modal>}
      {modal === "add" && (
        <Modal title="Add a section" onClose={() => setModal(null)}>
          <div className="nl-scope flex flex-col gap-2">
            {SECTION_KINDS.filter(k => k.kind === "text" || !sections.some(x => x.kind === k.kind)).map(k => <Button key={k.kind} kind="outline" onClick={() => { const s = blankSection(k.kind as SectionKind); change([...sections, s]); setSel(s.id); setModal(null); }}>{k.kind === "text" ? "Your own section" : k.title}</Button>)}
          </div>
        </Modal>
      )}
      {modal === "photos" && cur && (
        <Modal title="Pick from photo library" onClose={() => setModal(null)}>
          <div className="nl-scope flex flex-col gap-3">
            {lib.photos.length === 0 ? <p className="text-sm m-0">No cleared photos in Marketing&apos;s library yet.</p> : (
              <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))", maxHeight: "60vh", overflowY: "auto" }}>
                {lib.photos.map(ph => { const on = cur.images.includes(ph.id); return (
                  <button key={ph.id} type="button" aria-pressed={on} onClick={() => edit({ images: on ? cur.images.filter(x => x !== ph.id) : [...cur.images, ph.id].slice(0, 12) })} style={{ padding: 0, border: `3px solid ${on ? "var(--nl-accent, #8fa2ff)" : "transparent"}`, background: "none", cursor: "pointer" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={ph.src} alt={ph.title} style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover", display: "block" }} />
                  </button>
                ); })}
              </div>
            )}
            <p className="text-xs m-0" style={muted}>Only photos cleared for use in Marketing show here.</p>
            <div className="flex justify-end"><Button onClick={() => setModal(null)}>Done</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
