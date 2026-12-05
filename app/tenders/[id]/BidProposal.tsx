"use client";

// Proposal (build brief, screen 5, stage 5): the outline on the left (numbered sections, each saying
// where its words come from), the selected section as a page of the proposal on the right, and its
// editor underneath. Sections pulled from Questions, the library, the CVs or the compliance register
// change when those do. "Download PDF" makes the PDF in the browser and keeps a copy as a version.
import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Download, Eye, FileText, GripVertical, ImagePlus, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button, Chip, EmptyState } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { FileDrop } from "@/components/FileDrop";
import { OWN_TEXT_KINDS, SECTION_KINDS, SECTION_KIND_LABEL, blocks, numbering, type SectionKind } from "@/lib/proposalCore";
import { BID_ACCENT, Field, inp } from "../tenderUi";
import type { TenderDetail } from "./TenderView";
import type { ProposalData } from "@/lib/proposal";

export type { ProposalData };
type Section = ProposalData["sections"][number];

const muted = { color: "var(--nl-text-muted)" } as const;
const linkBtn = { background: "none", border: 0, cursor: "pointer", padding: 0 } as const;
const NAVY = "#0a1941";
const GOLD_INK = "#966812";
const PAGE_FONT = "Helvetica, Arial, sans-serif"; // as the PDF

const OFFLINE = "Couldn't reach the Hub. Check your connection and try again.";

