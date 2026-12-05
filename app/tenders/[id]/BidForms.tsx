"use client";

// Forms (build brief, screen 4, stage 4): the buyer's forms as tabs. Each field shows its value,
// where it came from and its status (Filled from Hub, Attached, Needs you, Filled in), with a
// filter for "Needs you". Copy each answer (or all of them) for the portal, or download the buyer's
// Word or Excel form with our answers in it. The Hub never submits anything.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Copy, Download, Plus, RefreshCw, Sparkles } from "lucide-react";
import { Button, Chip, EmptyState } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { FIELD_STATUS_LABEL, FIELD_STATUS_TONE, FORM_KINDS, formProgress, portalText } from "@/lib/bidFormsCore";
import { BID_ACCENT, Field, inp } from "../tenderUi";
import type { TenderDetail } from "./TenderView";

type FormField = {
  id: number; part: string | null; label: string; hint: string | null; source: string; value: string; status: string; anchor: string | null; from: string;
  complianceItem: { id: number; name: string; documents: number } | null; updatedBy: { id: number; name: string } | null; updatedAt: string;
};
type BidFormT = { id: number; name: string; kind: string; document: { id: number; name: string; mime: string } | null; canDownload: boolean; fields: FormField[] };
export type FormsData = {
  forms: BidFormT[]; documents: { id: number; name: string; mime: string; kind: string }[];
  entities: { id: number; name: string; shortName: string | null; hasProfile: boolean }[]; entityId: number | null;
  sources: { key: string; label: string; group: string }[]; canApprove: boolean; reading: boolean;
};
type ReadResult = { at: string; ok: true; formId: number; fields: number; source: string } | { at: string; ok: false; source: string; error: string };

const muted = { color: "var(--nl-text-muted)" } as const;
const linkBtn = { background: "none", border: 0, cursor: "pointer", padding: 0 } as const;

const OFFLINE = "Couldn't reach the Hub. Check your connection and try again.";

