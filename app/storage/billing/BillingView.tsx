"use client";

// Storage, stage 5 (10 Dec 2026): the billing run, as on the mock-up. Pick the month; see each booking's
// weekly fees (after the deposit) and loading staff, the checks to look at first, the deposits, and the
// last runs. Send to Finance makes one draft invoice per client and the TWS recharge.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { gbp, type DepositState } from "@/lib/storageBookingCore";
import { CHARGE_LABEL, CHECK_LABEL, runCsv, type BookingPlan, type ChargeState, type Check, type PlannedCharge } from "@/lib/storageBillingCore";
import { card, inp, muted } from "../bookings/BookingForm";
import { btn, btnMain, pill } from "../items/ui";

type Run = { id: number; month: string; label: string; sentAt: string; by: string | null; charges: { id: number; kind: string; party: string; net: number; invoiceId: number | null; number: string | null; state: ChargeState }[] };
type Data = {
  month: string; label: string; rows: BookingPlan[]; charges: PlannedCharge[]; checks: number; canSend: boolean;
  deposits: { bookingId: number; number: string; party: string; spaces: string; startDate: string; depositWeeks: number; state: DepositState }[];
  totals: { invoices: number; net: number; weekly: number; staff: number; recharge: number }; runs: Run[];
};

const TONE = {
  good: { background: "#123B2C", color: "#7FE0A8" }, warn: { background: "#2A2410", color: "#F2C46B" },
  bad: { background: "#3A1820", color: "#FFB4A8" }, info: { background: "#1A2466", color: "#C9D2F0" },
};
const CHECK_TONE: Record<Check, keyof typeof TONE> = { deposit: "warn", part: "warn", early: "warn", noParty: "bad", overdue: "bad" };
const STATE_TONE: Record<ChargeState, keyof typeof TONE> = { finance: "info", invoiced: "info", paid: "good", overdue: "bad", void: "info", recharged: "info" };
const Badge = ({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) => <span style={{ ...pill, ...TONE[tone], whiteSpace: "nowrap" }}>{children}</span>;
const Tile = ({ k, v, sub }: { k: string; v: string; sub: string }) => (
  <section className="rounded-lg border p-4 flex flex-col gap-1" style={card}>
    <span className="text-xs font-bold" style={{ letterSpacing: "0.2em", color: "#7F8BC2" }}>{k}</span>
    <strong className="text-2xl text-white">{v}</strong>
    <span className="text-xs" style={muted}>{sub}</span>
  </section>
);
const r2 = (n: number) => Math.round(n * 100) / 100;

export default function BillingView() {
  const [month, setMonth] = useState("");
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback((m: string) => {
    fetch(`/api/storage/billing${m ? `?month=${m}` : ""}`).then(r => (r.ok ? r.json() : Promise.reject())).then((j: Data) => { setD(j); setMonth(j.month); setFailed(false); }).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(""); }, [load]);

  if (failed) return <p className="text-sm" style={muted}>The billing run couldn&apos;t be loaded. Storage is for PSG staff with the Storage area.</p>;
  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;

  const csv = () => {
    const url = URL.createObjectURL(new Blob([runCsv(d.charges)], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `storage-run-${d.month}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const sendIt = async () => {
    const inv = d.charges.filter(c => c.kind === "invoice"), rech = d.charges.filter(c => c.kind === "recharge");
    const what = [inv.length ? `${inv.length} draft invoice${inv.length === 1 ? "" : "s"} (${gbp(r2(inv.reduce((t, c) => t + c.net, 0)))} + VAT)` : null, rech.length ? `the TWS recharge (${gbp(rech[0].net)})` : null].filter(Boolean).join(" and ");
    if (!(await confirmDialog(`Send ${d.label}'s run to Finance? That makes ${what}.${d.checks ? ` There ${d.checks === 1 ? "is 1 check" : `are ${d.checks} checks`} to look at first.` : ""}`, { confirmLabel: "Send to Finance" }))) return;
    setBusy(true);
    try {
      const r = await fetch("/api/storage/billing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ month: d.month }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { await alertDialog(j.error ?? "That didn't go through. Try again."); return; }
      setD(j);
      await alertDialog(`Sent. Finance has ${j.sent.invoices} invoice${j.sent.invoices === 1 ? "" : "s"} to raise${j.sent.recharges ? " and the TWS recharge" : ""}.`);
    } finally { setBusy(false); }
  };
  const nInvoice = d.charges.filter(c => c.kind === "invoice").length;
  const covered = (p: BookingPlan) => p.coveredTo && !p.lines.some(l => l.kind === "weeks") && new Date(p.coveredTo) >= new Date(`${d.month}-28T00:00:00Z`);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">Billing run · {d.label}</h1>
          <p className="text-sm m-0" style={muted}>Weekly fees billed monthly in advance once deposits run out, plus loading staff</p>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          <label className="sr-only" htmlFor="run-month">Month</label>
          <input id="run-month" type="month" value={month} onChange={e => { setMonth(e.target.value); if (e.target.value) load(e.target.value); }} style={{ ...inp, width: 170 }} />
          {d.charges.length > 0 && <button type="button" onClick={csv} style={btn}>Download CSV</button>}
          {d.canSend && <button type="button" disabled={busy || !d.charges.length} onClick={() => void sendIt()} style={{ ...btnMain, opacity: busy || !d.charges.length ? 0.5 : 1 }}>{busy ? "Sending…" : "Send to Finance"}</button>}
        </div>
      </div>

      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <Tile k="TO BILL" v={gbp(r2(d.totals.net))} sub={`${nInvoice} client${nInvoice === 1 ? "" : "s"}${d.totals.recharge ? " + TWS recharge" : ""}`} />
        <Tile k="WEEKLY FEES" v={gbp(r2(d.totals.weekly))} sub="after deposits used" />
        <Tile k="LOADING STAFF" v={gbp(r2(d.totals.staff))} sub="from moves in and out" />
        <Tile k="CHECKS" v={String(d.checks)} sub={d.checks ? "to look at first" : "nothing to look at"} />
      </div>

      <section className="rounded-lg border p-4 flex flex-col gap-2" style={card} aria-label={`Charges for ${d.label}`}>
        <h2 className="text-base font-bold text-white m-0">Charges for {d.label}</h2>
        {d.rows.length === 0 ? <p className="text-sm m-0" style={muted}>No bookings to bill.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 760 }}>
              <thead><tr className="text-xs text-left" style={{ color: "#7F8BC2" }}>{["Client", "Booking and space", "Weekly fees", "Loading staff", "Total", "Check"].map(h => <th key={h} className="font-bold pb-2 pr-3">{h}</th>)}</tr></thead>
              <tbody>
                {d.rows.map(p => {
                  const total = r2(p.weeksAmount + p.staffAmount);
                  return (
                    <tr key={p.bookingId} style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                      <td className="py-2 pr-3">{p.party || <span style={muted}>No client</span>}</td>
                      <td className="py-2 pr-3"><Link href={`/storage/bookings/${p.bookingId}`} style={{ color: "#C9D2F0" }}>{p.number}</Link> · {p.spaces}</td>
                      <td className="py-2 pr-3">{p.billTo === "rentals" ? "Internal" : p.weeksAmount ? `${gbp(p.weeksAmount)} (${p.weeks} wk${p.weeks === 1 ? "" : "s"})` : covered(p) ? "Covered by deposit" : "—"}</td>
                      <td className="py-2 pr-3">{p.staffText ?? "—"}</td>
                      <td className="py-2 pr-3 font-bold text-white">{p.billTo === "rentals" ? "—" : total ? gbp(total) : "—"}</td>
                      <td className="py-2"><span className="flex flex-wrap gap-1">
                        {p.checks.map(c => <Badge key={c} tone={CHECK_TONE[c]}>{CHECK_LABEL[c]}</Badge>)}
                        {p.billTo === "tws" && <Badge tone="info">Recharge to TWS</Badge>}
                        {p.billTo === "rentals" && <Badge tone="info">Own use, no charge</Badge>}
                        {p.billTo === "client" && !p.checks.length && (total ? <Badge tone="good">Matches booking</Badge> : covered(p) ? <Badge tone="good">Deposit to {fmtDate(p.coveredTo)}</Badge> : null)}
                      </span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {d.charges.length > 0 && (
          <details className="text-sm mt-1">
            <summary className="cursor-pointer font-bold" style={{ color: "#C9D2F0" }}>What goes to Finance ({d.charges.length})</summary>
            <ul className="list-none m-0 p-0 mt-2 flex flex-col gap-3">
              {d.charges.map(c => (
                <li key={c.key}>
                  <strong className="text-white">{c.party}</strong> <span style={muted}>· {c.kind === "invoice" ? `invoice, ${gbp(c.net)} + VAT` : `recharge, ${gbp(c.net)}`}</span>
                  <ul className="m-0 mt-1 pl-5" style={muted}>{c.lines.map((l, i) => <li key={i}>{l.description} · {gbp(l.amount)}</li>)}</ul>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="rounded-lg border p-4 flex flex-col gap-2" style={card} aria-label="Deposits">
        <h2 className="text-base font-bold text-white m-0">Deposits: weeks paid upfront</h2>
        <p className="text-xs m-0" style={muted}>Paid upfront and cleared before the start date. The deposit pays the weekly fee until it runs out; then the weekly fee goes into the run. Deposits are invoiced when a booking is confirmed, not here.</p>
        {d.deposits.length === 0 ? <p className="text-sm m-0" style={muted}>No deposits on bookings now.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 640 }}>
              <thead><tr className="text-xs text-left" style={{ color: "#7F8BC2" }}>{["Client", "Booking", "Deposit", "Used", "Stage", "What happens next"].map(h => <th key={h} className="font-bold pb-2 pr-3">{h}</th>)}</tr></thead>
              <tbody>
                {d.deposits.map(x => {
                  const s = x.state;
                  const tone: keyof typeof TONE = !s.cleared ? "warn" : s.runOut ? "info" : "good";
                  return (
                    <tr key={x.bookingId} style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                      <td className="py-2 pr-3">{x.party}</td>
                      <td className="py-2 pr-3"><Link href={`/storage/bookings/${x.bookingId}`} style={{ color: "#C9D2F0" }}>{x.number}</Link> · {x.spaces}</td>
                      <td className="py-2 pr-3">{x.depositWeeks} wks</td>
                      <td className="py-2 pr-3" style={{ minWidth: 90 }}>
                        <span aria-hidden="true" style={{ display: "block", height: 8, background: `linear-gradient(90deg, #7FE0A8 ${(s.weeksUsed / x.depositWeeks) * 100}%, #22307A 0)` }} />
                        <span className="text-xs" style={muted}>{s.weeksUsed} of {x.depositWeeks}</span>
                      </td>
                      <td className="py-2 pr-3"><Badge tone={tone}>{!s.cleared ? "Not cleared" : s.runOut ? "Used up" : "Paying weekly fees"}</Badge></td>
                      <td className="py-2">{!s.cleared ? `Must clear before ${fmtDate(x.startDate)} or items can't go in` : s.runOut ? "Now billed in the run" : s.coversTo ? `Runs out ${fmtDate(s.coversTo)}, then billed monthly` : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-4 items-start" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <section className="rounded-lg border p-4 flex flex-col gap-2" style={card} aria-label="What Send to Finance does">
          <h2 className="text-base font-bold text-white m-0">What Send to Finance does</h2>
          <ol className="m-0 pl-5 text-sm flex flex-col gap-1">
            <li>Each client gets one draft invoice in Finance, with a line for each booking&apos;s weeks and loading staff</li>
            <li>Finance issues them and they go into the Sage export as usual</li>
            <li>TWS use becomes a recharge between our companies, not an invoice; PSG Rentals is never charged</li>
            <li>Paid and overdue come back here and on each booking</li>
            <li>Weeks covered by a deposit are never billed again; the run bills the weeks after it runs out</li>
            <li>Billed in advance: every week that starts by the end of the month, due on the 1st</li>
            <li>Leaving early: the client still pays the whole minimum term</li>
            <li>Voiding one of these invoices in Finance puts its weeks back in the next run</li>
          </ol>
        </section>
        <section className="rounded-lg border p-4 flex flex-col gap-1" style={card} aria-label="Last runs">
          <h2 className="text-base font-bold text-white m-0 mb-1">Last runs</h2>
          {d.runs.length === 0 ? <p className="text-sm m-0" style={muted}>None sent yet.</p> : d.runs.map(r => {
            const inv = r.charges.filter(c => c.kind === "invoice");
            const paid = inv.filter(c => c.state === "paid").length;
            const late = inv.filter(c => c.state === "overdue");
            return (
              <details key={r.id} className="text-sm py-1" style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                <summary className="cursor-pointer flex justify-between gap-3"><span style={muted}>{r.label}</span><strong className="text-white text-right">Sent {fmtDate(r.sentAt)} · {inv.length} invoice{inv.length === 1 ? "" : "s"} · {paid === inv.length && inv.length ? "all paid" : `${paid} paid`}{late.length ? ` · ${late.length} overdue` : ""}</strong></summary>
                <ul className="list-none m-0 p-0 mt-1 flex flex-col gap-1">
                  {r.charges.map(c => <li key={c.id} className="flex justify-between gap-2"><span>{c.party}{c.number ? ` · ${c.number}` : ""}</span><span className="flex gap-2 items-center">{gbp(c.net)} <Badge tone={STATE_TONE[c.state]}>{CHARGE_LABEL[c.state]}</Badge></span></li>)}
                </ul>
              </details>
            );
          })}
        </section>
      </div>
    </div>
  );
}
