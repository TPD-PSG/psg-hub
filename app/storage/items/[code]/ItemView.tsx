"use client";

// Storage, stage 4 (9 Dec 2026): one item. Its photos (add, delete), details and condition (change),
// where it is (move it within the booking's spaces), its label, and its history in and out.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { CONDITIONS, ITEM_KINDS, MAX_ITEM_PHOTOS, MOVE_LABEL, sizeText, whereText } from "@/lib/storageItemsCore";
import { card, inp, lbl, muted, Row, send } from "../../bookings/BookingForm";
import StorageTabs from "../../StorageTabs";
import { btn, btnMain, CondBadge, kindLabel, photosFor, type ItemRow, type SpaceOpt } from "../ui";

export type ItemData = {
  item: ItemRow; spaces: SpaceOpt[]; canEdit: boolean;
  moves: { condition: string | null; move: { id: number; direction: string; date: string; staff: number; hours: number; signedBy: string | null; createdBy: { name: string | null } | null } }[];
};

const str = (v: number | null | undefined) => (v == null ? "" : String(v));

export default function ItemView({ initial }: { initial: ItemData }) {
  const router = useRouter();
  const [i, setI] = useState(initial.item);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState(() => ({ name: i.name, kind: i.kind, quantity: str(i.quantity), lengthMm: str(i.lengthMm), widthMm: str(i.widthMm), heightMm: str(i.heightMm), weightKg: str(i.weightKg), clientRef: i.clientRef ?? "", value: str(i.value), condition: i.condition, conditionNote: i.conditionNote ?? "", position: i.position ?? "", spaceId: str(i.spaceId), highUnitOk: i.highUnitOk, notes: i.notes ?? "" }));
  const set = (k: keyof typeof f, v: string | boolean) => setF(x => ({ ...x, [k]: v }));

  async function save() {
    setBusy(true);
    try { const j = await send(`/api/storage/items/${i.id}`, "PATCH", { ...f, spaceId: f.spaceId ? Number(f.spaceId) : null }); if (j) { setI(j.item); setEditing(false); } }
    finally { setBusy(false); }
  }
  async function addPhotos(files: File[]) {
    if (!files.length) return;
    if (files.length + i.photos.length > MAX_ITEM_PHOTOS) { await alertDialog(`${MAX_ITEM_PHOTOS} photos at most on an item.`); return; }
    setBusy(true);
    try { const j = await send(`/api/storage/items/${i.id}/photos`, "POST", { photos: await photosFor(files) }); if (j) setI(x => ({ ...x, photos: j.photos })); }
    finally { setBusy(false); }
  }
  async function delPhoto(id: number) {
    if (!(await confirmDialog("Delete this photo? It can't be got back.", { danger: true, confirmLabel: "Delete" }))) return;
    if (await send(`/api/storage/item-photos/${id}`, "DELETE")) setI(x => ({ ...x, photos: x.photos.filter(p => p.id !== id) }));
  }
  async function del() {
    if (!(await confirmDialog(`Delete ${i.code} (${i.name})? Only for an item checked in by mistake: it can't be got back.`, { danger: true, confirmLabel: "Delete" }))) return;
    if (await send(`/api/storage/items/${i.id}`, "DELETE")) router.push(`/storage/bookings/${i.bookingId}`);
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0"><span style={{ fontFamily: "monospace" }}>{i.code}</span> · {i.name}</h1>
          <p className="text-sm m-0" style={muted}><Link href={`/storage/bookings/${i.booking.id}`} style={{ color: "#C9D2F0" }}>{i.booking.number}</Link> · {i.booking.client?.name ?? i.booking.contactName ?? "No client"}{i.booking.production ? ` · ${i.booking.production.name}` : ""}</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <a href={`/storage/labels?items=${i.id}&size=small`} target="_blank" rel="noreferrer" className="no-underline" style={btn}>Print label</a>
          <button type="button" onClick={() => setEditing(e => !e)} aria-pressed={editing} style={btn}>{editing ? "Stop changing" : "Change"}</button>
        </div>
      </div>
      <StorageTabs on="/storage/items" />
      <div className="grid gap-4 items-start" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <section className="rounded-lg border p-4 flex flex-col gap-2" style={card} aria-label="Photos">
          <h2 className="text-base font-bold text-white m-0">Photos</h2>
          <div className="flex gap-2 flex-wrap">
            {i.photos.map(p => (
              <figure key={p.id} className="m-0 flex flex-col gap-1" style={{ width: 132 }}>
                <a href={`/api/storage/item-photos/${p.id}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a private photo served by our own route */}
                  <img src={`/api/storage/item-photos/${p.id}`} alt={`${i.name}, photo`} width={132} height={99} style={{ width: 132, height: 99, objectFit: "cover", border: "1px solid #22307A" }} />
                </a>
                <button type="button" onClick={() => void delPhoto(p.id)} className="text-xs text-left" style={{ color: "#F49AA8", fontWeight: 700 }}>Delete</button>
              </figure>
            ))}
            {i.photos.length === 0 && <p className="text-sm m-0" style={muted}>No photos yet.</p>}
          </div>
          {i.photos.length < MAX_ITEM_PHOTOS && <label className={lbl} style={muted}>Add photos (the camera, or files)<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple disabled={busy} onChange={e => { void addPhotos(Array.from(e.target.files ?? [])); e.target.value = ""; }} className="text-sm" /></label>}
        </section>

        {editing ? (
          <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Change the item">
            <h2 className="text-base font-bold text-white m-0">Change the item</h2>
            <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))" }}>
              <label className={lbl} style={muted}>Item<input value={f.name} onChange={e => set("name", e.target.value)} style={inp} /></label>
              <label className={lbl} style={muted}>Type<select value={f.kind} onChange={e => set("kind", e.target.value)} style={inp}>{Object.entries(ITEM_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label className={lbl} style={muted}>Quantity<input inputMode="numeric" value={f.quantity} onChange={e => set("quantity", e.target.value)} style={inp} /></label>
              <label className={lbl} style={muted}>Client reference<input value={f.clientRef} onChange={e => set("clientRef", e.target.value)} style={inp} /></label>
              <label className={lbl} style={muted}>Length mm<input inputMode="numeric" value={f.lengthMm} onChange={e => set("lengthMm", e.target.value)} style={inp} /></label>
              <label className={lbl} style={muted}>Width mm<input inputMode="numeric" value={f.widthMm} onChange={e => set("widthMm", e.target.value)} style={inp} /></label>
              <label className={lbl} style={muted}>Height mm<input inputMode="numeric" value={f.heightMm} onChange={e => set("heightMm", e.target.value)} style={inp} /></label>
              <label className={lbl} style={muted}>Weight kg<input inputMode="decimal" value={f.weightKg} onChange={e => set("weightKg", e.target.value)} style={inp} /></label>
              <label className={lbl} style={muted}>Value £<input inputMode="decimal" value={f.value} onChange={e => set("value", e.target.value)} style={inp} /></label>
              <label className={lbl} style={muted}>Condition<select value={f.condition} onChange={e => set("condition", e.target.value)} style={inp}>{Object.entries(CONDITIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label className={lbl} style={muted}>Space<select value={f.spaceId} onChange={e => set("spaceId", e.target.value)} style={inp}>{initial.spaces.map(s => <option key={s.id} value={s.id}>{s.code}{s.stackedOnId ? " (high unit)" : ""}</option>)}</select></label>
              <label className={lbl} style={muted}>Where in it<input value={f.position} onChange={e => set("position", e.target.value)} style={inp} /></label>
            </div>
            {f.condition !== "good" && f.condition !== "unchecked" && <label className={lbl} style={muted}>What the marks or damage are<input value={f.conditionNote} onChange={e => set("conditionNote", e.target.value)} style={inp} /></label>}
            <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={f.highUnitOk} onChange={e => set("highUnitOk", e.target.checked)} style={{ width: 16, height: 16 }} />OK for a high unit (top of a double stack)</label>
            <label className={lbl} style={muted}>Notes<textarea rows={2} value={f.notes} onChange={e => set("notes", e.target.value)} style={inp} /></label>
            <div className="flex gap-2 flex-wrap">
              <button type="button" disabled={busy} onClick={() => void save()} style={btnMain}>Save</button>
              {initial.canEdit && <button type="button" onClick={() => void del()} style={{ ...btn, borderColor: "#F49AA8", color: "#F49AA8" }}>Delete (checked in by mistake)</button>}
            </div>
          </section>
        ) : (
          <section className="rounded-lg border p-4 flex flex-col gap-1" style={card} aria-label="Details">
            <h2 className="text-base font-bold text-white m-0 mb-1">Details</h2>
            <Row a="Where" b={whereText(i)} />
            <Row a="Condition" b={<span className="flex flex-col items-end gap-1"><CondBadge c={i.condition} />{i.conditionNote && <span className="text-xs" style={muted}>{i.conditionNote}</span>}</span>} />
            <Row a="Type" b={`${kindLabel(i.kind)}${i.quantity > 1 ? ` × ${i.quantity}` : ""}`} />
            {sizeText(i) && <Row a="Size and weight" b={sizeText(i)} />}
            {i.clientRef && <Row a="Client reference" b={i.clientRef} />}
            {i.value != null && <Row a="Value (client insures)" b={`£${i.value.toLocaleString("en-GB")}`} />}
            <Row a="OK for a high unit" b={i.highUnitOk ? "Yes" : "No"} />
            <Row a="Came in" b={`${fmtDate(i.checkedInAt)}${i.source === "tws" ? " · from a TWS build" : i.source === "rentals" ? " · PSG Rentals kit" : i.source === "excel" ? " · from a load list" : ""}`} />
            {i.notes && <p className="text-sm m-0 mt-2 whitespace-pre-wrap" style={muted}>{i.notes}</p>}
          </section>
        )}

        <section className="rounded-lg border p-4 flex flex-col gap-1" style={card} aria-label="In and out">
          <h2 className="text-base font-bold text-white m-0 mb-1">In and out</h2>
          {initial.moves.map(m => (
            <Row key={m.move.id} a={`${fmtDate(m.move.date)} · ${MOVE_LABEL[m.move.direction] ?? m.move.direction}`} b={`${m.condition ? `${CONDITIONS[m.condition as keyof typeof CONDITIONS] ?? m.condition} · ` : ""}${m.move.signedBy ? `signed by ${m.move.signedBy}` : m.move.createdBy?.name ? `by ${m.move.createdBy.name}` : ""}`} />
          ))}
        </section>
      </div>
    </div>
  );
}