export default function BidProposal({ t, initial }: { t: TenderDetail; initial: ProposalData }) {
  const [data, setData] = useState(initial);
  const [selId, setSelId] = useState<number | null>(initial.sections[0]?.id ?? null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const base = `/api/tenders/${t.id}/proposal`;
  const sec = data.sections.find(s => s.id === selId) ?? data.sections[0] ?? null;
  const nums = numbering(data.sections);
  const totalPlaceholders = data.sections.reduce((n, s) => n + s.placeholders, 0);

  async function send(url: string, method: string, body?: unknown): Promise<(ProposalData & { id?: number }) | null> {
    // A network failure is shown and returns null, so callers' busy flags always reset.
    let res: Response;
    try {
      res = await fetch(url, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch {
      void alertDialog(OFFLINE);
      return null;
    }
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { void alertDialog(d.error ?? "That didn't save"); return null; }
    setData(d);
    return d;
  }

  async function start() {
    setBusy("start");
    const d = await send(base, "POST", { start: true });
    setBusy(null);
    if (d) setSelId(d.sections[0]?.id ?? null);
  }

  async function move(id: number, to: number) {
    const ids = data.sections.map(s => s.id).filter(x => x !== id);
    ids.splice(Math.max(0, Math.min(to, ids.length)), 0, id);
    // Show the new order at once; the server's answer replaces it
    setData(d => ({ ...d, sections: ids.map(x => d.sections.find(s => s.id === x)!) }));
    await send(base, "PUT", { order: ids });
  }

  async function makePdf() {
    const { makeProposalPDF, proposalFileName } = await import("@/lib/proposalPdf");
    const doc = await makeProposalPDF(t.id, { tender: data.tender, company: data.company, sections: data.sections });
    return { doc, name: proposalFileName(data.tender.title) };
  }

  async function preview() {
    // Open the tab now (a click), then point it at the PDF once it's made, so pop-up blockers allow it
    const win = window.open("", "_blank");
    setBusy("preview");
    try {
      const { doc } = await makePdf();
      const url = URL.createObjectURL(doc.output("blob"));
      if (win) win.location.href = url; else window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (err) {
      win?.close();
      console.error(err);
      void alertDialog("Couldn't make the preview. Try again.");
    } finally { setBusy(null); }
  }

  async function download() {
    if (totalPlaceholders > 0 && !(await confirmDialog(`${totalPlaceholders} [placeholder]${totalPlaceholders === 1 ? " is" : "s are"} still in the proposal. Download it anyway?`, { confirmLabel: "Download anyway" }))) return;
    setBusy("download");
    try {
      const { doc, name } = await makePdf();
      doc.save(name);
      // Keep a copy of what was downloaded
      const fd = new FormData();
      fd.append("file", new File([doc.output("blob")], name, { type: "application/pdf" }));
      const res = await fetch(`${base}/versions`, { method: "POST", body: fd });
      const d = await res.json().catch(() => ({}));
      if (res.ok) setData(d); else void alertDialog(`Downloaded, but no copy was kept: ${d.error ?? "try again"}`);
    } catch (err) {
      console.error(err);
      void alertDialog("Couldn't make the PDF. Try again.");
    } finally { setBusy(null); }
  }

  async function removeVersion(v: ProposalData["versions"][number]) {
    if (!(await confirmDialog(`Delete the saved PDF "${v.name}"? This can't be undone.`, { confirmLabel: "Delete", danger: true }))) return;
    await send(`${base}/versions/${v.id}`, "DELETE");
  }

  if (!data.sections.length) {
    return (
      <div className="nl-panel">
        <EmptyState title="No proposal yet" line="Start from the usual outline: a cover, an executive summary, about us, a section for each question, your team, case studies, health and safety, and the price. Change any of it after."
          action={<Button icon={FileText} onClick={start} disabled={!!busy}>{busy === "start" ? "Starting…" : "Start the proposal"}</Button>} />
      </div>
    );
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      {/* ── The outline ── */}
      <div className="flex flex-col gap-4 min-w-0">
        <section className="nl-panel flex flex-col" aria-label="Outline">
          <h2 className="nl-caps m-0 px-4 pt-3 pb-2">Outline</h2>
          <ol className="m-0 p-0" style={{ listStyle: "none" }}>
            {data.sections.map((s, i) => {
              const on = s.id === sec?.id;
              return (
                <li key={s.id} draggable={s.kind !== "cover"}
                  onDragStart={e => { setDragId(s.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(s.id)); }}
                  onDragOver={e => { if (dragId && dragId !== s.id && s.kind !== "cover") e.preventDefault(); }}
                  onDrop={e => { e.preventDefault(); if (dragId && dragId !== s.id) void move(dragId, data.sections.filter(x => x.id !== dragId).findIndex(x => x.id === s.id) + (data.sections.findIndex(x => x.id === dragId) < i ? 1 : 0)); setDragId(null); }}
                  onDragEnd={() => setDragId(null)}
                  style={{ borderTop: "1px solid var(--nl-border)", borderLeft: `3px solid ${on ? BID_ACCENT : "transparent"}`, background: on ? "var(--nl-surface-2, rgba(255,255,255,.04))" : undefined, opacity: dragId === s.id ? 0.5 : 1 }}>
                  <div className="flex items-start gap-1 py-2 pr-2 pl-2">
                    <span aria-hidden="true" className="pt-0.5" style={{ ...muted, cursor: s.kind === "cover" ? "default" : "grab", visibility: s.kind === "cover" ? "hidden" : "visible" }}><GripVertical size={14} /></span>
                    <button type="button" onClick={() => setSelId(s.id)} aria-current={on ? "true" : undefined} className="nl-focus flex min-w-0 flex-1 gap-2 text-left" style={{ ...linkBtn, color: "var(--nl-text)" }}>
                      <span className="text-xs font-bold tabular-nums pt-0.5" style={{ color: on ? BID_ACCENT : "var(--nl-text-muted)", minWidth: 18 }}>{nums[i] ?? ""}</span>
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm font-semibold" style={{ overflowWrap: "anywhere" }}>{s.kind === "cover" ? "Cover" : s.title}</span>
                        <span className="text-xs" style={s.warn ? { color: "var(--nl-warn)" } : muted}>{s.source}{s.placeholders ? ` · ${s.placeholders} to fill` : ""}</span>
                      </span>
                    </button>
                    {s.kind !== "cover" && (
                      <span className="flex items-center">
                        <button type="button" className="nl-focus" style={{ ...linkBtn, ...muted, minHeight: 0, padding: 4 }} disabled={i === 0 || data.sections[i - 1]?.kind === "cover"} onClick={() => move(s.id, i - 1)} aria-label={`Move ${s.title} up`}><ArrowUp size={14} /></button>
                        <button type="button" className="nl-focus" style={{ ...linkBtn, ...muted, minHeight: 0, padding: 4 }} disabled={i === data.sections.length - 1} onClick={() => move(s.id, i + 1)} aria-label={`Move ${s.title} down`}><ArrowDown size={14} /></button>
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="p-3" style={{ borderTop: "1px solid var(--nl-border)" }}>
            <button type="button" className="nl-btn nl-btn-outline w-full" onClick={() => setAdding(true)}><Plus size={16} aria-hidden="true" />Add section</button>
          </div>
        </section>

        <section className="nl-panel flex flex-col gap-2 p-4" aria-label="Saved PDFs">
          <h2 className="nl-caps m-0">Saved PDFs</h2>
          {data.versions.length ? (
            <ul className="m-0 flex flex-col gap-1.5 p-0" style={{ listStyle: "none" }}>
              {data.versions.map(v => (
                <li key={v.id} className="flex items-start gap-2 text-sm">
                  <a href={`${base}/versions/${v.id}`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 underline" style={{ color: "var(--nl-text)", overflowWrap: "anywhere" }}>
                    {new Date(v.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </a>
                  <span className="text-xs" style={muted}>{v.createdBy?.name ?? ""} · {Math.max(1, Math.round(v.size / 1024))} KB</span>
                  {data.canApprove && <button type="button" className="nl-focus" style={{ ...linkBtn, ...muted }} onClick={() => removeVersion(v)} aria-label={`Delete the PDF saved ${new Date(v.createdAt).toLocaleString("en-GB")}`}><Trash2 size={14} /></button>}
                </li>
              ))}
            </ul>
          ) : <p className="m-0 text-xs" style={muted}>Each PDF you download is kept here, so there&apos;s a record of what was sent.</p>}
        </section>
      </div>

      {/* ── The page and its editor ── */}
      <div className="flex flex-col gap-4 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          {totalPlaceholders > 0
            ? <Chip tone="warn">{totalPlaceholders} [placeholder]{totalPlaceholders === 1 ? "" : "s"} to fill</Chip>
            : <Chip tone="good">No placeholders left</Chip>}
          <span className="ml-auto flex flex-wrap gap-2">
            <button type="button" className="nl-btn nl-btn-outline" onClick={preview} disabled={!!busy}><Eye size={16} aria-hidden="true" />{busy === "preview" ? "Making it…" : "Preview whole proposal"}</button>
            <button type="button" className="nl-btn nl-btn-primary" onClick={download} disabled={!!busy}><Download size={16} aria-hidden="true" />{busy === "download" ? "Making the PDF…" : "Download PDF"}</button>
          </span>
        </div>

        {sec && <PagePreview s={sec} num={nums[data.sections.indexOf(sec)]} data={data} tenderId={t.id} />}
        <p className="m-0 text-xs" style={muted}>Answers changed in Questions change the proposal too. The page above is a guide; the PDF lays the words out across as many pages as they need.</p>

        {sec && <SectionEditor key={sec.id} s={sec} data={data} tenderId={t.id} send={send} onDeleted={() => setSelId(null)} />}
      </div>

      {adding && <AddSection data={data} onClose={() => setAdding(false)} onAdd={async body => {
        const d = await send(base, "POST", body);
        if (d) { setAdding(false); if (d.id) setSelId(d.id); }
      }} />}
    </div>
  );
}

// ── The selected section as a page of the proposal (light, like the PDF) ──────

function PagePreview({ s, num, data, tenderId }: { s: Section; num: string | null; data: ProposalData; tenderId: number }) {
  const img = s.image ? `/api/tenders/${tenderId}/proposal/sections/${s.id}/image?v=${s.image.v}` : null;
  const bs = blocks(s.body);
  const text = (
    <div style={{ fontSize: 12.5, lineHeight: 1.55, color: "#212534" }}>
      {bs.length ? bs.map((b, i) => b.t === "h"
        ? <h4 key={i} style={{ margin: "10px 0 4px", color: NAVY, fontFamily: PAGE_FONT, fontWeight: 700, fontSize: 13.5, breakAfter: "avoid" }}>{b.text}</h4>
        : b.t === "li" ? <div key={i} style={{ display: "flex", gap: 6, margin: "0 0 3px" }}><span style={{ color: GOLD_INK }}>•</span><span>{mark(b.text)}</span></div>
        : <p key={i} style={{ margin: "0 0 8px" }}>{mark(b.text)}</p>)
        : <p style={{ margin: 0, color: "#8a90a2" }}>Nothing here yet.</p>}
    </div>
  );
  if (s.kind === "cover") {
    return (
      <div aria-label="Cover preview" className="grid" style={{ aspectRatio: "297 / 210", background: "#fff", color: "#212534", fontFamily: PAGE_FONT, gridTemplateColumns: "35% minmax(0,1fr)", boxShadow: "0 2px 18px rgba(0,0,0,.35)", overflow: "hidden" }}>
        <div className="flex flex-col justify-between p-5" style={{ background: NAVY, borderRight: `5px solid ${BID_ACCENT}`, color: "#fff" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/psg-logo.png" alt="" style={{ width: "70%", maxWidth: 160, background: "#fff", padding: 4 }} />
          <div><div className="font-bold">{data.company}</div><div className="text-xs" style={{ color: "#c8d0e6" }}>{data.tender.closesAt ? new Date(data.tender.closesAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : ""}</div></div>
        </div>
        <div className="flex min-w-0 flex-col gap-2 p-6">
          <span style={{ color: GOLD_INK, fontSize: 11, fontWeight: 700, letterSpacing: ".12em" }}>PROPOSAL</span>
          <h3 className="m-0" style={{ color: NAVY, fontFamily: PAGE_FONT, fontWeight: 700, fontSize: "clamp(20px, 3vw, 32px)", lineHeight: 1.15, textWrap: "balance" }}>{mark(s.title)}</h3>
          {(s.subtitle ?? (data.tender.buyer ? `Prepared for ${data.tender.buyer}` : null)) && <p className="m-0" style={{ color: "#6e7487", fontSize: 15 }}>{mark(s.subtitle ?? `Prepared for ${data.tender.buyer}`)}</p>}
          {s.body && <p className="m-0" style={{ fontSize: 12.5 }}>{mark(s.body)}</p>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {img && <img src={img} alt="" style={{ marginTop: "auto", maxHeight: "45%", maxWidth: "100%", objectFit: "contain", alignSelf: "flex-start" }} />}
        </div>
      </div>
    );
  }
  return (
    <div aria-label={`Page preview: ${s.title}`} className="flex flex-col" style={{ aspectRatio: "297 / 210", minHeight: 0, background: "#fff", color: "#212534", fontFamily: PAGE_FONT, padding: "3.5% 5.4%", boxShadow: "0 2px 18px rgba(0,0,0,.35)" }}>
      <div className="flex flex-wrap justify-between gap-2" style={{ fontSize: 10.5, borderBottom: `1.5px solid ${BID_ACCENT}`, paddingBottom: 5 }}>
        <span style={{ color: GOLD_INK, fontWeight: 700, letterSpacing: ".08em" }}>{num} · {s.title.toUpperCase()}</span>
        <span style={{ color: "#6e7487" }}>{data.company} · {data.tender.title}</span>
      </div>
      <h3 className="m-0" style={{ color: NAVY, fontFamily: PAGE_FONT, fontWeight: 700, fontSize: "clamp(18px, 2.4vw, 26px)", margin: "14px 0 2px", textWrap: "balance" }}>{s.title}</h3>
      {s.subtitle && <p className="m-0" style={{ color: "#6e7487", fontSize: 14 }}>{s.subtitle}</p>}
      <div className="mt-4 min-h-0 flex-1">
        {img ? (
          <div className="grid gap-5 sm:grid-cols-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={img} alt={s.image?.name ?? ""} style={{ maxWidth: "100%", maxHeight: 360, objectFit: "contain", border: "1px solid #dee2ec", alignSelf: "start" }} />
            <div className="min-w-0">{text}</div>
          </div>
        ) : <div style={{ columns: "2 260px", columnGap: 28 }}>{text}</div>}
      </div>
    </div>
  );
}

/** [placeholders] highlighted, as on the Questions page. */
function mark(s: string) {
  const parts = s.split(/(\[[^\[\]\n]{1,80}\])/g);
  return parts.map((p, i) => (i % 2 ? <mark key={i} style={{ background: "#fde7b0", color: "#5a3b00", padding: "0 2px" }}>{p}</mark> : p));
}

// ── Editing one section ───────────────────────────────────────────────────────

function SectionEditor({ s, data, tenderId, send, onDeleted }: {
  s: Section; data: ProposalData; tenderId: number;
  send: (url: string, method: string, body?: unknown) => Promise<ProposalData | null>; onDeleted: () => void;
}) {
  const kind = s.kind as SectionKind;
  const [title, setTitle] = useState(s.title);
  const [subtitle, setSubtitle] = useState(s.subtitle ?? "");
  const [text, setText] = useState(s.text);
  const [questionId, setQuestionId] = useState(s.questionId ? String(s.questionId) : "");
  const [libraryAnswerId, setLibraryAnswerId] = useState(s.libraryAnswerId ? String(s.libraryAnswerId) : "");
  const [caseIds, setCaseIds] = useState<number[]>(s.caseIds);
  const [cvIds, setCvIds] = useState<number[]>(s.cvIds);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const url = `/api/tenders/${tenderId}/proposal/sections/${s.id}`;
  const own = OWN_TEXT_KINDS.includes(kind);
  const dirty = title !== s.title || subtitle !== (s.subtitle ?? "") || text !== s.text || questionId !== (s.questionId ? String(s.questionId) : "")
    || libraryAnswerId !== (s.libraryAnswerId ? String(s.libraryAnswerId) : "") || caseIds.join() !== s.caseIds.join() || cvIds.join() !== s.cvIds.join();

  async function save(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy("save");
    const body: Record<string, unknown> = { title, subtitle, text };
    if (kind === "question") body.questionId = questionId || null;
    if (kind === "library") body.libraryAnswerId = libraryAnswerId || null;
    if (kind === "cases") body.caseIds = caseIds;
    if (kind === "team") body.cvIds = cvIds;
    const d = await send(url, "PATCH", body);
    setBusy(null);
    setNote(d ? "Saved" : null);
  }

  async function draft() {
    if (text.trim() && !(await confirmDialog("Replace what's written with an AI draft? You can still edit it before saving.", { confirmLabel: "Draft it" }))) return;
    setBusy("draft"); setNote(null);
    let res: Response;
    try {
      res = await fetch(`/api/tenders/${tenderId}/proposal/summary`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current: text }) });
    } catch {
      setBusy(null);
      return void alertDialog(OFFLINE);
    }
    const d = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) { void alertDialog(d.error ?? "Couldn't draft it"); return; }
    setText(d.text);
    setNote("AI draft below: check it, fill the [placeholders], then save.");
  }

  async function upload(files: File[]) {
    const f = files[0];
    if (!f) return;
    setBusy("image");
    const fd = new FormData();
    fd.append("file", f);
    let res: Response;
    try {
      res = await fetch(`${url}/image`, { method: "POST", body: fd });
    } catch {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
      return void alertDialog(OFFLINE);
    }
    const d = await res.json().catch(() => ({}));
    setBusy(null);
    if (fileRef.current) fileRef.current.value = "";
    if (!res.ok) { void alertDialog(d.error ?? "Couldn't add the picture"); return; }
    await send(`/api/tenders/${tenderId}/proposal`, "GET");
  }

  async function removeImage() {
    if (!(await confirmDialog("Take the picture off this section?", { confirmLabel: "Remove", danger: true }))) return;
    await send(`${url}/image`, "DELETE");
  }

  async function remove() {
    if (!(await confirmDialog(`Take "${s.title}" out of the proposal? The answer, case studies or CVs it uses aren't touched.`, { confirmLabel: "Take it out", danger: true }))) return;
    if (await send(url, "DELETE")) onDeleted();
  }

  const toggle = (list: number[], set: (x: number[]) => void, id: number) => set(list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
  const textLabel = own ? (kind === "cover" ? "A line or two under the title (optional)" : kind === "price" ? "Price summary" : "Words")
    : kind === "about" ? "About us (leave blank to use the company profile's)" : "Intro above it (optional)";

  return (
    <form onSubmit={save} className="nl-panel flex flex-col gap-3 p-4" aria-label={`Edit ${s.title}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="m-0 text-base font-bold">{SECTION_KIND_LABEL[kind] ?? "Section"}</h2>
        {s.warn && <Chip tone="warn">{s.warn}</Chip>}
        <button type="button" className="ml-auto nl-focus inline-flex items-center gap-1 text-sm underline" style={{ ...linkBtn, ...muted }} onClick={remove}><Trash2 size={14} aria-hidden="true" />Take out</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={kind === "cover" ? "Title" : "Heading"}><input style={inp} value={title} onChange={e => setTitle(e.target.value)} maxLength={160} required /></Field>
        <Field label={kind === "cover" ? "Line under the title" : "Line under the heading (optional)"}><input style={inp} value={subtitle} onChange={e => setSubtitle(e.target.value)} maxLength={240} placeholder={kind === "cover" && data.tender.buyer ? `Prepared for ${data.tender.buyer}` : ""} /></Field>
      </div>

      {kind === "question" && (
        <Field label="Answer to">
          <select style={inp} value={questionId} onChange={e => setQuestionId(e.target.value)}>
            <option value="">Pick a question</option>
            {data.options.questions.map(q => <option key={q.id} value={q.id}>{q.number} · {q.title}{q.status === "ready" ? "" : " (not approved)"}</option>)}
          </select>
        </Field>
      )}
      {kind === "question" && s.questionId && <Link href={`/tenders/${tenderId}?section=questions&q=${s.questionId}`} className="text-sm underline" style={{ color: "var(--nl-text)" }}>Edit the answer in Questions →</Link>}
      {kind === "library" && (
        <Field label="Library answer">
          <select style={inp} value={libraryAnswerId} onChange={e => setLibraryAnswerId(e.target.value)}>
            <option value="">Pick an answer</option>
            {data.options.library.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
        </Field>
      )}
      {(kind === "cases" || kind === "team") && (
        <fieldset className="m-0 flex flex-col gap-1 p-0" style={{ border: 0 }}>
          <legend className="nl-caps mb-1">{kind === "cases" ? "Case studies" : "People"}</legend>
          {(kind === "cases" ? data.options.cases.map(c => ({ id: c.id, label: c.title })) : data.options.cvs.map(c => ({ id: c.id, label: `${c.name}${c.role ? `, ${c.role}` : ""}` }))).map(o => (
            <label key={o.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={(kind === "cases" ? caseIds : cvIds).includes(o.id)} onChange={() => kind === "cases" ? toggle(caseIds, setCaseIds, o.id) : toggle(cvIds, setCvIds, o.id)} />
              {o.label}
            </label>
          ))}
          {!(kind === "cases" ? data.options.cases : data.options.cvs).length && <span className="text-sm" style={muted}>None in the <Link href={`/tenders/library?tab=${kind === "cases" ? "cases" : "cvs"}`} className="underline" style={{ color: "var(--nl-text)" }}>library</Link> yet.</span>}
        </fieldset>
      )}
      {kind === "policies" && <p className="m-0 text-sm" style={muted}>Lists the in-date insurance, accreditations, certificates and policies from the <Link href="/compliance" className="underline" style={{ color: "var(--nl-text)" }}>compliance register</Link>.</p>}

      <Field label={textLabel}>
        <textarea style={{ ...inp, minHeight: own ? 220 : 90, resize: "vertical", lineHeight: 1.5 }} value={text} onChange={e => setText(e.target.value)} maxLength={60000} />
      </Field>
      <p className="m-0 text-xs" style={muted}>A blank line starts a new paragraph. Start a line with &quot;- &quot; for a bullet or &quot;## &quot; for a subheading.</p>

      <FileDrop onFiles={upload} disabled={!!busy} label="Drop the picture here" className="flex flex-wrap items-center gap-3">
        {s.image ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${url}/image?v=${s.image.v}`} alt="" style={{ height: 56, maxWidth: 120, objectFit: "contain", background: "#fff" }} />
            <span className="text-sm" style={{ overflowWrap: "anywhere" }}>{s.image.name}</span>
            <button type="button" className="nl-focus text-sm underline" style={{ ...linkBtn, ...muted }} onClick={removeImage}>Remove</button>
          </>
        ) : <span className="text-sm" style={muted}>A picture beside the words (a room plan, CAD drawing or photo): PNG or JPEG.</span>}
        <button type="button" className="nl-btn nl-btn-outline" onClick={() => fileRef.current?.click()} disabled={!!busy}><ImagePlus size={16} aria-hidden="true" />{busy === "image" ? "Adding…" : s.image ? "Replace picture" : "Add a picture"}</button>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg" hidden onChange={e => upload(Array.from(e.target.files ?? []))} />
      </FileDrop>

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="nl-btn nl-btn-primary" disabled={!!busy || !dirty}>{busy === "save" ? "Saving…" : "Save"}</button>
        {kind === "summary" && <button type="button" className="nl-btn nl-btn-outline" onClick={draft} disabled={!!busy}><Sparkles size={16} aria-hidden="true" />{busy === "draft" ? "Drafting… (up to a minute)" : "Draft with AI"}</button>}
        {note && <span role="status" className="text-sm" style={muted}>{note}</span>}
        {dirty && !busy && <span className="text-xs" style={{ color: "var(--nl-warn)" }}>Not saved yet</span>}
      </div>
    </form>
  );
}

// ── Adding a section ──────────────────────────────────────────────────────────

function AddSection({ data, onClose, onAdd }: { data: ProposalData; onClose: () => void; onAdd: (body: Record<string, unknown>) => Promise<void> }) {
  const hasCover = data.sections.some(s => s.kind === "cover");
  const kinds = SECTION_KINDS.filter(([k]) => k !== "cover" || !hasCover);
  const [kind, setKind] = useState<SectionKind>("text");
  const [title, setTitle] = useState("");
  const [questionId, setQuestionId] = useState("");
  const [libraryAnswerId, setLibraryAnswerId] = useState("");
  const [busy, setBusy] = useState(false);
  const q = data.options.questions.find(x => String(x.id) === questionId);
  const l = data.options.library.find(x => String(x.id) === libraryAnswerId);
  const autoTitle = kind === "question" ? q?.title : kind === "library" ? l?.title : SECTION_KIND_LABEL[kind];
  const ready = (kind !== "question" || !!questionId) && (kind !== "library" || !!libraryAnswerId);

  return (
    <Modal title="Add a section" onClose={onClose}>
      <form className="flex flex-col gap-3" onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        await onAdd({ kind, title: title.trim() || autoTitle || "Section", ...(kind === "question" ? { questionId } : {}), ...(kind === "library" ? { libraryAnswerId } : {}) });
        setBusy(false);
      }}>
        <Field label="What goes in it">
          <select style={inp} value={kind} onChange={e => setKind(e.target.value as SectionKind)}>
            {kinds.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </Field>
        {kind === "question" && (
          <Field label="Question">
            <select style={inp} value={questionId} onChange={e => setQuestionId(e.target.value)} required>
              <option value="">Pick a question</option>
              {data.options.questions.map(x => <option key={x.id} value={x.id}>{x.number} · {x.title}</option>)}
            </select>
          </Field>
        )}
        {kind === "library" && (
          <Field label="Library answer">
            <select style={inp} value={libraryAnswerId} onChange={e => setLibraryAnswerId(e.target.value)} required>
              <option value="">Pick an answer</option>
              {data.options.library.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}
            </select>
          </Field>
        )}
        <Field label="Heading"><input style={inp} value={title} onChange={e => setTitle(e.target.value)} placeholder={autoTitle ?? ""} maxLength={160} /></Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="nl-btn nl-btn-outline" onClick={onClose}>Cancel</button>
          <button type="submit" className="nl-btn nl-btn-primary" disabled={busy || !ready}>{busy ? "Adding…" : "Add"}</button>
        </div>
      </form>
    </Modal>
  );
}
