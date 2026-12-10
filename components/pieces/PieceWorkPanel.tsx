"use client";

// A build's pieces on the Build or Scenic stage (TWS stage rework step 4), for PSG staff on the
// stage page and for staff logins in My work. Build: each piece's Carpentry, Fabrication and Prop
// Making, each with a checklist, marked complete (with an optional test-assembly photo) once it's
// ticked off. Scenic: approved samples and references, progress notes, Submit for internal checks
// (a photo and a to-do for the PM), and the PM marks it complete. Both: technical drawings and
// references per piece, and problems or questions to the head of department or the PM.
import { useCallback, useEffect, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { WORK_STATUS, type WorkStage } from "@/lib/pieceWork";
import { PIECE_FILE_KINDS, PUBLIC_KINDS, CERT_KINDS_PIECE, type PieceFileKind } from "@/lib/piecePublicCore";
import { card, h2, muted, input, label as lbl, btnSolid, btnLine } from "@/lib/twsUi";

type Check = { id: number; text: string; done: boolean };
type Work = { id: number; department: string; status: keyof typeof WORK_STATUS; notes: string | null; checks: Check[]; completedAt: string | null; completedBy: string | null; submittedAt: string | null; submittedBy: string | null; testPhotoUrl: string | null; submittedPhotoUrl: string | null; completeWhy: string | null; submitWhy: string | null };
type Issue = { id: number; department: string; kind: string; sendTo: string; text: string; status: string; answer: string | null; answeredBy: string | null; raisedBy: string | null; createdAt: string; canAnswer: boolean };
type Piece = { id: number; label: string; files: { id: number; kind: string; name: string; mime: string; url: string; expiresAt: string | null }[]; approvedSamples: { id: number; name: string; url: string | null }[]; issues: Issue[]; work: Work[] };
type Data = { stage: WorkStage; me: { userId: number; staff: boolean; pm: boolean }; pm: string | null; heads: Record<string, string>; departments: { key: string; label: string; head: string }[]; pieces: Piece[]; stageBlock: string | null };

const tone = (s: string): React.CSSProperties => s === "done" ? { background: "var(--tws-accent-light)" } : s === "checks" ? { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" } : s === "on" ? { background: "var(--tws-tint)" } : { border: "1px dashed var(--tws-muted)" };

export default function PieceWorkPanel({ jobId, stage, heading, onChange }: { jobId: number; stage: WorkStage; heading?: string; onChange?: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [finishing, setFinishing] = useState<number | null>(null); // work being marked complete (build: test photo)
  const [certKind, setCertKind] = useState<Record<number, boolean>>({}); // the upload form shows an expiry date for certificates
  const [raising, setRaising] = useState<{ partId: number; department: string; kind: string; sendTo: string; text: string } | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [newCheck, setNewCheck] = useState<Record<number, string>>({});

  const load = useCallback(async () => { const r = await fetch(`/api/build-pieces/${jobId}?stage=${stage}`); if (r.ok) setData(await r.json()); }, [jobId, stage]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the pieces once the panel shows
  useEffect(() => { load(); }, [load]);

  async function call(url: string, method: string, body?: unknown, form?: FormData) {
    setBusy(true);
    // finally: the busy flag always resets, even if the network drops
    let r: Response;
    try { r = await fetch(url, { method, headers: form || body === undefined ? undefined : { "Content-Type": "application/json" }, body: form ?? (body === undefined ? undefined : JSON.stringify(body)) }); }
    catch { alertDialog("Couldn't reach the Hub. Check your connection and try again."); return null; }
    finally { setBusy(false); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(d.error ?? "That didn't work"); return null; }
    setData(d); onChange?.();
    return d;
  }
  const photoForm = (workId: number, kind: "test" | "check", file: File, note = "") => { const fd = new FormData(); fd.append("photo", file); fd.append("kind", kind); fd.append("note", note); return call(`/api/piece-work/${workId}/photo`, "POST", undefined, fd); };

  if (!data) return <section style={card} aria-label={stage === "build" ? "Pieces: build" : "Pieces: scenic"}><h2 style={h2}>{heading ?? (stage === "build" ? "Build" : "Scenic")}</h2><p className="text-sm" style={muted}>Loading…</p></section>;
  const deptLabel = (k: string) => data.departments.find(d => d.key === k)?.label ?? k;
  const all = data.pieces.flatMap(p => p.work), done = all.filter(w => w.status === "done").length;

  return (
    <section style={card} className="flex flex-col gap-4 min-w-0" aria-label={stage === "build" ? "Pieces: build" : "Pieces: scenic"}>
      <div className="flex justify-between gap-2 flex-wrap items-baseline">
        <h2 style={h2}>{heading ?? (stage === "build" ? "Pieces: build" : "Pieces: scenic finish")}</h2>
        <span className="text-sm font-semibold" style={{ color: data.stageBlock ? "var(--tws-muted)" : "var(--tws-accent-ink)" }}>{all.length ? `${done} of ${all.length} complete` : ""}</span>
      </div>
      <p className="text-xs m-0" style={muted}>Project manager: {data.pm ?? "the workshop managers"}.{stage === "scenic" ? " Submit each piece for internal checks with a photo; the PM marks the finish complete." : " Tick off each piece's checklist, then mark it complete."}</p>
      {data.pieces.length === 0 && <p className="text-sm m-0" style={muted}>No pieces yet: they come from the quote&apos;s items.</p>}

      <ul className="m-0 p-0 list-none flex flex-col">
        {data.pieces.map(p => {
          const isOpen = open === p.id;
          const missing = data.departments.filter(d => !p.work.some(w => w.department === d.key));
          const openIssues = p.issues.filter(i => i.status === "open").length;
          return (
            <li key={p.id} className="py-3 flex flex-col gap-2" style={{ borderBottom: "1px solid var(--tws-line)" }}>
              <button type="button" onClick={() => setOpen(isOpen ? null : p.id)} aria-expanded={isOpen} className="flex flex-wrap justify-between gap-2 text-left">
                <span className="font-semibold">{p.label}{openIssues ? <span className="text-xs font-bold ml-2" style={{ color: "var(--tws-bad-ink)" }}>{openIssues} open</span> : null}</span>
                <span className="flex gap-1.5 flex-wrap">{p.work.map(w => <span key={w.id} className="text-[11px] font-bold px-2 py-0.5" style={tone(w.status)}>{deptLabel(w.department)}: {WORK_STATUS[w.status]}</span>)}
                  {p.work.length === 0 && <span className="text-xs" style={muted}>no {stage} work yet</span>}</span>
              </button>
              {isOpen && (
                <div className="flex flex-col gap-4 sm:pl-3">
                  {/* Approved samples and references (scenic), drawings (build) */}
                  {stage === "scenic" && p.approvedSamples.length > 0 && (
                    <div className="flex gap-2 flex-wrap" aria-label="Approved samples">
                      {p.approvedSamples.map(s => s.url && <a key={s.id} href={s.url} target="_blank" rel="noreferrer" title={s.name} className="flex flex-col text-xs" style={{ color: "var(--tws-ink)" }}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                        <img src={s.url} alt={`${s.name}, approved sample`} width={96} height={72} style={{ width: 96, height: 72, objectFit: "cover" }} />{s.name}</a>)}
                    </div>
                  )}
                  <div className="flex flex-col gap-1 text-sm" aria-label="Drawings and references">
                    <span className="text-xs font-bold uppercase" style={{ letterSpacing: "0.12em", ...muted }}>Drawings, certificates and references</span>
                    <span className="text-xs" style={muted}>Drawings and certificates show to anyone who scans the piece&apos;s label, without a login. References stay private.</span>
                    {p.files.length === 0 ? <span className="text-xs" style={muted}>None yet.</span> : p.files.map(f => (
                      <span key={f.id} className="flex gap-3 flex-wrap"><a href={f.url} target="_blank" rel="noreferrer" style={{ color: "var(--tws-accent-ink)", fontWeight: 600 }}>{(PIECE_FILE_KINDS[f.kind as PieceFileKind] ?? "File").replace(" (private)", "")}: {f.name}</a>
                        {f.expiresAt && <span className="text-xs" style={new Date(f.expiresAt).getTime() < Date.now() ? { color: "var(--tws-bad-ink)", fontWeight: 700 } : muted}>{new Date(f.expiresAt).getTime() < Date.now() ? "expired" : "valid to"} {new Date(f.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>}
                        {PUBLIC_KINDS.includes(f.kind as PieceFileKind) && <span className="text-xs" style={muted}>· on label</span>}
                        <button type="button" className="text-xs" style={muted} onClick={() => call(`/api/piece-files/${f.id}?stage=${stage}`, "DELETE")}>Remove</button></span>
                    ))}
                    <form className="flex gap-2 flex-wrap items-center" onSubmit={async e => {
                      e.preventDefault();
                      const form = e.currentTarget, el = form.elements.namedItem("files") as HTMLInputElement, kind = (form.elements.namedItem("kind") as HTMLSelectElement).value;
                      const expires = (form.elements.namedItem("expiresAt") as HTMLInputElement | null)?.value ?? "";
                      if (!el.files?.length) return alertDialog("Choose a file");
                      const fd = new FormData(); for (const f of Array.from(el.files)) fd.append("files", f); fd.append("kind", kind); fd.append("stage", stage); if (expires) fd.append("expiresAt", expires);
                      if (await call(`/api/parts/${p.id}/files`, "POST", undefined, fd)) { el.value = ""; const x = form.elements.namedItem("expiresAt") as HTMLInputElement | null; if (x) x.value = ""; }
                    }}>
                      <select name="kind" aria-label="Kind of file" style={{ ...input, width: "auto", padding: "4px 6px" }} defaultValue={stage === "scenic" ? "reference" : "drawing"} onChange={e => setCertKind({ ...certKind, [p.id]: CERT_KINDS_PIECE.includes(e.target.value as PieceFileKind) })}>
                        {(Object.keys(PIECE_FILE_KINDS) as PieceFileKind[]).map(k => <option key={k} value={k}>{PIECE_FILE_KINDS[k]}</option>)}
                      </select>
                      {certKind[p.id] && <label className="text-xs flex gap-1 items-center" style={muted}>Expires <input name="expiresAt" type="date" aria-label="Certificate expiry date (optional)" style={{ ...input, width: "auto", padding: "3px 6px" }} /></label>}
                      <input name="files" type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" aria-label="Files" className="text-xs" />
                      <button type="submit" style={{ ...btnLine, padding: "4px 10px", fontSize: 13 }} disabled={busy}>Upload</button>
                    </form>
                  </div>

                  {p.work.map(w => (
                    <div key={w.id} className="flex flex-col gap-2 p-3" style={{ border: "1px solid var(--tws-line)" }} aria-label={`${p.label}: ${deptLabel(w.department)}`}>
                      <div className="flex flex-wrap justify-between gap-2 items-baseline">
                        <strong>{deptLabel(w.department)}{data.heads[w.department] ? <span className="font-normal text-xs" style={muted}> · head: {data.heads[w.department]}</span> : null}</strong>
                        <span className="text-[11px] font-bold px-2 py-0.5" style={tone(w.status)}>{WORK_STATUS[w.status]}{w.status === "done" && w.completedBy ? ` · ${w.completedBy}` : ""}</span>
                      </div>

                      {w.checks.length > 0 && (
                        <ul className="m-0 p-0 list-none flex flex-col gap-1">
                          {w.checks.map(c => (
                            <li key={c.id} className="flex gap-2 items-start text-sm">
                              <input type="checkbox" checked={c.done} disabled={busy || w.status === "done"} onChange={() => call(`/api/piece-checks/${c.id}`, "PATCH", { done: !c.done })} aria-label={c.text} className="mt-0.5 w-4 h-4" style={{ accentColor: "var(--tws-char)" }} />
                              <span className="flex-1" style={c.done ? { textDecoration: "line-through", color: "var(--tws-muted)" } : undefined}>{c.text}</span>
                              {w.status !== "done" && <button type="button" className="text-xs" style={muted} aria-label={`Remove ${c.text}`} onClick={() => call(`/api/piece-checks/${c.id}`, "DELETE")}>✕</button>}
                            </li>
                          ))}
                        </ul>
                      )}
                      {w.status !== "done" && w.department !== "scenic" && (
                        <form className="flex gap-2" onSubmit={async e => { e.preventDefault(); const t = (newCheck[w.id] ?? "").trim(); if (t && await call(`/api/piece-work/${w.id}/checks`, "POST", { text: t })) setNewCheck({ ...newCheck, [w.id]: "" }); }}>
                          <input aria-label="Add a checklist item" placeholder="Add a checklist item" style={{ ...input, padding: "4px 8px" }} value={newCheck[w.id] ?? ""} onChange={e => setNewCheck({ ...newCheck, [w.id]: e.target.value })} maxLength={200} />
                          <button type="submit" style={{ ...btnLine, padding: "4px 10px", fontSize: 13 }} disabled={busy}>Add</button>
                        </form>
                      )}

                      <div><label style={lbl} htmlFor={`pn-${w.id}`}>{w.department === "scenic" ? "Progress notes" : "Notes"}</label>
                        <textarea id={`pn-${w.id}`} key={`${w.id}-${w.notes}`} rows={2} maxLength={5000} style={input} defaultValue={w.notes ?? ""} disabled={w.status === "done"}
                          onBlur={e => e.target.value !== (w.notes ?? "") && call(`/api/piece-work/${w.id}`, "PATCH", { notes: e.target.value })} /></div>

                      {(w.testPhotoUrl || w.submittedPhotoUrl) && <a href={(w.submittedPhotoUrl ?? w.testPhotoUrl)!} target="_blank" rel="noreferrer" className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }}>{w.submittedPhotoUrl ? `Photo submitted for checks${w.submittedBy ? ` by ${w.submittedBy}` : ""}` : "Test-assembly photo"}</a>}

                      {/* Scenic: submit for internal checks */}
                      {w.department === "scenic" && !w.submitWhy && (
                        <form className="flex flex-col gap-2 p-2" style={{ background: "var(--tws-tint)" }} onSubmit={async e => {
                          e.preventDefault();
                          const form = e.currentTarget, f = (form.elements.namedItem("photo") as HTMLInputElement).files?.[0], note = (form.elements.namedItem("note") as HTMLInputElement).value;
                          if (!f) return alertDialog("Add a current photo of the piece");
                          if (await photoForm(w.id, "check", f, note)) await alertDialog(`Submitted. "Check ${p.label} scenic finish" is on the PM's to-do list.`);
                        }}>
                          <span className="text-sm font-semibold">Submit for internal checks</span>
                          <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Current photo of the piece" className="text-xs" required />
                          <input name="note" aria-label="Note for the PM" placeholder="Anything the PM should look at (optional)" style={input} maxLength={2000} />
                          <button type="submit" style={{ ...btnSolid, padding: "6px 12px", alignSelf: "flex-start" }} disabled={busy}>Submit for checks</button>
                        </form>
                      )}

                      {/* Mark complete */}
                      <div className="flex gap-2 flex-wrap items-center">
                        {w.status !== "done" && (w.department !== "scenic" || data.me.pm) && (finishing === w.id && w.department !== "scenic" ? (
                          <form className="flex flex-col gap-2 p-2 w-full" style={{ background: "var(--tws-tint)" }} onSubmit={async e => {
                            e.preventDefault();
                            const f = (e.currentTarget.elements.namedItem("photo") as HTMLInputElement).files?.[0];
                            if (f && !(await photoForm(w.id, "test", f))) return;
                            if (await call(`/api/piece-work/${w.id}`, "PATCH", { action: "complete" })) setFinishing(null);
                          }}>
                            <span className="text-sm font-semibold">Upload a photo of the test assembly, if this piece needs one</span>
                            <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Test-assembly photo" className="text-xs" />
                            <span className="flex gap-2"><button type="submit" style={{ ...btnSolid, padding: "6px 12px" }} disabled={busy}>✓ Mark complete</button><button type="button" style={{ ...btnLine, padding: "6px 12px" }} onClick={() => setFinishing(null)}>Cancel</button></span>
                          </form>
                        ) : (
                          <button type="button" style={{ ...btnSolid, padding: "6px 12px" }} disabled={busy || !!w.completeWhy} title={w.completeWhy ?? undefined}
                            onClick={() => (w.department === "scenic" ? call(`/api/piece-work/${w.id}`, "PATCH", { action: "complete" }) : setFinishing(w.id))}>✓ Mark {w.department === "scenic" ? "scenic finish" : "it"} complete</button>
                        ))}
                        {w.status !== "done" && w.completeWhy && finishing !== w.id && <span className="text-xs" style={muted}>{w.completeWhy}</span>}
                        {w.status === "done" && data.me.staff && <button type="button" className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => call(`/api/piece-work/${w.id}`, "PATCH", { action: "reopen" })}>Reopen</button>}
                        {w.status !== "done" && <button type="button" className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setRaising({ partId: p.id, department: w.department, kind: "problem", sendTo: data.heads[w.department] ? "head" : "pm", text: "" })}>Raise a problem or question</button>}
                        {w.status === "todo" && data.me.staff && w.checks.every(c => !c.done) && <button type="button" className="text-xs" style={muted} onClick={() => call(`/api/piece-work/${w.id}`, "DELETE")}>Not needed</button>}
                      </div>
                    </div>
                  ))}

                  {raising?.partId === p.id && (
                    <form className="flex flex-col gap-2 p-3" style={{ border: "2px solid var(--tws-char)" }} aria-label="Raise a problem or question" onSubmit={async e => { e.preventDefault(); if (await call(`/api/parts/${p.id}/issues`, "POST", raising)) setRaising(null); }}>
                      <div className="flex gap-2 flex-wrap">
                        <select aria-label="Problem or question" style={{ ...input, width: "auto" }} value={raising.kind} onChange={e => setRaising({ ...raising, kind: e.target.value })}><option value="problem">Problem</option><option value="question">Question</option></select>
                        <select aria-label="Department" style={{ ...input, width: "auto" }} value={raising.department} onChange={e => setRaising({ ...raising, department: e.target.value })}>{p.work.map(w => <option key={w.department} value={w.department}>{deptLabel(w.department)}</option>)}</select>
                        <select aria-label="Send to" style={{ ...input, width: "auto" }} value={raising.sendTo} onChange={e => setRaising({ ...raising, sendTo: e.target.value })}><option value="head">To the head of department</option><option value="pm">To the project manager</option></select>
                      </div>
                      <textarea aria-label="What's the problem or question?" required rows={3} maxLength={3000} style={input} value={raising.text} onChange={e => setRaising({ ...raising, text: e.target.value })} placeholder="e.g. The drawing shows 2400 but the flat beside it is 2440: which is right?" />
                      <span className="flex gap-2"><button type="submit" style={{ ...btnSolid, padding: "6px 12px" }} disabled={busy}>Send</button><button type="button" style={{ ...btnLine, padding: "6px 12px" }} onClick={() => setRaising(null)}>Cancel</button></span>
                    </form>
                  )}

                  {p.issues.length > 0 && (
                    <ul className="m-0 p-0 list-none flex flex-col gap-2" aria-label="Problems and questions">
                      {p.issues.map(i => (
                        <li key={i.id} className="text-sm p-2 flex flex-col gap-1" style={{ background: i.status === "open" ? "var(--tws-warn-bg)" : "var(--tws-tint)" }}>
                          <span><strong>{i.kind === "problem" ? "Problem" : "Question"}</strong> · {deptLabel(i.department)} · to the {i.sendTo === "pm" ? "PM" : "head of department"}{i.raisedBy ? ` · from ${i.raisedBy}` : ""}</span>
                          <span className="whitespace-pre-wrap">{i.text}</span>
                          {i.answer ? <span><strong>Answer{i.answeredBy ? ` (${i.answeredBy})` : ""}:</strong> {i.answer}</span> : !i.canAnswer ? <span style={muted}>Waiting for an answer.</span> : (
                            <form className="flex gap-2" onSubmit={async e => { e.preventDefault(); const a = (answers[i.id] ?? "").trim(); if (a && await call(`/api/piece-issues/${i.id}`, "PATCH", { answer: a })) setAnswers({ ...answers, [i.id]: "" }); }}>
                              <input aria-label="Answer" placeholder="Answer (closes it)" style={{ ...input, padding: "4px 8px" }} value={answers[i.id] ?? ""} onChange={e => setAnswers({ ...answers, [i.id]: e.target.value })} maxLength={3000} />
                              <button type="submit" style={{ ...btnLine, padding: "4px 10px", fontSize: 13 }} disabled={busy}>Answer</button>
                            </form>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}

                  {data.me.staff && missing.length > 0 && (
                    <span className="flex gap-3 text-sm font-semibold flex-wrap" style={{ color: "var(--tws-accent-ink)" }}>
                      {missing.map(d => <button key={d.key} type="button" disabled={busy} onClick={() => call(`/api/build-pieces/${jobId}`, "POST", { partId: p.id, department: d.key })}>+ {d.label}</button>)}
                    </span>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
