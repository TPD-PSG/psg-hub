"use client";

// Storage, stage 2 (9 Dec 2026): one booking. The quote as the client sees it (and its PDF and link),
// where the booking is, and the next steps: send, confirm, items in, extend, notice, end, cancel.
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { isKind, KINDS, type SpaceRow } from "@/lib/storageCore";
import { CHARGE_LABEL, type ChargeState } from "@/lib/storageBillingCore";
import { ACTION_LABEL, actionsFor, BILL_TO, type BillTo, depositState, gbp, mustClearBy, quoteData, quoteLines, quoteMoney, STATUS_LABEL, type Rates } from "@/lib/storageBookingCore";
import { downloadStorageQuotePDF } from "@/lib/storageQuotePdf";
import BookingForm, { card, inp, muted, Row, send, type BookingRow, type Options } from "../BookingForm";
import { STATUS_TONE } from "../BookingsList";
import StorageTabs from "../../StorageTabs";
import BookingItems from "./BookingItems";
import BookingLogo from "./BookingLogo";
import { londonToday } from "@/lib/today";

type ChargeRow = { id: number; kind: string; description: string; amount: number; month: string; label: string; invoiceId: number | null; number: string | null; state: ChargeState };
const STATE_TONE: Record<ChargeState, string> = { finance: "#C9D2F0", invoiced: "#C9D2F0", paid: "#7FE0A8", overdue: "#FFB4A8", void: "#7F8BC2", recharged: "#C9D2F0" };

