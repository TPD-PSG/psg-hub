"use client";

// Storage, stage 4 (9 Dec 2026): one space, as on the mock-up: what's in it (by type), the booking
// it's on (term, charge, deposit), in and out, and its inventory PDF.
import { bookingLogoUrl } from "@/lib/storageBookingLogo";
import Link from "next/link";
import { useState } from "react";
import { fmtDate } from "@/lib/format";
import { isKind, KINDS } from "@/lib/storageCore";
import { depositState, gbp } from "@/lib/storageBookingCore";
import { kindCounts, MOVE_LABEL } from "@/lib/storageItemsCore";
import { downloadInventoryPDF } from "@/lib/storageInventoryPdf";
import { card, muted, Row } from "../../bookings/BookingForm";
import StorageTabs from "../../StorageTabs";
import { btn, btnMain, ItemTable, pill, type ItemRow, type MoveRow } from "../../items/ui";

export type ContainerData = {
  space: { id: number; code: string; kind: string; stackedOnId: number | null; planned: boolean; outOfUse: boolean; outOfUseReason: string | null; notes: string | null; onTop: { id: number; code: string } | null; stackedOn: { id: number; code: string } | null };
  bookings: { weeklyRate: number; booking: { id: number; number: string; status: string; startDate: string; minWeeks: number; noticeWeeks: number; depositWeeks: number; depositClearedAt: string | null; endDate: string | null; discountPct: number; client: { id: number; name: string } | null; contactName: string | null; production: { id: number; name: string; logoUrl?: string | null } | null; logoAt?: string | null } }[];
  items: ItemRow[]; moves: (MoveRow & { booking: { number: string } })[];
};

export default function ContainerView({ data }: { data: ContainerData }) {
  const { space, bookings, items, moves } = data;
  const [kind, setKind] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const now = bookings.find(l => ["live", "ending"].includes(l.booking.status)) ?? bookings[0];
  const b = now?.booking;
  const who = b ? b.client?.name ?? b.contactName ?? "No client" : null;
  const dep = b ? depositState(b) : null;
  const shown = kind ? items.filter(i => i.kind === kind) : items;
  const label = isKind(space.kind) ? KINDS[space.kind].short : space.kind;

  async function pdf() {
    if (!b) return;
    setBusy(true);
    try { await downloadInventoryPDF({ number: `${b.number} · ${space.code}`, client: who, production: b.production?.name ?? null, showLogoUrl: bookingLogoUrl(b), items }, id => `/api/storage/item-photos/${id}`); }
    finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">{space.code} · {label}{space.stackedOnId ? " (high unit)" : ""}</h1>
          <p className="text-sm m-0" style={muted}>{who ? `${who}${b?.production ? ` · ${b.production.name}` : ""} · ` : "Free · "}{items.length} item{items.length === 1 ? "" : "s"}{space.stackedOn ? ` · on top of ${space.stackedOn.code}` : ""}{space.onTop ? ` · ${space.onTop.code} on top` : ""}</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {items.length > 0 && <button type="button" disabled={busy} onClick={() => void pdf()} style={btn}>{busy ? "Making the PDF…" : "Print inventory (PDF)"}</button>}
          {items.length > 0 && <a href={`/storage/labels?items=${items.map(i => i.id).join(",")}&size=small`} target="_blank" rel="noreferrer" className="no-underline" style={btn}>Labels</a>}
          {b && <Link href={`/storage/bookings/${b.id}`} className="no-underline" style={btn}>Move items out</Link>}
          {b && <Link href={`/storage/bookings/${b.id}/check-in`} className="no-underline" style={btnMain}>Check in more</Link>}
        </div>
      </div>
      <StorageTabs on="/storage" />
      {space.outOfUse && <div role="status" className="text-sm p-3 rounded" style={{ background: "rgba(244,154,168,0.12)", border: "1px solid #F49AA8", color: "#F49AA8" }}>Out of use{space.outOfUseReason ? `: ${space.outOfUseReason}` : ""}</div>}
      <div className="grid gap-4 items-start grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="rounded-lg border p-4 flex flex-col gap-3" style={{ ...card, minWidth: 0 }} aria-label="What is in it">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <h2 className="text-base font-bold text-white m-0">What is in it</h2>
            {items.length > 0 && (
              <span className="flex gap-1.5 flex-wrap">
                <button type="button" aria-pressed={!kind} onClick={() => setKind(null)} style={{ ...pill, background: !kind ? "#C9D2F0" : "#1A2466", color: !kind ? "#000C3B" : "#C9D2F0" }}>All {items.length}</button>
                {kindCounts(items).map(k => <button key={k.kind} type="button" aria-pressed={kind === k.kind} onClick={() => setKind(k.kind)} style={{ ...pill, background: kind === k.kind ? "#C9D2F0" : "#1A2466", color: kind === k.kind ? "#000C3B" : "#C9D2F0" }}>{k.label} {k.n}</button>)}
              </span>
            )}
          </div>
          <ItemTable items={shown} empty="Nothing in it." />
          {items.length > 0 && <p className="text-xs m-0" style={{ color: "#7F8BC2" }}>Each item has a QR label; scan it to open its page.</p>}
        </section>
        <div className="flex flex-col gap-4" style={{ minWidth: 0 }}>
          <section className="rounded-lg border p-4 flex flex-col gap-1" style={card} aria-label="Booking">
            <h2 className="text-base font-bold text-white m-0 mb-1">Booking</h2>
            {!b ? <p className="text-sm m-0" style={muted}>Not booked. <Link href={`/storage/bookings/new?space=${space.id}`} style={{ color: "#C9D2F0" }}>Book {space.code}</Link></p> : (<>
              <Row a="Booking" b={<Link href={`/storage/bookings/${b.id}`} style={{ color: "#C9D2F0" }}>{b.number}</Link>} />
              <Row a="Client" b={b.client ? <Link href={`/clients/${b.client.id}`} style={{ color: "#C9D2F0" }}>{b.client.name}</Link> : who} />
              {b.production && <Row a="Production" b={b.production.name} />}
              <Row a="Since" b={fmtDate(b.startDate)} />
              <Row a="Term" b={`${b.minWeeks} weeks min · then ${b.noticeWeeks} week${b.noticeWeeks === 1 ? "" : "s"}' notice`} />
              <Row a="Charge" b={`${gbp(now.weeklyRate * (1 - b.discountPct / 100))} a week`} />
              {dep?.needed && <Row a="Deposit" b={dep.cleared ? (dep.coversTo ? `Covers to ${fmtDate(dep.coversTo)}` : "Cleared") : "Not cleared yet"} />}
              <Row a="Then" b="Billed monthly in advance" />
              {b.endDate && <Row a="Ends" b={fmtDate(b.endDate)} />}
            </>)}
          </section>
          <section className="rounded-lg border p-4 flex flex-col gap-1" style={card} aria-label="In and out">
            <h2 className="text-base font-bold text-white m-0 mb-1">In and out</h2>
            {moves.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing yet.</p> : moves.map(m => (
              <Row key={m.id} a={`${fmtDate(m.date)} · ${(MOVE_LABEL[m.direction] ?? m.direction).toLowerCase()}`} b={`${m.items.length} item${m.items.length === 1 ? "" : "s"}${m.signedBy ? ` · signed by ${m.signedBy}` : m.createdBy?.name ? ` · ${m.createdBy.name}` : ""}`} />
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}
