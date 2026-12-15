"use client";

// Storage, stage 4 (9 Dec 2026): pieces the item screens share: the shapes from the API, the
// condition badge, photos up, and the table of items.
import Link from "next/link";
import { shrinkPhoto } from "@/lib/shrinkPhoto";
import { CONDITION_TONE, CONDITIONS, ITEM_KINDS, isItemKind, sizeText, whereText } from "@/lib/storageItemsCore";

export type ItemRow = {
  id: number; code: string; bookingId: number; spaceId: number | null; position: string | null; name: string; kind: string; quantity: number;
  lengthMm: number | null; widthMm: number | null; heightMm: number | null; weightKg: number | null; clientRef: string | null; value: number | null;
  condition: string; conditionNote: string | null; highUnitOk: boolean; status: string; source: string; notes: string | null; checkedInAt: string;
  space: { id: number; code: string; kind: string; stackedOnId: number | null } | null; photos: { id: number }[];
  booking: { id: number; number: string; status: string; client: { id: number; name: string } | null; contactName: string | null; production: { name: string; logoUrl?: string | null } | null };
};
export type MoveRow = {
  id: number; direction: string; date: string; staff: number; hours: number; signedBy: string | null; note: string | null; finishedAt: string | null;
  createdAt: string; createdBy: { name: string | null } | null; items: { itemId: number; condition: string | null }[]; request: { id: number } | null; booking?: { number: string };
};
export type RequestRow = {
  id: number; bookingId: number; wantedOn: string; note: string | null; status: string; declineReason: string | null; requestedBy: string; createdAt: string; moveId: number | null;
  items: { item: { id: number; code: string; name: string; status: string } }[]; booking: { id: number; number: string; client: { name: string } | null; contactName: string | null };
};
export type SpaceOpt = { id: number; code: string; kind: string; stackedOnId: number | null };

export const kindLabel = (k: string) => (isItemKind(k) ? ITEM_KINDS[k] : k);
export const pill: React.CSSProperties = { padding: "2px 9px", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap", borderRadius: 4 };
export const btn: React.CSSProperties = { border: "1px solid #C9D2F0", color: "#C9D2F0", padding: "8px 12px", borderRadius: 6, fontSize: 13, fontWeight: 700, background: "none" };
export const btnMain: React.CSSProperties = { backgroundColor: "#C9D2F0", color: "#000C3B", padding: "8px 12px", borderRadius: 6, fontSize: 13, fontWeight: 800, border: 0 };

export function CondBadge({ c, photos }: { c: string; photos?: number }) {
  const t = CONDITION_TONE[c] ?? CONDITION_TONE.unchecked;
  return <span style={{ ...pill, background: t.bg, color: t.fg }}>{CONDITIONS[c as keyof typeof CONDITIONS] ?? c}{photos ? ` · ${photos} photo${photos === 1 ? "" : "s"}` : ""}</span>;
}

const asDataUrl = (f: File) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
/** Photos shrunk on the phone first, ready to send. */
export const photosFor = (files: File[]) => Promise.all(files.map(async f => { const s = await shrinkPhoto(f); return { name: s.name, dataUrl: await asDataUrl(s) }; }));
export const fileAsDataUrl = asDataUrl;

/** Two ways to add photos (15 Dec 2026, Toby): the camera, or photos already on the phone or computer.
 *  A picker set to the camera hides the photo library on phones, so each is its own button. Give a new
 *  `resetKey` after each save so the next item gets fresh pickers (some phones won't reopen a used one). */
export function PhotoButtons({ onFiles, disabled, resetKey, label = "Add photos" }: { onFiles: (files: File[]) => void; disabled?: boolean; resetKey?: number | string; label?: string }) {
  const ACCEPT = "image/jpeg,image/png,image/webp";
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) onFiles(f); };
  const look: React.CSSProperties = { ...btn, display: "inline-flex", alignItems: "center", cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.5 : 1 };
  return (
    <div className="flex flex-col gap-1.5" key={resetKey}>
      <span className="text-xs font-semibold" style={{ color: "var(--psg-muted)" }}>{label}</span>
      <div className="flex gap-2 flex-wrap">
        <label style={look}>Take a photo<input type="file" accept={ACCEPT} capture="environment" disabled={disabled} onChange={pick} className="sr-only" /></label>
        <label style={look}>Choose photos<input type="file" accept={ACCEPT} multiple disabled={disabled} onChange={pick} className="sr-only" /></label>
      </div>
    </div>
  );
}

/** Items as a table: code, name, type, quantity, condition, where. Ticks when `picked` is given. */
export function ItemTable({ items, picked, onPick, showBooking = false, empty }: { items: ItemRow[]; picked?: Set<number>; onPick?: (id: number) => void; showBooking?: boolean; empty?: string }) {
  if (!items.length) return <p className="text-sm m-0" style={{ color: "var(--psg-muted)" }}>{empty ?? "No items."}</p>;
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 640 }}>
        <thead>
          <tr className="text-left text-xs" style={{ color: "#7F8BC2" }}>
            {picked && <th className="py-1.5 pr-2" style={{ width: 28 }}><span className="sr-only">Pick</span></th>}
            <th className="py-1.5 pr-3">Code</th><th className="py-1.5 pr-3">Item</th>{showBooking && <th className="py-1.5 pr-3">Client</th>}
            <th className="py-1.5 pr-3">Type</th><th className="py-1.5 pr-3">Qty</th><th className="py-1.5 pr-3">Condition</th><th className="py-1.5">Where</th>
          </tr>
        </thead>
        <tbody>
          {items.map(i => (
            <tr key={i.id} style={{ borderTop: "1px solid #22307A", opacity: i.status === "out" && !picked ? 0.6 : 1 }}>
              {picked && <td className="py-2 pr-2"><input type="checkbox" checked={picked.has(i.id)} onChange={() => onPick?.(i.id)} aria-label={`Pick ${i.code} ${i.name}`} style={{ width: 16, height: 16 }} /></td>}
              <td className="py-2 pr-3"><Link href={`/storage/items/${encodeURIComponent(i.code)}`} style={{ color: "#C9D2F0", fontFamily: "monospace", fontSize: 12 }}>{i.code}</Link></td>
              <td className="py-2 pr-3"><strong className="text-white">{i.name}</strong>{i.clientRef && <span className="block text-xs" style={{ color: "var(--psg-muted)" }}>Ref {i.clientRef}</span>}{sizeText(i) && <span className="block text-xs" style={{ color: "var(--psg-muted)" }}>{sizeText(i)}</span>}</td>
              {showBooking && <td className="py-2 pr-3"><Link href={`/storage/bookings/${i.booking.id}`} style={{ color: "#C9D2F0" }}>{i.booking.client?.name ?? i.booking.contactName ?? i.booking.number}</Link></td>}
              <td className="py-2 pr-3">{kindLabel(i.kind)}</td>
              <td className="py-2 pr-3">{i.quantity}</td>
              <td className="py-2 pr-3"><CondBadge c={i.condition} photos={i.photos.length} /></td>
              <td className="py-2">{whereText(i)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
