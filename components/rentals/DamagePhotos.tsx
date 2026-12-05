"use client";
// Damage photos on rental kit (3 Dec 2026): thumbnails that open full size, a delete on each, and
// "+ Add photos" (the phone's camera, or files). Used on Warehouse check-in, Repairs and the hire.
import { useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { api } from "@/components/rentals/shared";
import { shrinkPhoto } from "@/lib/shrinkPhoto";

export type Target = { hireUnitId: number } | { repairId: number };
export type PhotoRow = { id: number; caption?: string | null; unit?: { barcode: string; product: { name: string } } | null };

const asDataUrl = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });

/** Send photos (shrunk first) to a check-in row or a repair. True when they're saved. */
export async function uploadPhotos(target: Target, files: File[], caption?: string): Promise<boolean> {
  if (!files.length) return true;
  if (files.length > 6) { await alertDialog("Up to 6 photos at once."); return false; }
  const photos = await Promise.all(files.map(async f => { const s = await shrinkPhoto(f); return { name: s.name, dataUrl: await asDataUrl(s) }; }));
  return !!(await api("/api/rentals/photos", "POST", { ...target, photos, ...(caption ? { caption } : {}) }));
}

/** A photo picker for a form (the photos go up once the form is saved). */
export function PhotoPicker({ files, onChange, id }: { files: File[]; onChange: (f: File[]) => void; id: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-semibold" style={{ color: "var(--tws-muted)" }} htmlFor={id}>Photos of the damage (optional, up to 6)</label>
      <input id={id} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => onChange([...files, ...Array.from(e.target.files ?? [])].slice(0, 6))} className="text-sm" />
      {files.length > 0 && <span className="text-xs flex gap-2 flex-wrap items-center" style={{ color: "var(--tws-muted)" }}>{files.length} photo{files.length === 1 ? "" : "s"} ready
        <button type="button" className="font-semibold" style={{ color: "var(--tws-bad-ink)" }} onClick={() => onChange([])}>Clear</button></span>}
    </div>
  );
}

/** The photos on something, with add and delete. */
export default function DamagePhotos({ photos, target, onChange, showUnit = false, canAdd = true }: { photos: PhotoRow[]; target?: Target; onChange: () => void; showUnit?: boolean; canAdd?: boolean }) {
  const [busy, setBusy] = useState(false);
  async function add(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!target || !files.length) return;
    setBusy(true);
    // finally: the busy flag always resets, even if the network drops
    let ok: boolean;
    try { ok = await uploadPhotos(target, files); }
    catch { alertDialog("Couldn't reach the Hub. Check your connection and try again."); return; }
    finally { setBusy(false); }
    if (ok) onChange();
  }
  async function remove(p: PhotoRow) {
    if (!(await confirmDialog("Delete this photo? It can't be got back.", { danger: true, confirmLabel: "Delete" }))) return;
    if (await api(`/api/rentals/photos/${p.id}`, "DELETE")) onChange();
  }
  if (!photos.length && !(canAdd && target)) return null;
  return (
    <div className="flex gap-2 flex-wrap items-end" aria-label="Damage photos">
      {photos.map(p => (
        <figure key={p.id} className="m-0 flex flex-col gap-0.5" style={{ width: 96 }}>
          <a href={`/api/rentals/photos/${p.id}`} target="_blank" rel="noreferrer" title={p.caption ?? "Open full size"}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a private photo served by our own route */}
            <img src={`/api/rentals/photos/${p.id}`} alt={p.caption ?? `Damage photo${p.unit ? ` of ${p.unit.product.name} ${p.unit.barcode}` : ""}`} width={96} height={72} style={{ width: 96, height: 72, objectFit: "cover", border: "1px solid var(--tws-line)" }} />
          </a>
          <figcaption className="text-[11px] flex justify-between gap-1">
            <span className="truncate" style={{ color: "var(--tws-muted)" }}>{showUnit && p.unit ? p.unit.barcode : ""}</span>
            <button type="button" className="font-semibold" style={{ color: "var(--tws-bad-ink)" }} onClick={() => remove(p)} aria-label="Delete photo">Delete</button>
          </figcaption>
        </figure>
      ))}
      {canAdd && target && (
        <label className="text-sm font-semibold cursor-pointer" style={{ color: "var(--tws-accent-ink)", opacity: busy ? 0.5 : 1 }}>
          {busy ? "Adding…" : photos.length ? "+ Add photos" : "+ Add damage photos"}
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={busy} onChange={add} />
        </label>
      )}
    </div>
  );
}
