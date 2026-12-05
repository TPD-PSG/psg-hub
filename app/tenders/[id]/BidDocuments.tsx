"use client";

// Documents from the buyer (build brief, stage 3): the ITT, specification, pricing schedule, contract
// and forms, kept with the bid. "Read the questions with AI" pulls out the questions, weightings,
// word limits and what each must cover; a person ticks the ones to keep before they're added.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Upload } from "lucide-react";
import { Button, Chip, EmptyState } from "@/components/nl";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { FileDrop } from "@/components/FileDrop";
import { DOC_KINDS } from "@/lib/bidCore";
import { BID_ACCENT, inp } from "../tenderUi";
import { sendBid, type BidData, type ReadResult } from "./bidTypes";
import type { TenderDetail } from "./TenderView";

const READABLE = ["application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain"];
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }) : "—");
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const muted = { color: "var(--nl-text-muted)" } as const;

const OFFLINE = "Couldn't reach the Hub. Check your connection and try again.";

export default function BidDocuments({ t, initial, onTender }: { t: TenderDetail; initial: BidData; onTender: (t: TenderDetail) => void }) {
  const router = useRouter();
  const [bid, setBid] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(initial.reading);
  const [result, setResult] = useState<ReadResult | null>(null);
  const readable = bid.documents.filter(d => READABLE.includes(d.mime));
  const [chosen, setChosen] = useState<number[]>(() => readable.map(d => d.id));

  // Show any reading result waiting, and keep asking while one is running
  useEffect(() => {
    let live = true;
    const load = async () => {
      const d = await fetch(`/api/tenders/${t.id}/documents/read`).then(r => (r.ok ? r.json() : null)).catch(() => null);
      if (!live || !d) return;
      setReading(d.running);
      if (!d.running) setResult(d.result);
    };
    load();
    if (!reading) return () => { live = false; };
    const timer = setInterval(load, 5000);
    return () => { live = false; clearInterval(timer); };
  }, [t.id, reading]);

  async function upload(files: File[]) {
    if (!files.length || busy) return;
    const fd = new FormData();
    for (const f of files) fd.append("file", f);
    setBusy(true);
    let res: Response;
    try {
      res = await fetch(`/api/tenders/${t.id}/documents`, { method: "POST", body: fd });
    } catch {
      setBusy(false);
      return alertDialog(OFFLINE);
    }
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return alertDialog(d.error ?? "Couldn't upload that");
    setBid(d);
    setChosen(c => [...new Set([...c, ...d.documents.filter((x: { id: number; mime: string }) => READABLE.includes(x.mime) && !bid.documents.some(o => o.id === x.id)).map((x: { id: number }) => x.id)])]);
    if (d.errors?.length) await alertDialog(`Some files weren't added:\n${d.errors.join("\n")}`);
  }

  async function startRead() {
    const ids = chosen.filter(id => readable.some(d => d.id === id));
    if (!ids.length) return alertDialog("Tick the documents to read");
    const res = await fetch(`/api/tenders/${t.id}/documents/read`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ documentIds: ids }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return alertDialog(d.error ?? "Couldn't start reading");
    setResult(null);
    setReading(true);
  }

  async function remove(id: number, name: string) {
    if (!(await confirmDialog(`Delete "${name}" from this bid? It can't be brought back.`, { confirmLabel: "Delete", danger: true }))) return;
    const e = await sendBid(`/api/tenders/${t.id}/documents/${id}`, "DELETE", undefined, setBid);
    if (e) await alertDialog(e);
  }

  return (
    <div className="flex flex-col gap-4">
      <FileDrop onFiles={upload} disabled={busy} label="Drop the buyer's documents to upload them">
      <section className="nl-panel flex flex-col gap-3 p-4" aria-label="Documents from the buyer">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="m-0 text-base font-bold">Documents from the buyer</h2>
          <label className="nl-btn nl-btn-outline ml-auto" style={{ cursor: busy ? "wait" : "pointer" }}>
            <Upload size={16} aria-hidden="true" /> {busy ? "Uploading…" : "Upload documents"}
            <input type="file" multiple hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.zip" onChange={e => { upload(Array.from(e.target.files ?? [])); e.target.value = ""; }} disabled={busy} />
          </label>
        </div>
        <p className="m-0 text-sm" style={muted}>Everything the buyer sent: the ITT, specification, pricing schedule, contract and forms. Drag files here or choose Upload documents. They stay with the bid.</p>
        {bid.documents.length === 0 ? (
          <div style={{ border: "2px dashed var(--nl-border)" }}><EmptyState title="No documents yet" line="Download the tender pack from the buyer's portal, then drag the files here or choose Upload documents." /></div>
        ) : (
          <div className="flex flex-col">
            {bid.documents.map(d => (
              <div key={d.id} className="flex flex-wrap items-center gap-3 py-2.5" style={{ borderTop: "1px solid var(--nl-border)" }}>
                {READABLE.includes(d.mime) && (
                  <input type="checkbox" aria-label={`Read ${d.name} with AI`} checked={chosen.includes(d.id)} onChange={e => setChosen(c => (e.target.checked ? [...c, d.id] : c.filter(x => x !== d.id)))} />
                )}
                <div className="flex flex-col min-w-0" style={{ flex: "1 1 260px" }}>
                  <a href={`/api/tenders/${t.id}/documents/${d.id}`} className="text-sm font-bold underline nl-focus" style={{ color: "var(--nl-text)", wordBreak: "break-word" }}>{d.name}</a>
                  <span className="text-xs" style={muted}>{size(d.size)} · received {day(d.receivedAt)}{d.uploadedBy ? ` · ${d.uploadedBy.name}` : ""}{d.readAt ? ` · questions read ${day(d.readAt)}` : ""}</span>
                </div>
                <select aria-label="Kind" value={d.kind} onChange={e => sendBid(`/api/tenders/${t.id}/documents/${d.id}`, "PATCH", { kind: e.target.value }, setBid)} style={{ ...inp, width: "auto", minHeight: 34 }}>
                  {DOC_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <input aria-label="Version" placeholder="Version" defaultValue={d.version ?? ""} onBlur={e => { if (e.target.value !== (d.version ?? "")) sendBid(`/api/tenders/${t.id}/documents/${d.id}`, "PATCH", { version: e.target.value }, setBid); }} style={{ ...inp, width: 100, minHeight: 34 }} />
                {bid.canApprove && <button type="button" className="text-xs underline nl-focus" style={{ ...muted, background: "none", border: 0, cursor: "pointer" }} onClick={() => remove(d.id, d.name)}>Delete</button>}
              </div>
            ))}
          </div>
        )}
      </section>
      </FileDrop>

      {readable.length > 0 && (
        <section className="nl-panel flex flex-col gap-3 p-4" aria-label="Read the questions" style={{ borderColor: reading ? BID_ACCENT : undefined }}>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-col gap-1 min-w-0" style={{ flex: "1 1 300px" }}>
              <h2 className="m-0 text-base font-bold">Read the questions with AI</h2>
              <span className="text-sm" style={muted}>Pulls out each question word for word, with its weighting, word limit and what the documents say it must cover, plus the closing date and award criteria. You check the list before anything is added. Excel files aren&apos;t read.</span>
            </div>
            <Button icon={Sparkles} onClick={startRead} disabled={reading}>{reading ? "Reading…" : `Read ${chosen.filter(id => readable.some(d => d.id === id)).length} ticked`}</Button>
          </div>
          {reading && <p role="status" className="m-0 text-sm" style={muted}>Reading the documents. A long ITT takes a minute or two; you can leave this page and come back.</p>}
          {result && !result.ok && <p role="alert" className="m-0 text-sm" style={{ color: "var(--nl-bad)" }}>{result.error}</p>}
          {result && result.ok && <ReadList t={t} result={result} existing={bid.questions.length} onDone={async () => {
            await fetch(`/api/tenders/${t.id}/documents/read`, { method: "DELETE" });
            setResult(null);
            router.push(`/tenders/${t.id}?section=questions`);
          }} onTender={onTender} />}
        </section>
      )}
    </div>
  );
}

function ReadList({ t, result, existing, onDone, onTender }: { t: TenderDetail; result: Extract<ReadResult, { ok: true }>; existing: number; onDone: () => void; onTender: (t: TenderDetail) => void }) {
  const [keep, setKeep] = useState<boolean[]>(() => result.questions.map(() => true));
  const det = result.details;
  const changes = [
    det.closesAt ? { k: "closesAt", label: "Closing date", value: det.closesAt.replace("T", " ") } : null,
    det.clarifyBy ? { k: "clarifyBy", label: "Clarifications by", value: det.clarifyBy.replace("T", " ") } : null,
    det.awardCriteria && !t.awardCriteria ? { k: "awardCriteria", label: "Award criteria", value: det.awardCriteria } : null,
    det.summary && !t.summary ? { k: "summary", label: "Summary", value: det.summary } : null,
  ].filter((x): x is { k: string; label: string; value: string } => !!x);
  const [useDetails, setUseDetails] = useState(changes.length > 0);
  const [busy, setBusy] = useState(false);

  async function add() {
    const picked = result.questions.filter((_, i) => keep[i]);
    setBusy(true);
    try {
      if (picked.length) {
        const res = await fetch(`/api/tenders/${t.id}/questions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ questions: picked }) });
        if (!res.ok) return alertDialog((await res.json().catch(() => ({}))).error ?? "Couldn't add them");
      }
      if (useDetails && changes.length) {
        const res = await fetch(`/api/tenders/${t.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(changes.map(c => [c.k, (det as Record<string, string | null>)[c.k]]))) });
        if (res.ok) onTender(await res.json()); else await alertDialog((await res.json().catch(() => ({}))).error ?? "The dates weren't saved");
      }
    } catch {
      return alertDialog(OFFLINE);
    } finally {
      setBusy(false);
    }
    onDone();
  }

  return (
    <div className="flex flex-col gap-3">
      <span className="text-sm font-bold">Found {result.questions.length} {result.questions.length === 1 ? "question" : "questions"}. Untick any that aren&apos;t questions we answer in writing.{existing ? ` This bid already has ${existing}; these are added after them.` : ""}</span>
      <div className="flex flex-col">
        {result.questions.map((q, i) => (
          <label key={i} className="flex items-start gap-3 py-2" style={{ borderTop: "1px solid var(--nl-border)", opacity: keep[i] ? 1 : 0.55 }}>
            <input type="checkbox" checked={keep[i]} onChange={e => setKeep(k => k.map((x, j) => (j === i ? e.target.checked : x)))} style={{ marginTop: 3 }} />
            <span className="flex flex-col gap-1 min-w-0">
              <span className="text-sm"><strong>{q.number}</strong> {q.wording}</span>
              <span className="flex flex-wrap gap-1.5">
                {q.weighting != null && <span className="nl-chip">{q.weighting}%</span>}
                {q.wordLimit != null && <span className="nl-chip">{q.wordLimit.toLocaleString("en-GB")} words</span>}
                {q.charLimit != null && <span className="nl-chip">{q.charLimit.toLocaleString("en-GB")} characters</span>}
                {q.guidance && <Chip>Has guidance</Chip>}
              </span>
            </span>
          </label>
        ))}
      </div>
      {changes.length > 0 && (
        <label className="flex items-start gap-3 text-sm p-3" style={{ background: "var(--nl-bg)" }}>
          <input type="checkbox" checked={useDetails} onChange={e => setUseDetails(e.target.checked)} style={{ marginTop: 3 }} />
          <span className="flex flex-col gap-1">
            <span>Also update the tender with what the documents say:</span>
            {changes.map(c => <span key={c.k} style={muted}><strong style={{ color: "var(--nl-text)" }}>{c.label}:</strong> {c.value}</span>)}
          </span>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="nl-btn nl-btn-primary" onClick={add} disabled={busy}>{busy ? "Adding…" : `Add ${keep.filter(Boolean).length} questions`}</button>
        <button type="button" className="nl-btn nl-btn-outline" onClick={async () => { if (await confirmDialog("Throw away this list? You can read the documents again.", { confirmLabel: "Throw away" })) onDone(); }}>Throw away the list</button>
      </div>
    </div>
  );
}
