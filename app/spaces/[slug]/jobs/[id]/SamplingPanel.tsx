"use client";

// A build's Scenic Sampling (TWS stage rework step 3). Samples for each piece: upload up to 3
// images a round (each with tags), keep the recipe and method (staff only), and send the round to
// the designer's portal. Their answer comes back here: approved (shown with the piece's approved
// samples) or notes for the next round. At the last round they can ask for more; allow extra rounds
// and, if wanted, add a draft variation for them. The designer's access (private link or login)
// is managed at the top.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { SAMPLE_STATUS, IMAGES_PER_ROUND, uploadBlock, sendBlock } from "@/lib/samples";
import { card, h2, muted, input, label as lbl, btnSolid, btnLine } from "@/lib/twsUi";

type Img = { id: number; round: number; caption: string | null; tags: string[]; url: string };
type Round = { round: number; sentAt: string; respondedAt: string | null; respondedBy: string | null; outcome: string | null; chosenImageId: number | null; feedback: string | null };
type Sample = { id: number; name: string; recipe: string | null; method: string | null; status: keyof typeof SAMPLE_STATUS; round: number; maxRounds: number; approvedImageId: number | null; approvedBy: string | null; approvedAt: string | null; part: { id: number; label: string } | null; images: Img[]; rounds: Round[] };
type Designer = { id: number; name: string; email: string | null; role: string; link: string | null; hasLogin: boolean };
type Data = { parts: { id: number; label: string }[]; designers: Designer[]; samples: Sample[]; completeBlock: string | null; staff?: boolean };