async function send(url: string, method: string, body: unknown, onData: (d: FormsData) => void): Promise<string | null> {
  // A network failure comes back as a message too, so callers' busy flags always reset.
  let res: Response;
  try {
    res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    return OFFLINE;
  }
  const d = await res.json().catch(() => ({}));
  if (!res.ok) return d.error ?? "That didn't save";
  if ("forms" in d) onData(d);
  return null;
}
async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export default function BidForms({ t, initial }: { t: TenderDetail; initial: FormsData }) {
  const router = useRouter();
  const params = useSearchParams();
  const [data, setData] = useState(initial);
  const [selId, setSelId] = useState<number | null>(() => Number(params?.get("form")) || initial.forms[0]?.id || null);
  const [onlyNeeds, setOnlyNeeds] = useState(false);
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const [fieldModal, setFieldModal] = useState<FormField | "new" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [reading, setReading] = useState(initial.reading);
  const [readResult, setReadResult] = useState<ReadResult | null>(null);
  const form = data.forms.find(f => f.id === selId) ?? data.forms[0] ?? null;
  const base = `/api/tenders/${t.id}/forms`;

  // While AI reads a form, ask every 5 seconds; once it's done, show the new form
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(async () => {
      const d = await fetch(`${base}/read`).then(r => (r.ok ? r.json() : null)).catch(() => null);
      if (!d || d.running) return;
      setReading(false);
      setReadResult(d.result);
      const fresh = await fetch(base).then(r => (r.ok ? r.json() : null)).catch(() => null);
      if (fresh) setData(fresh);
      if (d.result?.ok) setSelId(d.result.formId);
      await fetch(`${base}/read`, { method: "DELETE" });
    }, 5000);
    return () => clearInterval(timer);
  }, [reading, base]);

  function pick(id: number) {
    setSelId(id);
    setNote(null);
    router.replace(`/tenders/${t.id}?section=forms&form=${id}`, { scroll: false });
  }
  async function refresh() {
    setBusy("refresh");
    let res: Response;
    try {
      res = await fetch(`${base}/refresh`, { method: "POST" });
    } catch {
      setBusy(null);
      return alertDialog(OFFLINE);
    }
    const d = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return alertDialog(d.error ?? "Couldn't refresh");
    setData(d);
    setNote(d.changed ? `${d.changed} ${d.changed === 1 ? "field" : "fields"} updated from the Hub.` : "Everything is already up to date with the Hub.");
  }
  async function setEntity(id: string) {
    const e = await send(base, "PATCH", { bidEntityId: id ? Number(id) : null }, setData);
    if (e) await alertDialog(e);
  }
  async function copyAll() {
    if (!form) return;
    const ok = await copy(portalText(form, form.fields));
    setNote(ok ? `Copied all ${form.fields.length} answers. Paste them into the portal, then check each one there.` : "Your browser didn't allow copying. Use the copy button on each field instead.");
  }
  async function download() {
    if (!form) return;
    setBusy("download");
    let res: Response;
    try {
      res = await fetch(`${base}/${form.id}/download`);
    } catch {
      setBusy(null);
      return alertDialog(OFFLINE);
    }
    setBusy(null);
    if (!res.ok) { const d = await res.json().catch(() => ({})); return alertDialog(d.error ?? "Couldn't fill in the form"); }
    const placed = Number(res.headers.get("X-Placed") ?? 0), missed = Number(res.headers.get("X-Missed") ?? 0);
    const blob = await res.blob();
    const name = decodeURIComponent((res.headers.get("Content-Disposition") ?? "").match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? form.document?.name ?? "form");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setNote(`Downloaded with ${placed} ${placed === 1 ? "answer" : "answers"} filled in.${missed ? ` ${missed} couldn't be placed in the buyer's layout: copy ${missed === 1 ? "it" : "them"} in by hand.` : ""} Check it before you upload it.`);
  }

  const entity = data.entities.find(e => e.id === data.entityId);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        {data.entities.length > 1 ? (
          <label className="flex flex-col gap-1 text-sm" style={{ minWidth: 220 }}>
            <span className="nl-caps">Bidding as</span>
            <select value={data.entityId ?? ""} onChange={e => setEntity(e.target.value)} style={{ ...inp, minHeight: 36 }}>
              {data.entities.map(e => <option key={e.id} value={e.id}>{e.name}{e.hasProfile ? "" : " (no company profile yet)"}</option>)}
            </select>
          </label>
        ) : entity ? <span className="text-sm" style={muted}>Bidding as <strong style={{ color: "var(--nl-text)" }}>{entity.name}</strong></span> : null}
        {entity && !entity.hasProfile && <span className="text-sm" style={{ color: "var(--nl-warn)" }}>Fill in its <Link href="/tenders/library?tab=profile" className="underline" style={{ color: "inherit" }}>company profile</Link> so the forms can fill from it.</span>}
        <span className="ml-auto flex flex-wrap gap-2">
          {data.forms.length > 0 && <Button kind="outline" icon={RefreshCw} onClick={refresh} disabled={!!busy}>{busy === "refresh" ? "Refreshing…" : "Refresh from Hub"}</Button>}
          <Button icon={Plus} onClick={() => setAdding(true)} disabled={reading}>Add a form</Button>
        </span>
      </div>

      {reading && <div role="status" className="nl-panel p-4 text-sm" style={{ borderColor: BID_ACCENT }}>Reading the buyer&apos;s form and matching each field to the Hub. This takes a minute or two; you can leave this page and come back.</div>}
      {readResult && !readResult.ok && <div role="alert" className="nl-panel p-4 text-sm" style={{ color: "var(--nl-bad)" }}>{readResult.source}: {readResult.error}</div>}

      {data.forms.length === 0 ? (
        <div className="nl-panel">
          <EmptyState title="No forms yet" line="Start from a standard supplier questionnaire or form of tender, or let AI read the buyer's own form. Everything the Hub knows fills in by itself."
            action={<Button icon={Plus} onClick={() => setAdding(true)} disabled={reading}>Add a form</Button>} />
        </div>
      ) : form && (
        <>
          <nav aria-label="Forms" className="flex flex-wrap gap-1" style={{ borderBottom: "1px solid var(--nl-border)" }}>
            {data.forms.map(f => {
              const p = formProgress(f.fields);
              return (
                <button key={f.id} type="button" onClick={() => pick(f.id)} aria-current={f.id === form.id ? "page" : undefined} className="nl-focus text-sm"
                  style={{ padding: "10px 14px", fontWeight: 600, background: "none", border: 0, cursor: "pointer", color: f.id === form.id ? "var(--nl-text)" : "var(--nl-text-muted)", borderBottom: `3px solid ${f.id === form.id ? BID_ACCENT : "transparent"}`, marginBottom: -1 }}>
                  {f.name}{p.total ? <span style={muted}> · {p.pct}% filled</span> : null}
                </button>
              );
            })}
          </nav>
          <FormBody key={form.id} t={t} form={form} data={data} setData={setData} onlyNeeds={onlyNeeds} setOnlyNeeds={setOnlyNeeds} onEditField={setFieldModal} />
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="nl-btn nl-btn-outline" onClick={() => setSettings(true)}>Form settings</button>
            <button type="button" className="nl-btn nl-btn-outline" onClick={() => setFieldModal("new")}><Plus size={16} aria-hidden="true" />Add a field</button>
            <span className="ml-auto flex flex-wrap gap-2">
              <button type="button" className="nl-btn nl-btn-outline" onClick={copyAll} disabled={!form.fields.length}><Copy size={16} aria-hidden="true" />Copy answers for the portal</button>
              {form.canDownload && <button type="button" className="nl-btn nl-btn-primary" onClick={download} disabled={!!busy}><Download size={16} aria-hidden="true" />{busy === "download" ? "Filling in…" : "Download as filled-in form"}</button>}
            </span>
          </div>
          {note && <p role="status" className="m-0 text-sm" style={muted}>{note}</p>}
          {!form.canDownload && <p className="m-0 text-xs" style={muted}>To download the buyer&apos;s own Word or Excel form with these answers in it, link it in Form settings.</p>}
        </>
      )}

      {adding && <AddForm t={t} data={data} onClose={() => setAdding(false)} onCreated={(d, id) => { setData(d); setSelId(id); setOnlyNeeds(false); }} onReading={() => { setReadResult(null); setReading(true); }} />}
      {settings && form && <FormSettings t={t} form={form} data={data} setData={setData} onClose={() => setSettings(false)} />}
      {fieldModal && form && <FieldModal t={t} form={form} field={fieldModal === "new" ? null : fieldModal} sources={data.sources} setData={setData} onClose={() => setFieldModal(null)} />}
    </div>
  );
}

