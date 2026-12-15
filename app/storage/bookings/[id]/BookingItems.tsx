"use client";

// Storage, stage 4 (9 Dec 2026): a booking's items. What's in and out, check in more, print labels,
// the inventory PDF, loading out (from a client's request or not, with staff and hours), items back
// in with their condition, and the in-and-out log.
import Link from "next/link";
import { useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { CONDITIONS, MOVE_LABEL } from "@/lib/storageItemsCore";
import { downloadInventoryPDF } from "@/lib/storageInventoryPdf";
import { card, inp, lbl, muted, send } from "../BookingForm";
import type { ItemsData } from "./check-in/CheckIn";
import { btn, btnMain, ItemTable } from "../../items/ui";
import { londonToday } from "@/lib/today";
import { bookingLogoUrl } from "@/lib/storageBookingLogo";

export default function BookingItems({ bookingId, number }: { bookingId: number; number: string }) {
  const [data, setData] = useState<ItemsData | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<"" | "out" | "back">("");
  const [requestId, setRequestId] = useState<number | null>(null);
  const [f, setF] = useState({ date: londonToday(), staff: "2", hours: "", signedBy: "", note: "" });
  const [conds, setConds] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [declining, setDeclining] = useState<{ id: number; reason: string } | null>(null);

  useEffect(() => { void fetch(`/api/storage/bookings/${bookingId}/items`).then(r => (r.ok ? r.json() : null)).then(setData).catch(() => {}); }, [bookingId]);
  if (!data) return null;

  const fresh = (j: { items: ItemsData["items"]; moves: ItemsData["moves"]; requests: ItemsData["requests"] }) => setData(d => (d ? { ...d, items: j.items, moves: j.moves, requests: j.requests } : d));
  const inStore = data.items.filter(i => i.status === "in"), out = data.items.filter(i => i.status === "out");
  const openReqs = data.requests.filter(r => r.status === "open");
  const pick = (id: number) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const startMode = (m: typeof mode, ids: number[] = [], req: number | null = null) => { setMode(m); setPicked(new Set(ids)); setRequestId(req); setConds({}); };
  const shown = mode === "out" ? inStore : mode === "back" ? out : data.items;
  const labelIds = (picked.size && !mode ? [...picked] : inStore.map(i => i.id)).join(",");
  const who = data.booking.client?.name ?? data.booking.contactName ?? null;

  async function move() {
    if (!picked.size) { await alertDialog(mode === "out" ? "Tick the items going out." : "Tick the items coming back."); return; }
    setBusy(true);
    try {
      const j = await send(`/api/storage/bookings/${bookingId}/moves`, "POST", { action: mode, itemIds: [...picked], ...f, requestId, conditions: conds });
      if (!j) return;
      fresh(j); setMode(""); setPicked(new Set()); setRequestId(null);
    } finally { setBusy(false); }
  }
  async function del() {
    const n = picked.size;
    if (!(await confirmDialog(`Delete ${n} item${n === 1 ? "" : "s"}? They come off the booking, the labels and the in-and-out log, and can't be got back.`, { danger: true, confirmLabel: "Delete" }))) return;
    setBusy(true);
    try {
      const j = await send(`/api/storage/bookings/${bookingId}/items`, "DELETE", { itemIds: [...picked] });
      if (j) { fresh(j); setPicked(new Set()); }
    } finally { setBusy(false); }
  }
  async function decline() {
    if (!declining?.reason.trim()) { await alertDialog("Say why, so the client knows."); return; }
    const j = await send(`/api/storage/requests/${declining.id}`, "POST", { action: "decline", reason: declining.reason });
    if (j) { setData(d => (d ? { ...d, requests: d.requests.map(r => (r.id === declining.id ? j.request : r)) } : d)); setDeclining(null); }
  }
  async function pdf() {
    setPdfBusy(true);
    try { await downloadInventoryPDF({ number, client: who, production: data!.booking.production?.name ?? null, showLogoUrl: bookingLogoUrl(data!.booking), items: data!.items }, id => `/api/storage/item-photos/${id}`); }
    finally { setPdfBusy(false); }
  }

  return (
    <section className="rounded-lg border p-4 flex flex-col gap-3" style={{ ...card, gridColumn: "1 / -1" }} aria-label="Items">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <h2 className="text-base font-bold text-white m-0">Items <span className="text-sm font-semibold" style={muted}>{inStore.length} in{out.length ? ` · ${out.length} out` : ""}</span></h2>
        <div className="flex gap-2 flex-wrap">
          {!data.block && <Link href={`/storage/bookings/${bookingId}/check-in`} className="no-underline" style={btnMain}>Check in items</Link>}
          {inStore.length > 0 && <a href={`/storage/labels?items=${labelIds}&size=small`} target="_blank" rel="noreferrer" className="no-underline" style={btn}>Print labels{picked.size && !mode ? ` (${picked.size})` : ""}</a>}
          {inStore.length > 0 && <button type="button" disabled={pdfBusy} onClick={() => void pdf()} style={btn}>{pdfBusy ? "Making the PDF…" : "Inventory (PDF)"}</button>}
          {inStore.length > 0 && mode !== "out" && <button type="button" onClick={() => startMode("out")} style={btn}>Load out</button>}
          {out.length > 0 && mode !== "back" && <button type="button" onClick={() => startMode("back")} style={btn}>Back in</button>}
          {data.canDelete && !mode && picked.size > 0 && <button type="button" disabled={busy} onClick={() => void del()} style={{ ...btn, borderColor: "#F49AA8", color: "#F49AA8" }}>Delete ({picked.size})</button>}
        </div>
      </div>
      {data.block && data.items.length === 0 && <p className="text-sm m-0" style={muted}>{data.block}</p>}

      {openReqs.map(r => (
        <div key={r.id} role="status" className="text-sm p-3 rounded flex flex-wrap justify-between gap-2 items-center" style={{ background: "rgba(201,210,240,0.08)", border: "1px solid #C9D2F0" }}>
          <span><strong className="text-white">{r.requestedBy}</strong> wants {r.items.length} item{r.items.length === 1 ? "" : "s"} out on {fmtDate(r.wantedOn)}: {r.items.map(x => x.item.name).join(", ")}{r.note ? ` · “${r.note}”` : ""}</span>
          <span className="flex gap-2"><button type="button" onClick={() => startMode("out", r.items.filter(x => x.item.status === "in").map(x => x.item.id), r.id)} style={btnMain}>Load these out</button><button type="button" onClick={() => setDeclining({ id: r.id, reason: "" })} style={{ ...btn, borderColor: "#F49AA8", color: "#F49AA8" }}>Decline</button></span>
          {declining?.id === r.id && (
            <div className="flex gap-2 w-full">
              <input autoFocus value={declining.reason} onChange={e => setDeclining({ id: r.id, reason: e.target.value })} placeholder="Why it can't be done (the client is told)" aria-label="Why the request can't be done" style={inp} />
              <button type="button" onClick={() => void decline()} style={{ ...btn, borderColor: "#F49AA8", color: "#F49AA8" }}>Decline it</button>
            </div>
          )}
        </div>
      ))}

      {mode && (
        <div className="flex flex-col gap-2 p-3 rounded" style={{ border: "1px solid #22307A" }}>
          <strong className="text-sm text-white">{mode === "out" ? `Loading out${requestId ? " (the client's request)" : ""}: tick what's going` : "Back in: tick what's come back and check its condition"}</strong>
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))" }}>
            <label className={lbl} style={muted}>Date<input type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} style={inp} /></label>
            <label className={lbl} style={muted}>Staff<input inputMode="numeric" value={f.staff} onChange={e => setF({ ...f, staff: e.target.value })} style={inp} /></label>
            <label className={lbl} style={muted}>Hours<input inputMode="decimal" value={f.hours} onChange={e => setF({ ...f, hours: e.target.value })} style={inp} /></label>
            <label className={lbl} style={muted}>Signed for by<input value={f.signedBy} onChange={e => setF({ ...f, signedBy: e.target.value })} style={inp} /></label>
          </div>
          {mode === "back" && [...picked].map(id => { const i = out.find(x => x.id === id); return i && (
            <label key={id} className="flex gap-2 items-center text-sm"><span style={{ minWidth: 0, flex: 1 }}>{i.code} {i.name}</span>
              <select value={conds[id] ?? i.condition} onChange={e => setConds(c => ({ ...c, [id]: e.target.value }))} style={{ ...inp, width: 160 }} aria-label={`Condition of ${i.code} coming back`}>{(["good", "marked", "damaged"] as const).map(c => <option key={c} value={c}>{CONDITIONS[c]}</option>)}</select>
            </label>
          ); })}
          {mode === "out" && <p className="text-xs m-0" style={muted}>Loading-out staff and hours are charged in the next storage run, with the 4-hour minimum call.</p>}
          <div className="flex gap-2"><button type="button" disabled={busy} onClick={() => void move()} style={btnMain}>{mode === "out" ? `Load out ${picked.size} item${picked.size === 1 ? "" : "s"}` : `Bring back ${picked.size} item${picked.size === 1 ? "" : "s"}`}</button><button type="button" onClick={() => startMode("")} style={btn}>Stop</button></div>
        </div>
      )}

      <ItemTable items={shown} picked={mode || inStore.length || (data.canDelete && data.items.length) ? picked : undefined} onPick={pick} empty={data.block ? "Nothing in yet." : "Nothing in yet: check items in when they arrive."} />

      {data.moves.length > 0 && (
        <details>
          <summary className="text-sm font-semibold cursor-pointer" style={{ color: "#C9D2F0" }}>In and out ({data.moves.length})</summary>
          <ul className="list-none m-0 p-0 mt-2 flex flex-col text-sm">
            {data.moves.map(m => (
              <li key={m.id} className="flex flex-wrap justify-between gap-2 py-1.5" style={{ borderTop: "1px solid #22307A" }}>
                <span style={muted}>{fmtDate(m.date)} · {MOVE_LABEL[m.direction] ?? m.direction}{m.direction === "in" && !m.finishedAt ? " (still checking in)" : ""}</span>
                <span className="text-white">{m.items.length} item{m.items.length === 1 ? "" : "s"}{m.staff ? ` · ${m.staff} staff × ${m.hours} h` : ""}{m.signedBy ? ` · signed by ${m.signedBy}` : ""}{m.request ? " · client's request" : ""}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
