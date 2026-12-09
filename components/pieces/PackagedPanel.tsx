"use client";

// Packaged (TWS stage rework step 5; packaging lines 2 Dec): pieces show once they're complete at
// every earlier stage. Each piece's packaging (lines of material, quantity and unit), where it's
// stored, its weight and load details, its label in the TWS layout (A4 or 100×150mm) and a photo of
// it packed. A piece is complete once its label is printed and the photo is uploaded, and then goes
// on the to-be-loaded list below. For PSG staff on the stage page and staff logins in My work.
import { useCallback, useEffect, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { PACKAGING, UNITS, LABEL_SIZES, type LabelSize } from "@/lib/packaging";
import { card, h2, muted, input, label as lbl, btnSolid, btnLine } from "@/lib/twsUi";

type Line = { material: string; quantity: number; unit: string };
type Pkg = { id: number; itemNumber: number | null; lines: Line[]; packed: string; locationId: number | null; location: string | null; weightKg: number | null; weightNote: string | null; loadingPosition: string | null; trailer: string | null; loadingAt: string | null; photoUrl: string | null; labelPrintedAt: string | null; completedAt: string | null; loadedAt: string | null };
type Piece = { id: number; label: string; notReady: string[]; pkg: Pkg | null; completeWhy: string | null };
type Load = { partId: number; itemNumber: number | null; piece: string; packed: string; weightKg: number | null; location: string | null; trailer: string | null; loadingPosition: string | null; loadingAt: string | null; loadedAt: string | null };
type Data = { me: { staff: boolean; pm: boolean }; label: { title: string; subtitle: string | null; ownTitle: string | null; defaultTitle: string; ownLogo?: boolean; artworkUrl: string | null; logoUrl: string | null } | null; locations: { id: number; name: string }[]; pieces: Piece[]; waiting: { id: number; label: string; left: string[] }[]; toLoad: Load[]; totalKg: number; stageBlock: string | null };
type FormLine = { material: string; quantity: string; unit: string };
type Form = { lines: FormLine[]; locationId: string; weightKg: string; weightNote: string; loadingPosition: string; trailer: string; itemNumber: string; loadingAt: string };

const localDT = (iso: string | null) => { if (!iso) return ""; const d = new Date(iso); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const whenDT = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const formOf = (p: Pkg | null): Form => ({
  lines: p?.lines.length ? p.lines.map(l => ({ material: l.material, quantity: String(l.quantity), unit: l.unit })) : [{ material: "", quantity: "1", unit: "each" }], locationId: p?.locationId ? String(p.locationId) : "", weightKg: p?.weightKg != null ? String(p.weightKg) : "",
  weightNote: p?.weightNote ?? "", loadingPosition: p?.loadingPosition ?? "", trailer: p?.trailer ?? "", itemNumber: p?.itemNumber != null ? String(p.itemNumber) : "", loadingAt: localDT(p?.loadingAt ?? null),
});
const chip = (ok: boolean): React.CSSProperties => (ok ? { background: "var(--tws-accent-light)" } : { border: "1px dashed var(--tws-muted)" });

export default function PackagedPanel({ jobId, labelsBase, onChange }: { jobId: number; labelsBase: string; onChange?: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [labelEdit, setLabelEdit] = useState<{ title: string; subtitle: string } | null>(null);

  const load = useCallback(async () => { const r = await fetch(`/api/build-packages/${jobId}`); if (r.ok) setData(await r.json()); }, [jobId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the pieces once the panel shows
  useEffect(() => { load(); }, [load]);

  async function call(url: string, method: string, body?: unknown, fd?: FormData) {
    setBusy(true);
    // finally: the busy flag always resets, even if the network drops
    let r: Response;
    try { r = await fetch(url, { method, headers: fd || body === undefined ? undefined : { "Content-Type": "application/json" }, body: fd ?? (body === undefined ? undefined : JSON.stringify(body)) }); }
    catch { alertDialog("Couldn't reach the Hub. Check your connection and try again."); return false; }
    finally { setBusy(false); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(d.error ?? "That didn't work"); return false; }
    setData(d); onChange?.();
    return true;
  }
  const toggle = (p: Piece) => { if (open === p.id) { setOpen(null); setForm(null); } else { setOpen(p.id); setForm(formOf(p.pkg)); } };
  const save = (p: Piece) => form && call(`/api/piece-packages/${p.id}`, "PUT", { ...form, loadingAt: form.loadingAt ? new Date(form.loadingAt).toISOString() : null });
  const photo = (p: Piece, f: File) => { const fd = new FormData(); fd.append("photo", f); return call(`/api/piece-packages/${p.id}/photo`, "POST", undefined, fd); };
  const act = (partId: number, action: string) => call(`/api/piece-packages/${partId}`, "POST", { action });
  const labelHref = (size: LabelSize, ids?: number[]) => `${labelsBase}?size=${size}${ids ? `&pieces=${ids.join(",")}` : ""}`;
  const artwork = (f: File) => { const fd = new FormData(); fd.append("artwork", f); return call(`/api/build-packages/${jobId}/artwork`, "POST", undefined, fd); };

  if (!data) return <section style={card} aria-label="Packaged"><h2 style={h2}>Packaged</h2><p className="text-sm" style={muted}>Loading…</p></section>;
  const done = data.pieces.filter(p => p.pkg?.completedAt).length;
  const withPkg = data.pieces.filter(p => p.pkg).map(p => p.id);
  const setLine = (i: number, k: keyof FormLine, v: string) => setForm(f => (f ? { ...f, lines: f.lines.map((l, n) => (n === i ? { ...l, [k]: v } : l)) } : f));
  const set = (k: Exclude<keyof Form, "lines">) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm(f => (f ? { ...f, [k]: e.target.value } : f));

  return (
    <section style={card} className="flex flex-col gap-4 min-w-0" aria-label="Packaged">
      <div className="flex justify-between gap-2 flex-wrap items-baseline">
        <h2 style={h2}>Packaged</h2>
        <span className="text-sm font-semibold" style={{ color: data.stageBlock ? "var(--tws-muted)" : "var(--tws-accent-ink)" }}>{data.pieces.length ? `${done} of ${data.pieces.length} packaged` : ""}</span>
      </div>
      <p className="text-xs m-0" style={muted}>For each piece: its packaging, where it&apos;s stored and its load details, then print its label and upload a photo of it packed.</p>

      {/* Label settings: the production name and second line, the project logo */}
      {data.label && (
        <div className="flex flex-col gap-2 p-3" style={{ background: "var(--tws-tint)" }}>
          <div className="flex justify-between gap-2 flex-wrap items-center">
            <span className="text-sm"><strong>Labels:</strong> {data.label.title}{data.label.subtitle ? ` · ${data.label.subtitle}` : ""} · {data.label.artworkUrl ? "with the project logo" : "no project logo yet"}</span>
            <span className="flex gap-2 flex-wrap">
              {data.me.staff && !labelEdit && <button type="button" className="text-xs font-bold px-2.5 py-1" style={{ border: "1px solid var(--tws-line)" }} onClick={() => setLabelEdit({ title: data.label!.ownTitle ?? "", subtitle: data.label!.subtitle ?? "" })}>Change</button>}
              {withPkg.length > 0 && (Object.keys(LABEL_SIZES) as LabelSize[]).map(s => <a key={s} href={labelHref(s)} target="_blank" rel="noreferrer" className="text-xs font-bold px-2.5 py-1" style={{ background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" }}>Print all: {LABEL_SIZES[s]}</a>)}
            </span>
          </div>
          {labelEdit && (
            <div className="grid gap-2 sm:grid-cols-2 items-end">
              <span><label style={lbl} htmlFor="lb-title">Production name</label><input id="lb-title" style={input} maxLength={80} value={labelEdit.title} placeholder={data.label.defaultTitle} onChange={e => setLabelEdit({ ...labelEdit, title: e.target.value })} /></span>
              <span><label style={lbl} htmlFor="lb-sub">Second line</label><input id="lb-sub" style={input} maxLength={60} value={labelEdit.subtitle} placeholder="e.g. UK TOUR" onChange={e => setLabelEdit({ ...labelEdit, subtitle: e.target.value })} /></span>
              <span><label style={lbl} htmlFor="lb-art">Project logo (JPEG, PNG or WebP)</label><input id="lb-art" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { const f = e.target.files?.[0]; if (f) artwork(f); }} /></span>
              <span className="flex gap-2 flex-wrap">
                <button type="button" style={btnSolid} disabled={busy} onClick={async () => { if (await call(`/api/build-packages/${jobId}`, "PATCH", { labelTitle: labelEdit.title, labelSubtitle: labelEdit.subtitle })) setLabelEdit(null); }}>Save</button>
                <button type="button" style={btnLine} onClick={() => setLabelEdit(null)}>Cancel</button>
                {data.label.ownLogo && <button type="button" style={btnLine} disabled={busy} onClick={() => call(`/api/build-packages/${jobId}/artwork`, "DELETE")}>Remove project logo</button>}
              </span>
            </div>
          )}
        </div>
      )}

      {data.pieces.length === 0 && <p className="text-sm m-0" style={muted}>{data.waiting.length ? "No pieces are ready to package yet: each one shows here once it's complete at every earlier stage." : "No pieces yet: they come from the quote's items."}</p>}
      <ul className="m-0 p-0 list-none flex flex-col">
        {data.pieces.map(p => {
          const isOpen = open === p.id, k = p.pkg, locked = !!k?.completedAt;
          return (
            <li key={p.id} id={`part-${p.id}`} className="py-3 flex flex-col gap-2" style={{ borderBottom: "1px solid var(--tws-line)" }}>
              <button type="button" onClick={() => toggle(p)} aria-expanded={isOpen} className="flex flex-wrap justify-between gap-2 text-left">
                <span className="font-semibold">{k?.itemNumber ? <span style={muted}>#{k.itemNumber} </span> : null}{p.label}{k?.packed ? <span className="font-normal" style={muted}> · {k.packed}</span> : null}</span>
                <span className="flex gap-1.5 flex-wrap">
                  <span className="text-[11px] font-bold px-2 py-0.5" style={chip(!!k?.locationId)}>{k?.location ?? "No location"}</span>
                  <span className="text-[11px] font-bold px-2 py-0.5" style={chip(!!k?.labelPrintedAt)}>{k?.labelPrintedAt ? "✓ Label" : "Label"}</span>
                  <span className="text-[11px] font-bold px-2 py-0.5" style={chip(!!k?.photoUrl)}>{k?.photoUrl ? "✓ Photo" : "Photo"}</span>
                  {locked && <span className="text-[11px] font-bold px-2 py-0.5" style={{ background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" }}>Complete</span>}
                </span>
              </button>
              {isOpen && form && (
                <div className="flex flex-col gap-3 sm:pl-3">
                  <fieldset disabled={locked || busy} className="grid gap-2 grid-cols-2 sm:grid-cols-4 m-0 p-0 border-0 items-end">
                    <div className="col-span-2 sm:col-span-4 flex flex-col gap-1.5" role="group" aria-label="Packaging">
                      <span style={lbl}>Packaging</span>
                      {form.lines.map((l, n) => (
                        <div key={n} className="grid gap-2 items-end" style={{ gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr) auto" }}>
                          <select aria-label={`Packaging ${n + 1}: type`} style={input} value={l.material} onChange={e => setLine(n, "material", e.target.value)}><option value="">Type of packaging…</option>{PACKAGING.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
                          <input aria-label={`Packaging ${n + 1}: quantity`} type="number" min={0} step="any" style={input} value={l.quantity} onChange={e => setLine(n, "quantity", e.target.value)} />
                          <select aria-label={`Packaging ${n + 1}: unit`} style={input} value={l.unit} onChange={e => setLine(n, "unit", e.target.value)}>{UNITS.map(u => <option key={u.key} value={u.key}>{u.label}</option>)}</select>
                          <button type="button" className="text-xs underline px-1" aria-label={`Remove packaging ${n + 1}`} onClick={() => setForm(f => (f ? { ...f, lines: f.lines.filter((_, x) => x !== n) } : f))}>Remove</button>
                        </div>
                      ))}
                      <div><button type="button" className="text-xs font-bold px-2.5 py-1" style={{ border: "1px solid var(--tws-line)" }} onClick={() => setForm(f => (f ? { ...f, lines: [...f.lines, { material: "", quantity: "1", unit: "each" }] } : f))}>+ Add packaging</button></div>
                    </div>
                    <span className="col-span-2"><label style={lbl} htmlFor={`pk-loc-${p.id}`}>Storage location</label>
                      <select id={`pk-loc-${p.id}`} style={input} value={form.locationId} onChange={set("locationId")}><option value="">Choose…</option>{data.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></span>
                    <span><label style={lbl} htmlFor={`pk-w-${p.id}`}>Weight (kg)</label><input id={`pk-w-${p.id}`} type="number" min={0} step="0.1" style={input} value={form.weightKg} onChange={set("weightKg")} /></span>
                    <span><label style={lbl} htmlFor={`pk-n-${p.id}`}>Item number</label><input id={`pk-n-${p.id}`} type="number" min={1} style={input} value={form.itemNumber} onChange={set("itemNumber")} /></span>
                    <span className="col-span-2"><label style={lbl} htmlFor={`pk-wn-${p.id}`}>Weight note on the label</label><input id={`pk-wn-${p.id}`} style={input} maxLength={80} value={form.weightNote} placeholder="e.g. Not including LED screen" onChange={set("weightNote")} /></span>
                    <span><label style={lbl} htmlFor={`pk-lp-${p.id}`}>Loading position</label><input id={`pk-lp-${p.id}`} style={input} maxLength={60} value={form.loadingPosition} placeholder="e.g. Front, nose" onChange={set("loadingPosition")} /></span>
                    <span><label style={lbl} htmlFor={`pk-t-${p.id}`}>Trailer</label><input id={`pk-t-${p.id}`} style={input} maxLength={40} value={form.trailer} placeholder="e.g. 2" onChange={set("trailer")} /></span>
                    <span className="col-span-2"><label style={lbl} htmlFor={`pk-at-${p.id}`}>Loading date and time</label><input id={`pk-at-${p.id}`} type="datetime-local" style={input} value={form.loadingAt} onChange={set("loadingAt")} /></span>
                    <span className="col-span-2"><button type="button" style={btnSolid} onClick={() => save(p)}>Save packaging</button></span>
                  </fieldset>
                  {data.locations.length === 0 && <p className="text-xs m-0" style={muted}>No storage locations yet: add them on the Storage page.</p>}
                  {k && (
                    <div className="flex flex-col gap-2">
                      <div className="flex gap-2 flex-wrap items-center">
                        <span className="text-sm font-semibold">Label:</span>
                        {(Object.keys(LABEL_SIZES) as LabelSize[]).map(s => <a key={s} href={labelHref(s, [p.id])} target="_blank" rel="noreferrer" style={{ ...btnLine, padding: "6px 12px", fontSize: 13 }}>Print {LABEL_SIZES[s]}</a>)}
                        {!k.labelPrintedAt && !locked && <button type="button" className="text-xs underline" onClick={() => act(p.id, "printed")}>Mark as printed</button>}
                        {k.labelPrintedAt && <span className="text-xs" style={muted}>Printed {whenDT(k.labelPrintedAt)}</span>}
                      </div>
                      <div className="flex gap-3 flex-wrap items-center">
                        {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                        {k.photoUrl && <a href={k.photoUrl} target="_blank" rel="noreferrer"><img src={k.photoUrl} alt={`${p.label}, packed`} width={120} height={90} style={{ width: 120, height: 90, objectFit: "cover" }} /></a>}
                        {!locked && <span className="flex flex-col"><label style={lbl} htmlFor={`pk-ph-${p.id}`}>{k.photoUrl ? "Replace the photo" : "Photo of it packed"}</label>
                          <input id={`pk-ph-${p.id}`} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) photo(p, f); }} /></span>}
                      </div>
                      <div className="flex gap-2 flex-wrap items-center">
                        {!locked ? <button type="button" style={btnSolid} disabled={busy || !!p.completeWhy} title={p.completeWhy ?? undefined} onClick={() => act(p.id, "complete")}>✓ Mark complete</button>
                          : <button type="button" style={btnLine} disabled={busy} onClick={() => act(p.id, "reopen")}>Reopen</button>}
                        {!locked && p.completeWhy && <span className="text-xs" style={muted}>{p.completeWhy}</span>}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {data.waiting.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer" style={muted}>{data.waiting.length} piece{data.waiting.length === 1 ? " isn't" : "s aren't"} ready to package yet</summary>
          <ul className="m-0 mt-1 pl-5">{data.waiting.map(x => <li key={x.id}>{x.label}: <span style={muted}>still to do: {x.left.join(", ")}</span></li>)}</ul>
        </details>
      )}

      {/* The to-be-loaded checklist: pieces join it once they're packaged */}
      {data.toLoad.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex justify-between gap-2 flex-wrap items-baseline">
            <h3 className="m-0 text-sm font-extrabold uppercase" style={{ letterSpacing: "0.12em" }}>To be loaded</h3>
            <span className="text-xs" style={muted}>{data.toLoad.filter(x => x.loadedAt).length} of {data.toLoad.length} loaded · {data.totalKg.toLocaleString("en-GB")} kg in all</span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 640 }}>
              <thead><tr style={{ textAlign: "left", borderBottom: "2px solid var(--tws-char)" }}>{["Loaded", "Item", "Piece", "Weight", "Stored", "Trailer", "Position", "Loading"].map(h => <th key={h} className="py-1.5 pr-3 text-xs">{h}</th>)}</tr></thead>
              <tbody>
                {data.toLoad.map(x => (
                  <tr key={x.partId} style={{ borderBottom: "1px solid var(--tws-line)", opacity: x.loadedAt ? 0.6 : 1 }}>
                    <td className="py-1.5 pr-3"><input type="checkbox" aria-label={`${x.piece} loaded`} checked={!!x.loadedAt} disabled={busy} onChange={e => act(x.partId, e.target.checked ? "loaded" : "unloaded")} /></td>
                    <td className="py-1.5 pr-3 font-bold">{x.itemNumber ?? "–"}</td>
                    <td className="py-1.5 pr-3">{x.piece}{x.packed ? <span className="block text-xs" style={muted}>{x.packed}</span> : null}</td>
                    <td className="py-1.5 pr-3">{x.weightKg != null ? `${x.weightKg.toLocaleString("en-GB")} kg` : "–"}</td>
                    <td className="py-1.5 pr-3">{x.location ?? "–"}</td>
                    <td className="py-1.5 pr-3">{x.trailer ?? "–"}</td>
                    <td className="py-1.5 pr-3">{x.loadingPosition ?? "–"}</td>
                    <td className="py-1.5 pr-3">{whenDT(x.loadingAt) || "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