// ── One form: parts and fields ───────────────────────────────────────────────

function FormBody({ t, form, data, setData, onlyNeeds, setOnlyNeeds, onEditField }: { t: TenderDetail; form: BidFormT; data: FormsData; setData: (d: FormsData) => void; onlyNeeds: boolean; setOnlyNeeds: (b: boolean) => void; onEditField: (f: FormField) => void }) {
  const p = formProgress(form.fields);
  const shown = onlyNeeds ? form.fields.filter(f => f.status === "needs") : form.fields;
  const parts = useMemo(() => {
    const out: { part: string | null; fields: FormField[] }[] = [];
    for (const f of shown) {
      const last = out[out.length - 1];
      if (last && last.part === f.part) last.fields.push(f); else out.push({ part: f.part, fields: [f] });
    }
    return out;
  }, [shown]);

  if (!form.fields.length) return <div className="nl-panel"><EmptyState title="This form has no fields yet" line="Add the fields the buyer's form asks for. Pick where each comes from and the Hub fills it." /></div>;
  const allDone = p.needs === 0;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3 p-3 text-sm" role="status"
        style={{ background: allDone ? "var(--nl-good-bg, rgba(43,163,107,.15))" : "var(--nl-warn-bg)", border: `1px solid ${allDone ? "var(--nl-good)" : "var(--nl-warn-border)"}` }}>
        <span><strong style={{ color: allDone ? "var(--nl-good)" : "var(--nl-text)" }}>{p.hub} of {p.total} answers filled from the Hub.</strong> {allDone ? "Nothing left that needs you. Check them before you submit." : `Check them, then fill the ${p.needs} marked "Needs you".`}</span>
        {(p.needs > 0 || onlyNeeds) && <button type="button" className="ml-auto underline font-semibold nl-focus" style={{ ...linkBtn, color: "var(--nl-text)" }} onClick={() => setOnlyNeeds(!onlyNeeds)}>{onlyNeeds ? "Show every field" : `Show only "Needs you" →`}</button>}
      </div>
      {parts.map((g, i) => (
        <section key={`${g.part}-${i}`} className="nl-panel flex flex-col p-4" aria-label={g.part ?? form.name}>
          {g.part && <h2 className="m-0 mb-2 text-base font-bold">{g.part}</h2>}
          {g.fields.map(f => <FieldRow key={f.id} t={t} form={form} f={f} setData={setData} onEdit={() => onEditField(f)} />)}
        </section>
      ))}
      {onlyNeeds && !shown.length && <div className="nl-panel p-4 text-sm">Nothing left that needs you on this form.</div>}
      {data.documents.length === 0 && form.kind === "pricing" && <p className="m-0 text-xs" style={muted}>Prices aren&apos;t filled from the Hub yet: type them in from the job&apos;s quote.</p>}
    </>
  );
}

