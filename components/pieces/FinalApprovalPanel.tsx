"use client";

// Final Approval (TWS stage rework step 5): each finished piece is photographed and sent to the
// designer, who approves it or says it requires attention. Then put it right, re-photograph it and
// send it again. The PM can record an approval the designer gave in person. For PSG staff on the
// stage page and staff logins in My work. Photos are live pictures (the camera), except that the
// build's PM, workshop managers and admins can also upload one already taken.
import { useCallback, useEffect, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { card, h2, muted, input, label as lbl, btnSolid, btnLine } from "@/lib/twsUi";

type Round = { id: number; round: number; note: string | null; sentAt: string; answer: string | null; feedback: string | null; answeredBy: string | null; answeredAt: string | null; url: string };
type Piece = { id: number; label: string; status: "todo" | "with_designer" | "attention" | "approved"; statusLabel: string; approvedAt: string | null; approvedBy: string | null; rounds: Round[]; sendWhy: string | null; inPersonWhy: string | null };
type Data = { me: { staff: boolean; pm: boolean }; hasDesigner: boolean; pieces: Piece[]; stageBlock: string | null };

const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const tone = (s: Piece["status"]): React.CSSProperties => s === "approved" ? { background: "var(--tws-accent-light)" } : s === "attention" ? { background: "var(--tws-bad-bg, #fde8e8)", color: "var(--tws-bad-ink)" } : s === "with_designer" ? { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" } : { border: "1px dashed var(--tws-muted)" };

export default function FinalApprovalPanel({ jobId, onChange }: { jobId: number; onChange?: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<Record<number, File | null>>({});
  const [note, setNote] = useState<Record<number, string>>({});
  const [by, setBy] = useState<Record<number, string>>({});

  const load = useCallback(async () => { const r = await fetch(`/api/build-approvals/${jobId}`); if (r.ok) setData(await r.json()); }, [jobId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the pieces once the panel shows
  useEffect(() => { load(); }, [load]);

  async function call(url: string, init: RequestInit) {
    setBusy(true);
    // finally: the busy flag always resets, even if the network drops
    let r: Response;
    try { r = await fetch(url, init); }
    catch { alertDialog("Couldn't reach the Hub. Check your connection and try again."); return false; }
    finally { setBusy(false); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(d.error ?? "That didn't work"); return false; }
    setData(d); onChange?.();
    return true;
  }
  async function send(p: Piece) {
    const f = file[p.id];
    if (!f) return alertDialog("Add a photo of the finished piece");
    const fd = new FormData(); fd.append("photo", f); fd.append("note", note[p.id] ?? "");
    if (await call(`/api/piece-approvals/${p.id}`, { method: "POST", body: fd })) { setFile({ ...file, [p.id]: null }); setNote({ ...note, [p.id]: "" }); }
  }
  const inPerson = (p: Piece) => call(`/api/piece-approvals/${p.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ by: by[p.id] ?? "" }) });

  if (!data) return <section style={card} aria-label="Final approval"><h2 style={h2}>Final approval</h2><p className="text-sm" style={muted}>Loading…</p></section>;
  const approved = data.pieces.filter(p => p.status === "approved").length;

  return (
    <section style={card} className="flex flex-col gap-4 min-w-0" aria-label="Final approval">
      <div className="flex justify-between gap-2 flex-wrap items-baseline">
        <h2 style={h2}>Final approval</h2>
        <span className="text-sm font-semibold" style={{ color: data.stageBlock ? "var(--tws-muted)" : "var(--tws-accent-ink)" }}>{data.pieces.length ? `${approved} of ${data.pieces.length} approved` : ""}</span>
      </div>
      <p className="text-xs m-0" style={muted}>Photograph each finished piece and send it to the designer. They approve it or say it needs attention; put it right, re-photograph it and send it again.</p>
      {!data.hasDesigner && <p className="text-sm m-0 p-3" style={{ background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }}>The build has no designer with an email yet. Add them under the build&apos;s contacts so they can approve pieces, or the project manager can record approvals given in person.</p>}
      {data.pieces.length === 0 && <p className="text-sm m-0" style={muted}>No pieces yet: they come from the quote&apos;s items.</p>}

      <ul className="m-0 p-0 list-none flex flex-col">
        {data.pieces.map(p => {
          const isOpen = open === p.id, last = p.rounds[p.rounds.length - 1];
          return (
            <li key={p.id} className="py-3 flex flex-col gap-2" style={{ borderBottom: "1px solid var(--tws-line)" }}>
              <button type="button" onClick={() => setOpen(isOpen ? null : p.id)} aria-expanded={isOpen} className="flex flex-wrap justify-between gap-2 text-left items-center">
                <span className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                  {last ? <img src={last.url} alt="" width={48} height={36} style={{ width: 48, height: 36, objectFit: "cover" }} /> : <span style={{ width: 48, height: 36, border: "1px dashed var(--tws-line)" }} aria-hidden />}
                  <span className="font-semibold">{p.label}</span>
                </span>
                <span className="text-[11px] font-bold px-2 py-0.5" style={tone(p.status)}>{p.statusLabel}{p.rounds.length > 1 ? ` · sent ${p.rounds.length}×` : ""}</span>
              </button>
              {isOpen && (
                <div className="flex flex-col gap-3 sm:pl-3">
                  {p.status === "approved" && <p className="text-sm m-0" style={{ color: "var(--tws-accent-ink)" }}>✓ Approved{p.approvedBy ? ` by ${p.approvedBy}` : ""}{p.approvedAt ? `, ${when(p.approvedAt)}` : ""}.</p>}
                  {p.status === "attention" && last?.feedback && <p className="text-sm m-0 p-3" style={{ background: "var(--tws-bad-bg, #fde8e8)", color: "var(--tws-bad-ink)" }}><strong>Needs attention</strong>{last.answeredBy ? ` (${last.answeredBy})` : ""}: “{last.feedback}”</p>}
                  {p.rounds.length > 0 && (
                    <div className="flex flex-col gap-2" aria-label="Photos sent">
                      {[...p.rounds].reverse().map(r => (
                        <div key={r.id} className="flex gap-3 items-start text-sm">
                          <a href={r.url} target="_blank" rel="noreferrer">
                            {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                            <img src={r.url} alt={`${p.label}, sent ${when(r.sentAt)}`} width={120} height={90} style={{ width: 120, height: 90, objectFit: "cover" }} />
                          </a>
                          <span className="flex flex-col gap-0.5 min-w-0">
                            <strong>Sent {when(r.sentAt)}</strong>
                            {r.note && <span style={muted}>Note: {r.note}</span>}
                            <span>{r.answer === "approved" ? `✓ Approved by ${r.answeredBy}` : r.answer === "attention" ? `Needs attention (${r.answeredBy}): “${r.feedback}”` : "Waiting for the designer"}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {!p.sendWhy && (
                    <div className="flex flex-col gap-2 p-3" style={{ background: "var(--tws-tint)" }}>
                      <label style={lbl} htmlFor={`fa-photo-${p.id}`}>{p.status === "attention" ? "New photo, once it's put right" : "Photo of the finished piece"}</label>
                      {/* Live pictures only (the camera opens on phones); the build's PM, workshop managers and
                          admins can also upload a photo already taken (5 Dec 2026) */}
                      {data.me.pm ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <label style={btnLine} className="cursor-pointer">Take a photo
                            <input id={`fa-photo-${p.id}`} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={e => setFile({ ...file, [p.id]: e.target.files?.[0] ?? null })} />
                          </label>
                          <label style={btnLine} className="cursor-pointer">Upload a photo
                            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={`Upload a photo of ${p.label}`} onChange={e => setFile({ ...file, [p.id]: e.target.files?.[0] ?? null })} />
                          </label>
                          {file[p.id] && <span className="text-sm" style={muted}>{file[p.id]!.name}</span>}
                        </div>
                      ) : (
                        <input id={`fa-photo-${p.id}`} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={e => setFile({ ...file, [p.id]: e.target.files?.[0] ?? null })} />
                      )}
                      <label style={lbl} htmlFor={`fa-note-${p.id}`}>Note to the designer (optional)</label>
                      <textarea id={`fa-note-${p.id}`} rows={2} maxLength={2000} style={input} value={note[p.id] ?? ""} onChange={e => setNote({ ...note, [p.id]: e.target.value })} placeholder={p.status === "attention" ? "e.g. Repainted the base darker as asked" : "e.g. Shown under workshop lights"} />
                      <div><button type="button" style={btnSolid} disabled={busy || !file[p.id]} onClick={() => send(p)}>{p.status === "attention" ? "Send it again" : "Send to the designer"}</button></div>
                    </div>
                  )}
                  {p.status === "with_designer" && <p className="text-sm m-0" style={muted}>With the designer: you&apos;ll be told when they answer.</p>}
                  {data.me.pm && p.status !== "approved" && (
                    <div className="flex gap-2 flex-wrap items-end">
                      <span className="flex flex-col"><label style={lbl} htmlFor={`fa-by-${p.id}`}>Approved in person by</label>
                        <input id={`fa-by-${p.id}`} style={{ ...input, width: 220 }} value={by[p.id] ?? ""} onChange={e => setBy({ ...by, [p.id]: e.target.value })} placeholder="The designer's name" /></span>
                      <button type="button" style={btnLine} disabled={busy || !(by[p.id] ?? "").trim()} onClick={() => inPerson(p)}>Record approval</button>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {data.stageBlock && data.pieces.length > 0 && <p className="text-xs m-0" style={muted}>{data.stageBlock}.</p>}
    </section>
  );
}