export default function BookingDetail({ initial, spaces, options }: { initial: { booking: BookingRow; rates: Rates; clashes: string[]; canEdit: boolean; charges?: ChargeRow[] }; spaces: SpaceRow[]; options: Options }) {
  const router = useRouter();
  const [b, setB] = useState(initial.booking);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [weeks, setWeeks] = useState("4");
  const [on, setOn] = useState(londonToday());
  const q = quoteData(b, initial.rates);
  const dep = depositState(b);
  const inv = b.depositInvoice;
  const invTotal = inv ? inv.netAmount + inv.vatAmount : 0;
  const m = quoteMoney(q);
  const link = b.quoteToken ? `${typeof window === "undefined" ? "" : window.location.origin}/storage-quote/${b.quoteToken}` : null;

  const act = async (action: string) => {
    const ask: Record<string, string> = {
      cancel: `Cancel ${b.number}? Its spaces are let go.`,
      end: `End ${b.number} on ${fmtDate(on)}? Its spaces are free after that.`,
      confirm: `Confirm ${b.number}? This holds ${b.spaces.map(s => s.space.code).join(", ")} for the client.`,
    };
    if (ask[action] && !(await confirmDialog(ask[action], { danger: action !== "confirm" }))) return;
    setBusy(true);
    try {
      const res = await send(`/api/storage/bookings/${b.id}/action`, "POST", { action, weeks: Number(weeks), date: on });
      if (!res) return;
      setB(res.booking);
      if (res.invoiceNote) await alertDialog(res.invoiceNote);
      if (action === "send") await alertDialog(res.emailed ? `Quote emailed to ${res.emailed}.` : "The quote link is ready below, but it wasn't emailed (no email address, or email isn't set up). Copy the link and send it yourself.");
      router.refresh();
    } finally { setBusy(false); }
  };

  const copy = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); await alertDialog("Link copied."); } catch { await alertDialog(link); }
  };

  // Stage 3: marking the deposit cleared is for admins, and only while it's waiting
  const actions = actionsFor(b.status).filter(a => a !== "depositCleared" || (initial.canEdit && dep.needed && !dep.cleared));
  const blockedLive = actions.includes("live") && !dep.cleared;
  // Confirmed and live bookings can be changed too (14 Dec 2026): their details only; the form locks the money
  const canEdit = ["pencil", "quote", "confirmed", "live", "ending"].includes(b.status);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">{b.number} <span className="text-base font-bold" style={{ color: STATUS_TONE[b.status] }}>{STATUS_LABEL[b.status]}</span></h1>
          <p className="text-sm m-0" style={muted}>{b.client?.name ?? b.contactName ?? "No client"}{b.forWhat ? ` · ${b.forWhat}` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void downloadStorageQuotePDF(q)} className="px-3 py-2 rounded text-sm font-bold" style={{ border: "1px solid #C9D2F0", color: "#C9D2F0" }}>↓ Quote PDF</button>
          {canEdit && <button type="button" onClick={() => setEditing(e => !e)} aria-pressed={editing} className="px-3 py-2 rounded text-sm font-bold" style={{ border: "1px solid #C9D2F0", color: "#C9D2F0" }}>{editing ? "Stop changing" : "Change"}</button>}
        </div>
      </div>
      <StorageTabs on="/storage/bookings" />

      {initial.clashes.length > 0 && !["ended", "cancelled"].includes(b.status) && (
        <div role="status" className="text-sm p-3 rounded" style={{ background: "rgba(242,196,107,0.12)", border: "1px solid #F2C46B", color: "#F2C46B" }}>
          Other bookings on these dates: {initial.clashes.join("; ")}.
        </div>
      )}
      {b.status === "quote" && b.acceptedAt && (
        <div role="status" className="text-sm p-3 rounded" style={{ background: "rgba(127,224,168,0.12)", border: "1px solid #7FE0A8", color: "#7FE0A8" }}>
          Accepted by {b.acceptedBy} on {fmtDateTime(b.acceptedAt)}. Confirm it to hold the space.
        </div>
      )}

      {dep.needed && ["confirmed", "live", "ending"].includes(b.status) && (dep.runsOutSoon || dep.runOut) && (
        <div role="status" className="text-sm p-3 rounded" style={{ background: "rgba(242,196,107,0.12)", border: "1px solid #F2C46B", color: "#F2C46B" }}>
          {dep.runOut ? "The deposit has been used up" : `The deposit runs out soon: ${dep.weeksLeft} week${dep.weeksLeft === 1 ? "" : "s"} left`} (it covers to {fmtDate(dep.coversTo)}). After that the weekly fee is billed monthly in the storage run.
        </div>
      )}
      {editing ? <BookingForm options={options} spaces={spaces} booking={b} /> : (
        <div className="grid gap-4 items-start" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
          <section className="rounded-lg border p-4 flex flex-col gap-1" style={card} aria-label="The quote">
            <h2 className="text-base font-bold text-white m-0 mb-1">The quote</h2>
            {b.spaces.map(s => <Row key={s.spaceId} a={`${s.space.code} · ${isKind(s.space.kind) ? KINDS[s.space.kind].short : s.space.kind}${s.space.stackedOnId ? " (top)" : ""}`} b={`${gbp(s.weeklyRate)} a week`} />)}
            {m.discount > 0 && <Row a={`Long-term discount ${b.discountPct}%`} b={`−${gbp(m.discount)} a week`} />}
            {quoteLines(q, m).map(([a, v]) => <Row key={a} a={a} b={v} />)}
          </section>

          <section className="rounded-lg border p-4 flex flex-col gap-1" style={card} aria-label="Booking">
            <h2 className="text-base font-bold text-white m-0 mb-1">Booking</h2>
            {b.billTo !== "client" && <Row a="Who pays" b={BILL_TO[b.billTo as BillTo] ?? b.billTo} />}
            <Row a="Client" b={b.client ? <Link href={`/clients/${b.client.id}`} style={{ color: "#C9D2F0" }}>{b.client.name}</Link> : b.contactName ?? "—"} />
            {b.opportunity && <Row a="Won deal" b={b.opportunity.title} />}
            {b.production && <Row a="Production" b={<Link href={`/productions/${b.production.id}`} style={{ color: "#C9D2F0" }}>{b.production.name}</Link>} />}
            {(b.contactEmail || b.client?.billingEmail) && <Row a="Quote goes to" b={b.contactEmail ?? b.client?.billingEmail} />}
            {b.quoteSentAt && <Row a="Quote sent" b={fmtDateTime(b.quoteSentAt)} />}
            {b.confirmedAt && <Row a="Confirmed" b={fmtDateTime(b.confirmedAt)} />}
            {b.liveAt && <Row a="Items went in" b={fmtDateTime(b.liveAt)} />}
            {b.noticeGivenAt && <Row a="Notice given" b={fmtDate(b.noticeGivenAt)} />}
            {b.endDate && <Row a={b.status === "ended" ? "Ended" : "Ends"} b={fmtDate(b.endDate)} />}
            <Row a="Made by" b={`${b.createdBy?.name ?? "—"}, ${fmtDate(b.createdAt)}`} />
            {b.notes && <p className="text-sm m-0 mt-2 whitespace-pre-wrap" style={muted}>{b.notes}</p>}
            {link && (
              <div className="flex flex-col gap-1 mt-3">
                <span className="text-xs font-semibold" style={muted}>Client&apos;s quote link</span>
                <div className="flex gap-2"><input readOnly value={link} style={{ ...inp, fontSize: 12 }} aria-label="Client's quote link" onFocus={e => e.target.select()} /><button type="button" onClick={() => void copy()} className="px-3 rounded text-xs font-bold" style={{ border: "1px solid #C9D2F0", color: "#C9D2F0" }}>Copy</button></div>
              </div>
            )}
          </section>

          <BookingLogo b={b} onChange={x => setB(p => ({ ...p, ...x }))} />

          {["confirmed", "live", "ending", "ended"].includes(b.status) && (
            <section className="rounded-lg border p-4 flex flex-col gap-1" style={card} aria-label="Deposit">
              <h2 className="text-base font-bold text-white m-0 mb-1">Deposit</h2>
              {!dep.needed ? <p className="text-sm m-0" style={muted}>No deposit on this booking: items can go in when it starts.</p> : (<>
                <Row a="Status" b={<span style={{ color: dep.cleared ? "#7FE0A8" : "#F2C46B" }}>{dep.cleared ? `Cleared ${fmtDate(dep.clearedAt)}` : "Not cleared yet"}</span>} />
                {b.depositClearedBy && <Row a="Cleared by" b={b.depositClearedBy} />}
                {!dep.cleared && <Row a="Must clear by" b={fmtDate(mustClearBy(new Date(b.startDate)).toISOString())} />}
                <Row a="Weeks used" b={`${dep.weeksUsed} of ${b.depositWeeks}`} />
                <Row a="Weeks left" b={<span style={{ color: dep.runsOutSoon || dep.runOut ? "#F2C46B" : undefined }}>{dep.weeksLeft}</span>} />
                {dep.coversTo && <Row a="Covers to" b={fmtDate(dep.coversTo)} />}
              </>)}
              {inv ? (<>
                <Row a="Invoice" b={<Link href="/finance" style={{ color: "#C9D2F0" }}>{inv.number ?? "Draft in Finance"}</Link>} />
                <Row a="Invoice status" b={`${inv.voidedAt ? "Void" : inv.status.charAt(0).toUpperCase() + inv.status.slice(1)} · ${gbp(Math.round(inv.paidAmount * 100) / 100)} of ${gbp(Math.round(invTotal * 100) / 100)} paid`} />
              </>) : dep.needed && <p className="text-xs m-0 mt-1" style={muted}>No deposit invoice: it was confirmed before deposits went to Finance, or it came to £0.</p>}
            </section>
          )}

          {["live", "ending", "ended"].includes(b.status) && (
            <section className="rounded-lg border p-4 flex flex-col gap-1" style={card} aria-label="Billing">
              <div className="flex justify-between items-center gap-2 mb-1"><h2 className="text-base font-bold text-white m-0">Billing</h2><Link href="/storage/billing" className="text-xs font-bold" style={{ color: "#C9D2F0" }}>Billing run →</Link></div>
              {b.billTo === "rentals" ? <p className="text-sm m-0" style={muted}>Our own use: never charged.</p>
                : !initial.charges?.length ? <p className="text-sm m-0" style={muted}>Nothing billed in a run yet. {b.billTo === "tws" ? "TWS is recharged in the monthly run." : "Once the deposit has been used, the weekly fee is billed in the monthly run."}</p>
                : initial.charges.map(c => (
                  <div key={c.id} className="flex justify-between gap-3 py-1 text-sm" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                    <span style={{ minWidth: 0 }}><span style={muted}>{c.label} · </span>{c.description}</span>
                    <span className="text-right whitespace-nowrap"><strong className="text-white">{gbp(c.amount)}</strong><br /><span className="text-xs font-bold" style={{ color: STATE_TONE[c.state] }}>{CHARGE_LABEL[c.state]}{c.number ? ` · ${c.number}` : ""}</span></span>
                  </div>
                ))}
            </section>
          )}

          <section className="rounded-lg border p-4 flex flex-col gap-2" style={card} aria-label="Next steps">
            <h2 className="text-base font-bold text-white m-0 mb-1">Next steps</h2>
            {actions.length === 0 && <p className="text-sm m-0" style={muted}>Nothing more to do: this booking has {b.status === "ended" ? "ended" : "been cancelled"}.</p>}
            {actions.includes("extend") && (
              <label className="flex flex-col gap-1 text-xs font-semibold" style={muted}>Weeks to add to the minimum term<input inputMode="numeric" value={weeks} onChange={e => setWeeks(e.target.value)} style={inp} /></label>
            )}
            {(actions.includes("notice") || actions.includes("end") || actions.includes("depositCleared")) && (
              <label className="flex flex-col gap-1 text-xs font-semibold" style={muted}>{actions.includes("notice") ? "Notice given on / ended on" : actions.includes("end") ? "Ended on" : "Deposit cleared on"}<input type="date" value={on} onChange={e => setOn(e.target.value)} style={inp} /></label>
            )}
            {actions.map((a, i) => (
              <button key={a} type="button" disabled={busy || (a === "live" && blockedLive)} title={a === "live" && blockedLive ? "Items can't go in until the deposit has cleared" : undefined} onClick={() => void act(a)} className="px-3 py-2 rounded text-sm font-bold text-left disabled:opacity-50"
                style={i === 0 ? { backgroundColor: "#C9D2F0", color: "#000C3B" } : a === "cancel" || a === "end" ? { border: "1px solid #F49AA8", color: "#F49AA8" } : { border: "1px solid #C9D2F0", color: "#C9D2F0" }}>
                {a === "send" && b.quoteSentAt ? "Send the quote again" : ACTION_LABEL[a]}
              </button>
            ))}
            {b.status === "confirmed" && <p className="text-xs m-0" style={muted}>{blockedLive ? "Items can't go in until the deposit has cleared. It clears when Finance records the invoice as paid." : "The deposit has cleared: check the items in when they arrive (the first one makes it live)."}</p>}
            {b.status === "live" && <p className="text-xs m-0" style={muted}>When the client gives notice it ends after {b.noticeWeeks} week{b.noticeWeeks === 1 ? "" : "s"}, but never before the minimum term.</p>}
          </section>

          {["confirmed", "live", "ending", "ended"].includes(b.status) && <BookingItems key={b.status} bookingId={b.id} number={b.number} />}
        </div>
      )}
    </div>
  );
}