function FieldRow({ t, form, f, setData, onEdit }: { t: TenderDetail; form: BidFormT; f: FormField; setData: (d: FormsData) => void; onEdit: () => void }) {
  const [value, setValue] = useState(f.value);
  const [seen, setSeen] = useState(f.value);
  if (seen !== f.value) { setSeen(f.value); setValue(f.value); }
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const url = `/api/tenders/${t.id}/forms/${form.id}/fields/${f.id}`;
  const needs = f.status === "needs";
  const long = value.length > 90 || value.includes("\n") || f.source === "profile.about";
  const ref = useRef<HTMLTextAreaElement>(null);

  async function save() {
    if (value.trim() === f.value.trim()) return;
    setSaving(true);
    const e = await send(url, "PATCH", { value }, setData);
    setSaving(false);
    if (e) await alertDialog(e);
  }
  async function useHub() {
    const e = await send(url, "PATCH", { refill: true }, setData);
    if (e) await alertDialog(e);
  }
  async function copyOne() {
    if (await copy(value)) { setCopied(true); setTimeout(() => setCopied(false), 1500); }
    else ref.current?.select();
  }
  const canUseHub = f.status === "done" && f.source !== "manual" && f.source !== "declaration";
  return (
    <div className="grid items-start gap-x-4 gap-y-1 py-2.5 lg:grid-cols-[minmax(0,220px)_minmax(0,1fr)_180px_170px]" style={{ borderTop: "1px solid var(--nl-border)" }}>
        <div className="flex flex-col gap-0.5 min-w-0 pt-2">
          <span className="text-sm">{f.label}</span>
          {f.hint && <span className="text-xs" style={muted}>{f.hint}</span>}
        </div>
        <textarea ref={ref} value={value} onChange={e => setValue(e.target.value)} onBlur={save} rows={long ? 3 : 1} aria-label={f.label}
          placeholder={f.source === "declaration" ? "Type your confirmation, e.g. \"Confirmed: none apply\"" : needs ? "Needs an answer" : ""}
          style={{ ...inp, minHeight: 38, resize: "vertical", lineHeight: 1.45, borderColor: needs ? BID_ACCENT : undefined }} />
        <div className="flex flex-col gap-0.5 text-xs pt-2 min-w-0" style={muted}>
          <span>{f.from}</span>
          {f.complianceItem && <Link href="/compliance" className="underline" style={{ color: "var(--nl-text-muted)" }}>{f.complianceItem.name}{f.complianceItem.documents ? " · certificate on file" : " · no file uploaded"}</Link>}
          {f.status === "done" && f.updatedBy && <span>by {f.updatedBy.name}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-1.5 lg:justify-end">
          <Chip tone={FIELD_STATUS_TONE[f.status]}>{saving ? "Saving…" : FIELD_STATUS_LABEL[f.status] ?? f.status}</Chip>
          <button type="button" onClick={copyOne} disabled={!value.trim()} className="nl-focus inline-flex items-center gap-1 text-xs" style={{ ...linkBtn, ...muted }} aria-label={`Copy ${f.label}`} title="Copy for the portal"><Copy size={14} aria-hidden="true" />{copied ? "Copied" : ""}</button>
          {canUseHub && <button type="button" onClick={useHub} className="nl-focus text-xs underline" style={{ ...linkBtn, ...muted }}>Use the Hub&apos;s</button>}
          <button type="button" onClick={onEdit} className="nl-focus text-xs underline" style={{ ...linkBtn, ...muted }} aria-label={`Edit the field ${f.label}`}>Edit</button>
        </div>
    </div>
  );
}

// ── Modals ────────────────────────────────────────────────────────────────────

function AddForm({ t, data, onClose, onCreated, onReading }: { t: TenderDetail; data: FormsData; onClose: () => void; onCreated: (d: FormsData, id: number) => void; onReading: () => void }) {
  const [docId, setDocId] = useState(data.documents.find(d => d.kind === "form")?.id ?? data.documents[0]?.id ?? 0);
  const [name, setName] = useState("");
  const [kind, setKind] = useState("other");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `/api/tenders/${t.id}/forms`;
  async function create(body: Record<string, unknown>) {
    setBusy(true);
    let res: Response;
    try {
      res = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch {
      setBusy(false);
      return setErr(OFFLINE);
    }
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(d.error ?? "Couldn't add it");
    onCreated(d, d.id);
    onClose();
  }
  async function read() {
    setBusy(true);
    let res: Response;
    try {
      res = await fetch(`${base}/read`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ documentId: docId }) });
    } catch {
      setBusy(false);
      return setErr(OFFLINE);
    }
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(d.error ?? "Couldn't start reading it");
    onReading();
    onClose();
  }
  const block = { borderTop: "1px solid var(--nl-border)", paddingTop: 12 } as const;
  return (
    <Modal title="Add a form" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <strong className="text-sm">Start from a standard form</strong>
          <span className="text-xs" style={muted}>Most buyers ask the same questions. Start from one of these, then match the labels and parts to the buyer&apos;s own form.</span>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="nl-btn nl-btn-outline" disabled={busy} onClick={() => create({ starter: "sq" })}>Supplier questionnaire</button>
            <button type="button" className="nl-btn nl-btn-outline" disabled={busy} onClick={() => create({ starter: "tender" })}>Form of tender</button>
          </div>
        </div>
        <div className="flex flex-col gap-2" style={block}>
          <strong className="text-sm">Read the buyer&apos;s form with AI</strong>
          {data.documents.length ? (
            <>
              <span className="text-xs" style={muted}>AI lists the form&apos;s fields and says which Hub fact fills each; the Hub fills them. Word and Excel forms can then be downloaded filled in.</span>
              <div className="flex flex-wrap gap-2">
                <select value={docId} onChange={e => setDocId(Number(e.target.value))} aria-label="The buyer's form" style={{ ...inp, flex: "1 1 220px", minHeight: 38 }}>
                  {data.documents.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <button type="button" className="nl-btn nl-btn-primary" disabled={busy || !docId} onClick={read}><Sparkles size={16} aria-hidden="true" />Read it</button>
              </div>
            </>
          ) : <span className="text-xs" style={muted}>Upload the buyer&apos;s form (PDF, Word or Excel) in <Link href={`/tenders/${t.id}?section=documents`} className="underline" style={{ color: "var(--nl-text)" }}>Documents from buyer</Link> first.</span>}
        </div>
        <form className="flex flex-col gap-2" style={block} onSubmit={e => { e.preventDefault(); void create({ name, kind }); }}>
          <strong className="text-sm">A blank form</strong>
          <div className="flex flex-wrap gap-2">
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Name, e.g. Appendix D – social value" aria-label="Form name" style={{ ...inp, flex: "1 1 220px", minHeight: 38 }} />
            <select value={kind} onChange={e => setKind(e.target.value)} aria-label="Kind of form" style={{ ...inp, flex: "0 1 200px", minHeight: 38 }}>{FORM_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <button type="submit" className="nl-btn nl-btn-outline" disabled={busy || !name.trim()}>Add</button>
          </div>
        </form>
        {err && <p role="alert" className="m-0 text-sm" style={{ color: "var(--nl-bad)" }}>{err}</p>}
      </div>
    </Modal>
  );
}

function FormSettings({ t, form, data, setData, onClose }: { t: TenderDetail; form: BidFormT; data: FormsData; setData: (d: FormsData) => void; onClose: () => void }) {
  const [name, setName] = useState(form.name);
  const [kind, setKind] = useState(form.kind);
  const [docId, setDocId] = useState(form.document ? String(form.document.id) : "");
  const [err, setErr] = useState<string | null>(null);
  const url = `/api/tenders/${t.id}/forms/${form.id}`;
  const linkable = data.documents.filter(d => /wordprocessingml|spreadsheetml/.test(d.mime));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const er = await send(url, "PATCH", { name, kind, documentId: docId || null }, setData);
    if (er) return setErr(er);
    onClose();
  }
  async function remove() {
    if (!(await confirmDialog(`Delete "${form.name}" and every answer on it? This can't be undone.`, { confirmLabel: "Delete", danger: true }))) return;
    const er = await send(url, "DELETE", undefined, setData);
    if (er) return setErr(er);
    onClose();
  }
  return (
    <Modal title="Form settings" onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <Field label="Name"><input value={name} onChange={e => setName(e.target.value)} required style={inp} /></Field>
        <Field label="Kind of form"><select value={kind} onChange={e => setKind(e.target.value)} style={inp}>{FORM_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="The buyer's Word or Excel file (for the filled-in download)">
          <select value={docId} onChange={e => setDocId(e.target.value)} style={inp}>
            <option value="">None</option>
            {linkable.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>
        <span className="text-xs" style={muted}>In a Word form, each answer goes in the table cell next to its label. In an Excel form, it goes in the field&apos;s cell (Edit on the field), or else the empty cell to the right of its label.</span>
        {err && <p role="alert" className="m-0 text-sm" style={{ color: "var(--nl-bad)" }}>{err}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="nl-btn nl-btn-primary">Save</button>
          <button type="button" className="nl-btn nl-btn-outline" onClick={onClose}>Cancel</button>
          {data.canApprove && <button type="button" className="nl-btn nl-btn-outline ml-auto" onClick={remove}>Delete form</button>}
        </div>
      </form>
    </Modal>
  );
}

function FieldModal({ t, form, field, sources, setData, onClose }: { t: TenderDetail; form: BidFormT; field: FormField | null; sources: FormsData["sources"]; setData: (d: FormsData) => void; onClose: () => void }) {
  const parts = [...new Set(form.fields.map(f => f.part).filter(Boolean))] as string[];
  const [f, setF] = useState({ label: field?.label ?? "", part: field?.part ?? parts[parts.length - 1] ?? "", hint: field?.hint ?? "", source: field?.source ?? "manual", anchor: field?.anchor ?? "" });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: string) => setF(p => ({ ...p, [k]: v }));
  const groups = [...new Set(sources.map(s => s.group))];
  const isExcel = !!form.document && /spreadsheetml/.test(form.document.mime);
  const base = `/api/tenders/${t.id}/forms/${form.id}/fields`;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const er = await send(field ? `${base}/${field.id}` : base, field ? "PATCH" : "POST", { ...f, anchor: f.anchor || null }, setData);
    if (er) return setErr(er);
    onClose();
  }
  async function remove() {
    if (!field || !(await confirmDialog(`Remove "${field.label}" from this form?`, { confirmLabel: "Remove", danger: true }))) return;
    const er = await send(`${base}/${field.id}`, "DELETE", undefined, setData);
    if (er) return setErr(er);
    onClose();
  }
  return (
    <Modal title={field ? "Edit field" : "Add a field"} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-3">
        <Field label="Label, as the buyer's form words it"><input value={f.label} onChange={e => set("label", e.target.value)} required style={inp} /></Field>
        <Field label="Part of the form">
          <input value={f.part} onChange={e => set("part", e.target.value)} list="form-parts" placeholder="e.g. Part 2 · Insurance" style={inp} />
          <datalist id="form-parts">{parts.map(p => <option key={p} value={p} />)}</datalist>
        </Field>
        <Field label="Fills from">
          <select value={f.source} onChange={e => set("source", e.target.value)} style={inp}>
            {groups.map(g => <optgroup key={g} label={g}>{sources.filter(s => s.group === g).map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</optgroup>)}
          </select>
        </Field>
        <Field label="Note for whoever fills it (optional)"><input value={f.hint} onChange={e => set("hint", e.target.value)} style={inp} /></Field>
        {isExcel && <Field label="Cell in the buyer's Excel form (optional)"><input value={f.anchor} onChange={e => set("anchor", e.target.value)} placeholder="e.g. C7 or SQ!C7" style={inp} /></Field>}
        {field && field.source !== f.source && <span className="text-xs" style={muted}>Changing where it comes from fills it again from the Hub.</span>}
        {err && <p role="alert" className="m-0 text-sm" style={{ color: "var(--nl-bad)" }}>{err}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="nl-btn nl-btn-primary">Save</button>
          <button type="button" className="nl-btn nl-btn-outline" onClick={onClose}>Cancel</button>
          {field && <button type="button" className="nl-btn nl-btn-outline ml-auto" onClick={remove}>Remove field</button>}
        </div>
      </form>
    </Modal>
  );
}

