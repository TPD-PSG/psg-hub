"use client";

// Storage, stage 2 (9 Dec 2026): a new storage booking, or changing one while it's a pencil or a quote.
// Client (or a won deal), the space(s), dates and charges; the summary on the right works out the
// weekly fee, the minimum term, the deposit and when it must clear, as the quote will show them.
import SearchSelect from "@/components/SearchSelect";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { alertDialog } from "@/components/Dialogs";
import { isKind, KINDS, type SpaceRow } from "@/lib/storageCore";
import { BILL_TO, cardRate, gbp, money, quoteLines, tierDiscount, type QuoteData, type Rates } from "@/lib/storageBookingCore";
import { downloadStorageQuotePDF } from "@/lib/storageQuotePdf";
import { londonToday } from "@/lib/today";

export type Options = {
  clients: { id: number; name: string; billingEmail: string | null }[];
  deals: { id: number; title: string; clientId: number | null }[];
  productions: { id: number; name: string }[];
  rates: Rates;
};
export type BookingRow = {
  id: number; number: string; status: string; clientId: number | null; opportunityId: number | null; productionId: number | null;
  contactName: string | null; contactEmail: string | null; forWhat: string | null; startDate: string; minWeeks: number; discountPct: number;
  depositWeeks: number; noticeWeeks: number; staffRate: number; unloadStaff: number; unloadHours: number; loadOutStaff: number; loadOutHours: number;
  notes: string | null; quoteSentAt: string | null; acceptedAt: string | null; acceptedBy: string | null; confirmedAt: string | null; liveAt: string | null;
  noticeGivenAt: string | null; endDate: string | null; createdAt: string; quoteToken?: string | null;
  depositClearedAt: string | null; depositClearedBy: string | null; depositWarnedAt: string | null; billTo: string;
  depositInvoice: { id: number; number: string | null; status: string; netAmount: number; vatAmount: number; paidAmount: number; paidAt: string | null; dueDate: string | null; voidedAt: string | null } | null;
  client: { id: number; name: string; billingEmail: string | null } | null; opportunity: { id: number; title: string } | null;
  production: { id: number; name: string; logoUrl?: string | null } | null; logoAt?: string | null; logoName?: string | null; createdBy: { id: number; name: string } | null;
  spaces: { spaceId: number; weeklyRate: number; space: { id: number; code: string; kind: string; stackedOnId: number | null } }[];
};

export const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
export const muted = { color: "var(--psg-muted)" };
export const inp: React.CSSProperties = { width: "100%", padding: "8px 10px", border: "1px solid var(--psg-card-border)", borderRadius: 6, fontSize: 14, color: "#fff", backgroundColor: "rgba(255,255,255,0.04)", boxSizing: "border-box", minWidth: 0 };
export const lbl = "flex flex-col gap-1 text-xs font-semibold";
const kindLabel = (k: string) => (isKind(k) ? KINDS[k].short : k);

export async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
  const json = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok) { await alertDialog(json.error ?? "That didn't save. Try again."); return null; }
  return json;
}

const todayIso = () => londonToday();