const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const tone = (s: string): React.CSSProperties => s === "approved" ? { background: "var(--tws-accent-light)" } : s === "with_designer" ? { background: "var(--tws-tint)" } : s === "draft" ? { border: "1px dashed var(--tws-muted)" } : { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" };

// `api`: where the samples are listed and added. PSG staff use the build's own route; staff logins
// (the scenic team, from My work) use /api/build-samples, and don't manage the designer's access,
// allow extra rounds or delete samples (1 Dec 2026).
export default function SamplingPanel({ jobId, onChange, api }: { jobId: number; onChange?: () => void; api?: string }) {
  const listApi = api ?? `/api/jobs/${jobId}/samples`;
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<{ name: string; partId: string; recipe: string; method: string } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [upload, setUpload] = useState<Record<number, { caption: string; tags: string }>>({});
  const [more, setMore] = useState<Record<number, { extra: string; variation: boolean; price: string }>>({});
  const [shown, setShown] = useState<string | null>(null);

  const load = useCallback(async () => { const r = await fetch(listApi); if (r.ok) setData(await r.json()); }, [listApi]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the build's samples once the panel shows
  useEffect(() => { load(); }, [load]);

  async function call(url: string, method: string, body?: unknown, form?: FormData) {
    setBusy(true);
    let r: Response;
    // A dropped connection clears busy and says so, rather than leaving the buttons stuck.
    try { r = await fetch(url, { method, headers: form || body === undefined ? undefined : { "Content-Type": "application/json" }, body: form ?? (body === undefined ? undefined : JSON.stringify(body)) }); }
    catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); return null; }
    finally { setBusy(false); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(d.error ?? "That didn't work"); return null; }
    if (d.samples) { setData(d); onChange?.(); }
    return d;
  }
  async function portal(c: Designer, action: "email" | "invite" | "new_link") {
    if (action === "new_link" && !(await confirmDialog(`Make a new private link for ${c.name}? The old one stops working.`, { confirmLabel: "New link" }))) return;
    const d = await call(`/api/job-contacts/${c.id}/portal`, "POST", { action });
    if (!d) return;
    if (action === "email") await alertDialog(d.emailed ? `Emailed ${c.name} their link.` : "It couldn't be emailed: copy the link and send it.");
    if (action === "invite") setShown(`${c.name}'s login invite${d.emailed ? " (emailed)" : ""}: ${window.location.origin}${d.link}`);
    if (action === "new_link") await load();
  }
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setShown(`Copied: ${text}`); } catch { setShown(text); } };

  if (!data) return <section style={card} aria-label="Scenic samples"><h2 style={h2}>Scenic samples</h2><p className="text-sm" style={muted}>Loading…</p></section>;
  const approved = data.samples.filter(s => s.status === "approved");
  const imgOf = (s: Sample, id: number | null) => s.images.find(i => i.id === id) ?? null;
  const hasDesigner = data.designers.some(d => d.email);
  const staff = data.staff !== false;

  return (
    <section style={card} className="flex flex-col gap-4 min-w-0" aria-label="Scenic samples">
      <div className="flex justify-between gap-2 flex-wrap items-baseline">
        <h2 style={h2}>Scenic samples</h2>
        <span className="text-sm font-semibold" style={{ color: data.completeBlock ? "var(--tws-muted)" : "var(--tws-accent-ink)" }}>{data.samples.length ? `${approved.length} of ${data.samples.length} approved` : "No samples yet"}</span>
      </div>

      {/* The designer's access (PSG staff manage it; the scenic team just sees who it goes to) */}
      {!staff && <p className="text-sm m-0" style={muted}>{hasDesigner ? `Rounds go to ${data.designers.filter(d => d.email).map(d => d.name).join(" and ")} on the designer portal.` : "The build has no designer with an email yet: ask the workshop to add them before sending a round."}</p>}
      {staff && <div className="flex flex-col gap-2 p-3 text-sm" style={{ background: "var(--tws-tint)" }} aria-label="Designer portal">
        <strong>Designer portal</strong>
        {data.designers.length === 0 ? <span style={muted}>Add the designer to the build&apos;s contacts (Design &amp; contacts, with their email) so you can send them samples.</span>
          : data.designers.map(c => (
            <div key={c.id} className="flex flex-wrap gap-x-4 gap-y-1 items-center">
              <span className="font-semibold">{c.name}</span>
              {!c.email ? <span style={muted}>add their email to the contact first</span> : <>
                <span style={muted}>{c.hasLogin ? "has a Hub login" : "private link"}</span>
                {c.link && <button type="button" className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => copy(`${window.location.origin}${c.link}`)}>Copy their link</button>}
                <button type="button" className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} disabled={busy} onClick={() => portal(c, "email")}>Email it</button>
                {!c.hasLogin && <button type="button" className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} disabled={busy} onClick={() => portal(c, "invite")}>Give them a login</button>}
                <button type="button" className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} disabled={busy} onClick={() => portal(c, "new_link")}>New link</button>
              </>}
            </div>
          ))}
        {shown && <span className="break-all" role="status" style={{ userSelect: "all" }}>{shown} <button type="button" className="font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setShown(null)}>OK</button></span>}
      </div>}

      {/* Approved samples, per piece */}
      {approved.length > 0 && (
        <div className="flex flex-col gap-2" aria-label="Approved samples">
          <h3 className="m-0 text-sm font-extrabold uppercase" style={{ letterSpacing: "0.12em" }}>Approved samples</h3>
          <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
            {approved.map(s => { const img = imgOf(s, s.approvedImageId); return (
              <figure key={s.id} className="m-0" style={{ background: "var(--tws-ground)" }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                {img && <img src={img.url} alt={`${s.name}, approved`} style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover" }} />}
                <figcaption className="text-xs px-2 py-1.5"><strong>{s.part?.label ?? "No piece"}</strong> · {s.name}<br />by {s.approvedBy}{s.approvedAt ? `, ${when(s.approvedAt)}` : ""}</figcaption>
              </figure>); })}
          </div>
        </div>
      )}

      {/* Samples */}
      <ul className="m-0 p-0 list-none flex flex-col">
        {data.samples.map(s => {
          const inRound = s.images.filter(i => i.round === s.round);
          const sentRounds = new Set(s.rounds.map(r => r.round));
          const upBlock = uploadBlock(s, inRound.length), sBlock = sendBlock(s, inRound.length, hasDesigner);
          const lastAnswer = [...s.rounds].reverse().find(r => r.respondedAt);
          const u = upload[s.id] ?? { caption: "", tags: "" };
          const m = more[s.id] ?? { extra: "1", variation: false, price: "" };
          const isOpen = open === s.id;
          return (
            <li key={s.id} className="py-3 flex flex-col gap-2" style={{ borderBottom: "1px solid var(--tws-line)" }}>
              <button type="button" className="flex flex-wrap justify-between gap-2 text-left" onClick={() => setOpen(isOpen ? null : s.id)} aria-expanded={isOpen}>
                <span className="font-semibold">{s.name}<span className="font-normal" style={muted}>{s.part ? ` · ${s.part.label}` : " · no piece"} · round {s.round} of {s.maxRounds}</span></span>
                <span className="text-[11px] font-bold px-2 py-0.5" style={tone(s.status)}>{SAMPLE_STATUS[s.status]}</span>
              </button>
              {lastAnswer?.feedback && s.status !== "approved" && <p className="text-sm m-0">Designer&apos;s notes on round {lastAnswer.round}{lastAnswer.respondedBy ? ` (${lastAnswer.respondedBy})` : ""}: “{lastAnswer.feedback}”</p>}
              {isOpen && (
                <div className="flex flex-col gap-3 pl-0 sm:pl-3">
                  <details>
                    <summary className="text-sm font-semibold cursor-pointer">Recipe and method (staff only, never shown to the designer)</summary>
                    <div className="grid gap-2 sm:grid-cols-2 mt-2">
                      <div><label style={lbl} htmlFor={`rc-${s.id}`}>Recipe</label><textarea id={`rc-${s.id}`} style={input} rows={4} defaultValue={s.recipe ?? ""} maxLength={4000} onBlur={e => e.target.value !== (s.recipe ?? "") && call(`/api/samples/${s.id}`, "PATCH", { recipe: e.target.value })} placeholder="Paints, ratios, products" /></div>
                      <div><label style={lbl} htmlFor={`mt-${s.id}`}>Method</label><textarea id={`mt-${s.id}`} style={input} rows={4} defaultValue={s.method ?? ""} maxLength={4000} onBlur={e => e.target.value !== (s.method ?? "") && call(`/api/samples/${s.id}`, "PATCH", { method: e.target.value })} placeholder="Layers, tools, drying times" /></div>
                    </div>
                  </details>

                  {[...new Set(s.images.map(i => i.round)), ...(inRound.length ? [] : [s.round])].sort((a, b) => b - a).map(rn => {
                    const r = s.rounds.find(x => x.round === rn);
                    const imgs = s.images.filter(i => i.round === rn);
                    return (
                      <div key={rn} className="flex flex-col gap-2">
                        <span className="text-xs font-bold uppercase" style={{ letterSpacing: "0.12em", ...muted }}>Round {rn}{r ? ` · sent ${when(r.sentAt)}${r.respondedAt ? ` · ${r.outcome === "approve" ? "approved" : "answered"} ${when(r.respondedAt)}` : " · with the designer"}` : rn === s.round ? " · not sent yet" : ""}</span>
                        {imgs.length > 0 && <div className="grid gap-2 grid-cols-1 sm:grid-cols-3">{imgs.map(i => (
                          <figure key={i.id} className="m-0 flex flex-col gap-1" style={{ outline: r?.chosenImageId === i.id ? "3px solid var(--tws-accent)" : undefined }}>
                            {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                            <img src={i.url} alt={i.caption ?? s.name} style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover" }} />
                            <figcaption className="text-xs flex flex-col gap-1">
                              <input key={`cap-${i.id}-${i.caption ?? ""}`} aria-label="Caption (the designer sees it)" defaultValue={i.caption ?? ""} maxLength={200} placeholder="Caption (the designer sees it)" style={{ ...input, padding: "4px 6px", fontSize: 12 }}
                                onBlur={e => e.target.value.trim() !== (i.caption ?? "") && call(`/api/sample-images/${i.id}`, "PATCH", { caption: e.target.value })} />
                              <input aria-label="Tags (commas between)" defaultValue={i.tags.join(", ")} placeholder="Tags, e.g. brick, aged" style={{ ...input, padding: "4px 6px", fontSize: 12 }}
                                onBlur={e => e.target.value !== i.tags.join(", ") && call(`/api/sample-images/${i.id}`, "PATCH", { tags: e.target.value })} />
                              {!sentRounds.has(rn) && <button type="button" className="self-start font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => call(`/api/sample-images/${i.id}`, "DELETE")}>Remove</button>}
                            </figcaption>
                          </figure>))}</div>}
                      </div>
                    );
                  })}

                  {!upBlock && (
                    <form className="flex flex-col gap-2 p-2" style={{ border: "1px dashed var(--tws-line)" }} onSubmit={async e => {
                      e.preventDefault();
                      const el = (e.currentTarget.elements.namedItem("images") as HTMLInputElement);
                      if (!el.files?.length) return alertDialog("Choose an image");
                      const fd = new FormData(); for (const f of Array.from(el.files)) fd.append("images", f); fd.append("caption", u.caption); fd.append("tags", u.tags);
                      if (await call(`/api/samples/${s.id}/images`, "POST", undefined, fd)) { el.value = ""; setUpload({ ...upload, [s.id]: { caption: "", tags: "" } }); }
                    }}>
                      <span className="text-sm font-semibold">Add images to round {s.round} ({IMAGES_PER_ROUND - inRound.length} more can go in)</span>
                      <input name="images" type="file" multiple accept="image/jpeg,image/png,image/webp" aria-label="Images" style={input} />
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input aria-label="Caption" placeholder="Caption (optional, the designer sees it)" style={input} maxLength={200} value={u.caption} onChange={e => setUpload({ ...upload, [s.id]: { ...u, caption: e.target.value } })} />
                        <input aria-label="Tags" placeholder="Tags, e.g. brick, aged, mossy" style={input} value={u.tags} onChange={e => setUpload({ ...upload, [s.id]: { ...u, tags: e.target.value } })} />
                      </div>
                      <button type="submit" style={{ ...btnLine, padding: "6px 12px", alignSelf: "flex-start" }} disabled={busy}>Upload</button>
                    </form>
                  )}

                  <div className="flex gap-2 flex-wrap items-center">
                    {s.status !== "approved" && s.status !== "with_designer" && s.status !== "more_asked" && (
                      <button type="button" style={btnSolid} disabled={busy || !!sBlock} title={sBlock ?? undefined}
                        onClick={async () => { const d = await call(`/api/samples/${s.id}`, "PATCH", { action: "send" }); if (d) await alertDialog(`Round ${s.round} sent to the designer's portal${d.emailed ? " (and emailed)" : ""}.`); }}>Send round {s.round} to the designer</button>
                    )}
                    {sBlock && s.status !== "approved" && s.status !== "with_designer" && s.status !== "more_asked" && <span className="text-xs" style={muted}>{sBlock}</span>}
                    {s.status === "with_designer" && <span className="text-sm" style={muted}>Waiting for the designer&apos;s answer.</span>}
                  </div>

                  {!staff && s.status !== "approved" && (s.status === "more_asked" || s.round >= s.maxRounds) && (
                    <p className="text-sm m-0 p-2" style={{ background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }}>{s.status === "more_asked" ? "The designer has asked for more rounds." : "This is the last round on the quote."} PSG staff allow extra rounds from the build&apos;s Scenic Sampling page.</p>
                  )}
                  {staff && s.status !== "approved" && (s.status === "more_asked" || s.round >= s.maxRounds) && (
                    <div className="flex flex-wrap gap-2 items-end p-2" style={{ background: "var(--tws-warn-bg)" }}>
                      <span className="text-sm w-full font-semibold" style={{ color: "var(--tws-warn-ink)" }}>{s.status === "more_asked" ? "The designer has asked for more rounds." : "This is the last round on the quote."} Allow more?</span>
                      <div><label style={lbl} htmlFor={`mx-${s.id}`}>Extra rounds</label><select id={`mx-${s.id}`} style={{ ...input, width: "auto" }} value={m.extra} onChange={e => setMore({ ...more, [s.id]: { ...m, extra: e.target.value } })}>{[1, 2, 3].map(n => <option key={n}>{n}</option>)}</select></div>
                      <label className="text-sm flex gap-1.5 items-center pb-2"><input type="checkbox" checked={m.variation} onChange={e => setMore({ ...more, [s.id]: { ...m, variation: e.target.checked } })} /> Add a variation to the build</label>
                      {m.variation && <div><label style={lbl} htmlFor={`mp-${s.id}`}>Price £ (all the extra rounds)</label><input id={`mp-${s.id}`} style={{ ...input, width: 120 }} inputMode="decimal" value={m.price} onChange={e => setMore({ ...more, [s.id]: { ...m, price: e.target.value } })} /></div>}
                      <button type="button" style={{ ...btnSolid, padding: "8px 14px" }} disabled={busy} onClick={async () => {
                        const d = await call(`/api/samples/${s.id}`, "PATCH", { action: "more", extra: Number(m.extra), variation: m.variation ? { price: m.price } : undefined });
                        if (d?.variationId) await alertDialog("Extra rounds allowed, and a draft variation added to the build. Send it to the client from Variations.");
                      }}>Allow</button>
                    </div>
                  )}
                  <div className="flex gap-3 text-sm font-semibold flex-wrap items-center" style={{ color: "var(--tws-accent-ink)" }}>
                    <label className="flex gap-1.5 items-center font-normal" style={{ color: "var(--tws-ink)" }}>Name
                      <input key={`name-${s.id}-${s.name}`} aria-label="Sample name" defaultValue={s.name} maxLength={120} style={{ ...input, width: 200, padding: "4px 6px" }}
                        onBlur={e => { const v = e.target.value.trim(); if (!v) { e.target.value = s.name; return; } if (v !== s.name) call(`/api/samples/${s.id}`, "PATCH", { name: v }); }} /></label>
                    <label className="flex gap-1.5 items-center font-normal" style={{ color: "var(--tws-ink)" }}>Piece
                      <select aria-label="Piece" style={{ ...input, width: "auto", padding: "4px 6px" }} value={s.part?.id ?? ""} onChange={e => call(`/api/samples/${s.id}`, "PATCH", { partId: e.target.value })}>
                        <option value="">No piece</option>{data.parts.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
                    {staff && <button type="button" onClick={async () => { if (await confirmDialog(`Delete the ${s.name} sample and its images? This can't be undone.`, { danger: true, confirmLabel: "Delete" })) await call(`/api/samples/${s.id}`, "DELETE"); }}>Delete sample</button>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {adding ? (
        <form className="flex flex-col gap-2 p-3" style={{ border: "2px solid var(--tws-char)" }} aria-label="Add a sample" onSubmit={async e => {
          e.preventDefault();
          const d = await call(listApi, "POST", adding);
          if (d) { setAdding(null); setOpen(d.samples.at(-1)?.id ?? null); }
        }}>
          <div className="grid gap-2 sm:grid-cols-2">
            <div><label style={lbl} htmlFor="ns-name">Sample</label><input id="ns-name" style={input} required maxLength={120} value={adding.name} onChange={e => setAdding({ ...adding, name: e.target.value })} placeholder="e.g. Aged brick" /></div>
            <div><label style={lbl} htmlFor="ns-part">Piece</label><select id="ns-part" style={input} value={adding.partId} onChange={e => setAdding({ ...adding, partId: e.target.value })}><option value="">No piece</option>{data.parts.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></div>
          </div>
          <div className="flex gap-2"><button type="submit" style={btnSolid} disabled={busy}>Add sample</button><button type="button" style={btnLine} onClick={() => setAdding(null)}>Cancel</button></div>
        </form>
      ) : <button type="button" className="self-start text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setAdding({ name: "", partId: data.parts[0] ? String(data.parts[0].id) : "", recipe: "", method: "" })}>+ Add a sample</button>}
    </section>
  );
}