export default function BookingForm({ options, spaces, booking, presetSpace, presetDeal }: {
  options: Options; spaces: SpaceRow[]; booking?: BookingRow; presetSpace?: number; presetDeal?: number;
}) {
  const router = useRouter();
  // Confirmed, live or ending (14 Dec 2026): the details can still change, but dates, spaces and charges are fixed
  const locked = !!booking && !["pencil", "quote"].includes(booking.status);
  const r = options.rates;
  const deal0 = presetDeal ? options.deals.find(d => d.id === presetDeal) : undefined;
  const [f, setF] = useState(() => ({
    billTo: booking?.billTo ?? "client",
    clientId: String(booking?.clientId ?? deal0?.clientId ?? ""),
    opportunityId: String(booking?.opportunityId ?? deal0?.id ?? ""),
    productionId: String(booking?.productionId ?? ""),
    contactName: booking?.contactName ?? "", contactEmail: booking?.contactEmail ?? "", forWhat: booking?.forWhat ?? "",
    startDate: booking ? booking.startDate.slice(0, 10) : todayIso(),
    minWeeks: String(booking?.minWeeks ?? r.minWeeks), depositWeeks: String(booking?.depositWeeks ?? r.depositWeeks), noticeWeeks: String(booking?.noticeWeeks ?? r.noticeWeeks),
    discountPct: booking ? String(booking.discountPct) : "", staffRate: String(booking?.staffRate ?? r.staffRate),
    unloadStaff: String(booking?.unloadStaff ?? 2), unloadHours: String(booking?.unloadHours ?? r.minCallHours),
    loadOutStaff: String(booking?.loadOutStaff ?? 2), loadOutHours: String(booking?.loadOutHours ?? r.minCallHours), notes: booking?.notes ?? "",
  }));
  // Spaces on the booking, each with its weekly rate (the rate card's, or typed for inside spaces)
  const [picked, setPicked] = useState<Record<number, string>>(() => {
    if (booking) return Object.fromEntries(booking.spaces.map(s => [s.spaceId, String(s.weeklyRate)]));
    const s = presetSpace ? spaces.find(x => x.id === presetSpace) : undefined;
    return s ? { [s.id]: String(cardRate(s.kind, r) ?? "") } : {};
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF(p => ({ ...p, [k]: e.target.value }));
  const n = (v: string) => (v.trim() === "" ? 0 : Number(v) || 0);

  const bookable = spaces.filter(s => !s.planned && !s.outOfUse);
  const autoDiscount = tierDiscount(n(f.minWeeks), r.tiers);
  const discount = f.discountPct.trim() === "" ? autoDiscount : n(f.discountPct);
  const m = useMemo(() => money({
    rates: Object.values(picked).map(n), discountPct: discount, minWeeks: n(f.minWeeks), depositWeeks: f.billTo === "client" ? n(f.depositWeeks) : 0, staffRate: n(f.staffRate),
    minCallHours: r.minCallHours, unloadStaff: n(f.unloadStaff), unloadHours: n(f.unloadHours), loadOutStaff: n(f.loadOutStaff), loadOutHours: n(f.loadOutHours),
  }), [picked, discount, f, r.minCallHours]);
  const lines = f.startDate ? quoteLines({ startDate: f.startDate, minWeeks: n(f.minWeeks) || 1, depositWeeks: f.billTo === "client" ? n(f.depositWeeks) : 0, noticeWeeks: n(f.noticeWeeks), discountPct: discount }, m) : [];
  const client = options.clients.find(c => String(c.id) === f.clientId);
  const deals = options.deals.filter(d => !f.clientId || d.clientId === Number(f.clientId));

  // The quote as it stands in the form, as a PDF (10 Dec 2026): before saving it's marked as a draft
  const [pdfBusy, setPdfBusy] = useState(false);
  async function quotePdf() {
    const chosen = Object.entries(picked).map(([id, rate]) => ({ s: spaces.find(x => x.id === Number(id)), rate: n(rate) }));
    if (!chosen.length || !f.startDate) { await alertDialog("Pick a space and a start date first."); return; }
    const q: QuoteData = {
      number: booking?.number ?? "DRAFT", status: booking && booking.status !== "pencil" ? booking.status : "quote", client: client?.name ?? (f.contactName.trim() || null), forWhat: f.forWhat.trim() || null,
      startDate: new Date(`${f.startDate}T00:00:00Z`).toISOString(), minWeeks: n(f.minWeeks) || 1, discountPct: discount,
      depositWeeks: f.billTo === "client" ? n(f.depositWeeks) : 0, noticeWeeks: n(f.noticeWeeks), staffRate: n(f.staffRate), minCallHours: r.minCallHours,
      unloadStaff: n(f.unloadStaff), unloadHours: n(f.unloadHours), loadOutStaff: n(f.loadOutStaff), loadOutHours: n(f.loadOutHours), terms: r.terms,
      acceptedAt: booking?.acceptedAt ?? null, acceptedBy: booking?.acceptedBy ?? null, quoteSentAt: booking?.quoteSentAt ?? null,
      spaces: chosen.map(({ s, rate }) => ({ code: s?.code ?? "", kind: s?.kind ?? "", weeklyRate: rate, top: !!s?.stackedOnId })), canAccept: false,
    };
    setPdfBusy(true);
    try { await downloadStorageQuotePDF(q); } finally { setPdfBusy(false); }
  }

  const toggle = (s: SpaceRow) => setPicked(p => {
    const next = { ...p };
    if (s.id in next) delete next[s.id]; else next[s.id] = String(cardRate(s.kind, r) ?? "");
    return next;
  });

  const body = () => locked ? {
    productionId: f.productionId || null, contactName: f.contactName, contactEmail: f.contactEmail, forWhat: f.forWhat, notes: f.notes,
  } : ({
    billTo: f.billTo,
    clientId: f.clientId || null, opportunityId: f.opportunityId || null, productionId: f.productionId || null,
    contactName: f.contactName, contactEmail: f.contactEmail, forWhat: f.forWhat, startDate: f.startDate, minWeeks: f.minWeeks,
    depositWeeks: f.depositWeeks, noticeWeeks: f.noticeWeeks, discountPct: String(discount), staffRate: f.staffRate,
    unloadStaff: f.unloadStaff || "0", unloadHours: f.unloadHours || "0", loadOutStaff: f.loadOutStaff || "0", loadOutHours: f.loadOutHours || "0", notes: f.notes,
    spaces: Object.entries(picked).map(([spaceId, rate]) => ({ spaceId: Number(spaceId), weeklyRate: rate })),
  });


  const save = async (then: "pencil" | "send" | "confirm") => {
    if (!locked && Object.values(picked).some(v => v.trim() === "")) { await alertDialog("Give a weekly rate for each inside space."); return; }
    setBusy(true);
    try {
      const saved = booking ? await send(`/api/storage/bookings/${booking.id}`, "PATCH", body()) : await send("/api/storage/bookings", "POST", body());
      if (!saved) return;
      const id = saved.booking.id as number;
      if (then !== "pencil") {
        const done = await send(`/api/storage/bookings/${id}/action`, "POST", { action: then });
        if (done && then === "send" && !done.emailed) await alertDialog("The quote is ready, but it wasn't emailed (no email address, or email isn't set up here). Copy its link from the booking and send it yourself.");
      }
      router.push(`/storage/bookings/${id}`);
      router.refresh();
    } finally { setBusy(false); }
  };

  return (
    <div className="grid gap-4 items-start" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
      <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Client and space">
        <h2 className="text-base font-bold text-white m-0">Client</h2>
        {locked && <p className="text-xs m-0 p-2" style={{ background: "#13205E", borderLeft: "3px solid #F2C46B", color: "#F2C46B" }}>This booking is {booking!.status === "confirmed" ? "confirmed" : "live"}: you can change the production, contact, what&apos;s going in and notes. Who pays, the client, spaces, dates and charges are fixed. Use Extend for a longer term, or cancel and book again.</p>}
        <fieldset disabled={locked} className="contents" style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "contents" }}>
        <label className={lbl} style={muted}>Who pays
          <select value={f.billTo} onChange={set("billTo")} style={inp}>
            {Object.entries(BILL_TO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {f.billTo !== "client" && <p className="text-xs m-0" style={muted}>{f.billTo === "tws" ? "No deposit. Each month's run recharges TWS at the internal rate (Storage › Rates), not an invoice." : "No deposit and no charge: it shows as our own use."}</p>}
        <label className={lbl} style={muted}>Client
          <SearchSelect value={String(f.clientId ?? "")} style={inp} placeholder="Type a client's name" noneLabel="Not on the client list" options={options.clients.map(c => ({ value: String(c.id), label: c.name }))} onChange={v => setF(p => ({ ...p, clientId: v, opportunityId: "" }))} />
        </label>
        <label className={lbl} style={muted}>From a won deal (optional)
          <select value={f.opportunityId} onChange={e => { const d = options.deals.find(x => String(x.id) === e.target.value); setF(p => ({ ...p, opportunityId: e.target.value, clientId: d?.clientId ? String(d.clientId) : p.clientId })); }} style={inp}>
            <option value="">None</option>
            {deals.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}
          </select>
        </label>
        </fieldset>
        <label className={lbl} style={muted}>Production (optional)
          <select value={f.productionId} onChange={set("productionId")} style={inp}>
            <option value="">None</option>
            {options.productions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className={lbl} style={muted}>Contact name<input value={f.contactName} onChange={set("contactName")} style={inp} maxLength={120} /></label>
          <label className={lbl} style={muted}>Quote goes to<input type="email" value={f.contactEmail} onChange={set("contactEmail")} style={inp} placeholder={client?.billingEmail ?? "email"} maxLength={200} /></label>
        </div>
        <label className={lbl} style={muted}>What&apos;s going in<input value={f.forWhat} onChange={set("forWhat")} style={inp} placeholder="e.g. set, soft goods and boxed props" maxLength={300} /></label>

        <fieldset disabled={locked} className="contents" style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "contents" }}>
        <h2 className="text-base font-bold text-white m-0 mt-2">Space</h2>
        <div className="flex flex-col gap-1.5" role="group" aria-label="Spaces on the booking">
          {bookable.length === 0 && <p className="text-sm m-0" style={muted}>No spaces on the map yet. Add them on the site map first.</p>}
          {bookable.map(s => {
            const on = s.id in picked;
            const busyNote = s.booking && !booking?.spaces.some(x => x.spaceId === s.id) ? `${s.booking.state} · ${s.booking.number}` : null;
            return (
              <div key={s.id} className="flex items-center gap-2 text-sm">
                <label className="flex items-center gap-2 flex-1 min-w-0" style={{ color: "#fff" }}>
                  <input type="checkbox" checked={on} onChange={() => toggle(s)} style={{ width: 16, height: 16 }} />
                  <strong>{s.code}</strong><span style={muted}>{kindLabel(s.kind)}{s.stackedOnId ? " · top of a stack" : ""}</span>
                  {busyNote && <span className="text-xs" style={{ color: "#F2C46B" }}>{busyNote}</span>}
                </label>
                {on && <input aria-label={`${s.code} weekly rate`} inputMode="decimal" value={picked[s.id]} onChange={e => setPicked(p => ({ ...p, [s.id]: e.target.value }))} style={{ ...inp, width: 90 }} placeholder="£ / week" />}
              </div>
            );
          })}
        </div>
        </fieldset>
      </section>

      <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Dates and charges">
        <fieldset disabled={locked} className="contents" style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "contents" }}>
        <h2 className="text-base font-bold text-white m-0">Dates and charges</h2>
        <div className="grid grid-cols-2 gap-2">
          <label className={lbl} style={muted}>Goes in<input type="date" value={f.startDate} onChange={set("startDate")} style={inp} /></label>
          <label className={lbl} style={muted}>Minimum term (weeks)<input inputMode="numeric" value={f.minWeeks} onChange={set("minWeeks")} style={inp} /></label>
          {f.billTo === "client" && <label className={lbl} style={muted}>Deposit: weeks upfront<input inputMode="numeric" value={f.depositWeeks} onChange={set("depositWeeks")} style={inp} placeholder="usually 8 to 12" /></label>}
          <label className={lbl} style={muted}>Notice after the term (weeks)<input inputMode="numeric" value={f.noticeWeeks} onChange={set("noticeWeeks")} style={inp} /></label>
          <label className={lbl} style={muted}>Long-term discount %<input inputMode="decimal" value={f.discountPct} onChange={set("discountPct")} style={inp} placeholder={`${autoDiscount} (from the rates)`} /></label>
          <label className={lbl} style={muted}>Staff rate (£ an hour)<input inputMode="decimal" value={f.staffRate} onChange={set("staffRate")} style={inp} /></label>
        </div>
        <span className="text-[11px] font-semibold uppercase tracking-wider mt-1" style={muted}>Loading and unloading staff</span>
        <div className="grid gap-2 text-xs" style={{ gridTemplateColumns: "1.4fr 1fr 1fr", ...muted }}>
          <span /><span>Staff</span><span>Hours</span>
          <span className="text-sm text-white self-center">Unloading in</span>
          <input aria-label="Unloading in staff" inputMode="numeric" value={f.unloadStaff} onChange={set("unloadStaff")} style={inp} />
          <input aria-label="Unloading in hours" inputMode="decimal" value={f.unloadHours} onChange={set("unloadHours")} style={inp} />
          <span className="text-sm text-white self-center">Loading out (estimate)</span>
          <input aria-label="Loading out staff" inputMode="numeric" value={f.loadOutStaff} onChange={set("loadOutStaff")} style={inp} />
          <input aria-label="Loading out hours" inputMode="decimal" value={f.loadOutHours} onChange={set("loadOutHours")} style={inp} />
        </div>
        <span className="text-xs" style={muted}>{gbp(n(f.staffRate))} an hour per person, {r.minCallHours}-hour minimum call. Loading out is charged at actual hours later.</span>
        </fieldset>
        <label className={lbl} style={muted}>Notes (ours only, not on the quote)<textarea value={f.notes} onChange={set("notes")} rows={3} style={inp} maxLength={2000} /></label>
      </section>

      <section className="rounded-lg border p-4 flex flex-col gap-2" style={card} aria-label="Summary">
        <h2 className="text-base font-bold text-white m-0">Summary</h2>
        <Row a="Client" b={client?.name ?? (f.contactName || "Not chosen")} />
        <Row a="Space" b={Object.keys(picked).length ? Object.keys(picked).map(id => { const s = spaces.find(x => x.id === Number(id)); return s ? `${s.code} · ${kindLabel(s.kind)}` : ""; }).join(", ") : "None picked"} />
        {lines.map(([a, b]) => <Row key={a} a={a} b={b} />)}
        <div className="flex flex-col gap-2 mt-3">
          <button type="button" disabled={pdfBusy} onClick={() => void quotePdf()} className="px-3 py-2 rounded text-sm font-bold disabled:opacity-50" style={{ border: "1px solid #C9D2F0", color: "#C9D2F0" }}>{pdfBusy ? "Making the PDF…" : `↓ Quote PDF${booking ? "" : " (draft)"}`}</button>
          {booking ? (
            <button type="button" disabled={busy} onClick={() => void save("pencil")} className="px-3 py-2 rounded text-sm font-bold disabled:opacity-50" style={{ backgroundColor: "#C9D2F0", color: "#000C3B" }}>Save changes</button>
          ) : (<>
            <button type="button" disabled={busy} onClick={() => void save("send")} className="px-3 py-2 rounded text-sm font-bold disabled:opacity-50" style={{ backgroundColor: "#C9D2F0", color: "#000C3B" }}>Send quote to client</button>
            <button type="button" disabled={busy} onClick={() => void save("confirm")} className="px-3 py-2 rounded text-sm font-bold disabled:opacity-50" style={{ border: "1px solid #C9D2F0", color: "#C9D2F0" }}>Confirm without quote</button>
            <button type="button" disabled={busy} onClick={() => void save("pencil")} className="px-3 py-2 rounded text-sm font-bold disabled:opacity-50" style={{ border: "1px solid #C9D2F0", color: "#C9D2F0" }}>Save as pencil</button>
          </>)}
        </div>
        <p className="text-xs m-0 mt-2 p-2" style={{ background: "#13205E", borderLeft: "3px solid #C9D2F0", color: "#C9D2F0" }}>
          A pencil or a quote doesn&apos;t hold the space. Confirming holds it; items can&apos;t go in until the deposit has cleared.
        </p>
      </section>
    </div>
  );
}

export function Row({ a, b }: { a: string; b: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-t py-1.5 text-sm" style={{ borderColor: "#22307A" }}>
      <span style={muted}>{a}</span><strong className="text-white text-right">{b}</strong>
    </div>
  );
}
