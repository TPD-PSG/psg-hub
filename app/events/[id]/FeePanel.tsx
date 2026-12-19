"use client";

// Events stage 1.3 (19 Dec 2026): the Overview's "Fee invoices" box (mock-up) — the event management fee, set
// per deal: a set fee over agreed payments, or a weekly fee invoiced every few weeks. Finance raises each one
// from Finance › Production Management. Once PSG manage the production, the PM fee shows too, as its own line.
import { useEffect, useState } from "react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { FEE_TYPES, splitEventFee, weeklyFeePayments, type FeeType } from "@/lib/eventsCore";
import { money, inputStyle } from "../eventUi";

type Inv = { id: number; number: string | null; status: string; paidAt: string | null } | null;
type Payment = { id?: number; label: string; amount: number; dueDate: string | null; invoicedAt?: string | null; paidAt?: string | null; invoice?: Inv };
type Fee = {
  feeType: FeeType | null; fee: number | null; feeWeekly: number | null; feeEvery: number | null; feeInAdvance: boolean; feeFrom: string | null; feeTo: string | null;
  canEdit: boolean; buildStart: string | null; derigEnd: string | null; stages: Payment[];
  pm: { fee: number | null; paid: number; toInvoice: number; payments: number } | null;
  warning?: { stage: "soon" | "week" | "build"; amount: number; text: string } | null; // stage 4.3
};

const day = (v: string | null | undefined) => (v ? v.slice(0, 10) : "");
const dm = (v: string | null) => (v ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" }) : "No date");
const today = () => new Date().toISOString().slice(0, 10);

/** Paid / Raised / Due / Not due, as on the mock-up. */
function payStatus(p: Payment): { text: string; tone?: "good" | "warn" | "bad" } {
  if (p.paidAt || p.invoice?.paidAt || p.invoice?.status === "paid") return { text: "Paid", tone: "good" };
  if (p.invoice || p.invoicedAt) return { text: p.invoice?.status === "draft" ? "Draft invoice" : "Raised", tone: "warn" };
  if (p.dueDate && day(p.dueDate) <= today()) return { text: "Due", tone: "bad" };
  return { text: "Not due" };
}

export default function FeePanel({ eventId }: { eventId: number }) {
  const [fee, setFee] = useState<Fee | null>(null);
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/event-records/${eventId}/fee`).then(r => (r.ok ? r.json() : null)).then(d => { if (live) setFee(d); }).catch(() => {});
    return () => { live = false; };
  }, [eventId]);
  if (!fee) return null;
  const n = fee.stages.length;
  const head = fee.feeType === "set" ? `Set fee${fee.fee != null ? ` ${money(fee.fee)}` : ""} · ${n} payment${n === 1 ? "" : "s"}`
    : fee.feeType === "weekly" ? `Weekly fee ${money(fee.feeWeekly)} a week · every ${fee.feeEvery ?? 2} weeks` : "Not set yet";
  return (
    <>
      <Panel title="Fee invoices">
        <p className="text-sm m-0 mb-2 font-semibold">{head}</p>
        {fee.warning && <p role="status" className="text-sm m-0 mb-2 p-2" style={{ border: `1px solid var(--nl-${fee.warning.stage === "soon" ? "warn" : "bad"})`, color: `var(--nl-${fee.warning.stage === "soon" ? "warn" : "bad"})` }}>{`${fee.warning.text}.`}<span className="block text-xs mt-1" style={{ color: "var(--nl-text-muted)" }}>A warning only. The events lead and Finance are told a week before the build and on the day.</span></p>}
        {n > 0 ? (
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr className="nl-caps text-left"><th className="py-1 font-normal">Payment</th><th className="py-1 font-normal">Due</th><th className="py-1 font-normal">Status</th></tr></thead>
            <tbody>
              {fee.stages.slice(0, all ? undefined : 6).map((p, i) => {
                const s = payStatus(p);
                return (
                  <tr key={p.id ?? i} style={{ borderTop: "1px solid var(--nl-border)" }}>
                    <td className="py-1.5 pr-2">{fee.feeType === "set" ? `${i + 1} of ${n} · ` : ""}{money(p.amount)}<div className="text-xs" style={{ color: "var(--nl-text-muted)" }}>{p.label}</div></td>
                    <td className="py-1.5 pr-2">{dm(p.dueDate)}</td>
                    <td className="py-1.5"><Chip tone={s.tone}>{s.text}</Chip></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
        {n > 6 && <button type="button" onClick={() => setAll(x => !x)} className="nl-focus text-sm mt-1" style={{ background: "none", border: 0, padding: 0, color: "var(--nl-accent)", cursor: "pointer" }}>{all ? "Show fewer" : `Show all ${n}`}</button>}
        {n === 0 && <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>Set the event management fee for this deal: a set fee over agreed payments, or a weekly fee.</p>}
        <p className="text-xs m-0 mt-2" style={{ color: "var(--nl-text-muted)" }}>Finance raise each one on its date, from Finance › Production Management.</p>
        {fee.canEdit && <div className="mt-3"><Button kind="outline" onClick={() => setEditing(true)}>{fee.feeType ? "Change the fee" : "Set the fee"}</Button></div>}

        {fee.pm && (
          <div className="mt-4 pt-3" style={{ borderTop: "1px solid var(--nl-border)" }}>
            <h3 className="nl-caps m-0 mb-1">PM fee</h3>
            <div className="flex gap-6 text-sm">
              <span>Fee <b>{fee.pm.fee != null ? money(fee.pm.fee) : "not set"}</b></span>
              <span>Paid <b>{money(fee.pm.paid)}</b></span>
              <span>To invoice <b>{money(fee.pm.toInvoice)}</b></span>
            </div>
            <p className="text-xs m-0 mt-1" style={{ color: "var(--nl-text-muted)" }}>Separate from the event management fee. Finance invoices it from Production Management.</p>
          </div>
        )}
      </Panel>
      {editing && <EditFee eventId={eventId} fee={fee} onClose={() => setEditing(false)} onSaved={f => { setFee(f); setEditing(false); }} />}
    </>
  );
}

function EditFee({ eventId, fee, onClose, onSaved }: { eventId: number; fee: Fee; onClose: () => void; onSaved: (f: Fee) => void }) {
  const [type, setType] = useState<FeeType>(fee.feeType ?? "set");
  const [total, setTotal] = useState(fee.fee != null ? String(fee.fee) : "");
  const [pays, setPays] = useState<Payment[]>(fee.feeType === "set" ? fee.stages : []);
  const [weekly, setWeekly] = useState(fee.feeWeekly != null ? String(fee.feeWeekly) : "");
  const [every, setEvery] = useState(String(fee.feeEvery ?? 2));
  const [advance, setAdvance] = useState(fee.feeInAdvance);
  const [from, setFrom] = useState(day(fee.feeFrom) || today());
  const [to, setTo] = useState(day(fee.feeTo) || day(fee.derigEnd));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = (p: Payment) => !!p.invoice;
  const set = (i: number, p: Partial<Payment>) => setPays(ps => ps.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const preview = type === "weekly" ? weeklyFeePayments(Number(weekly), Number(every), advance, from, to) : [];
  const sum = pays.reduce((a, p) => a + (Number(p.amount) || 0), 0);

  async function send(body: Record<string, unknown>) {
    setBusy(true); setError("");
    const r = await fetch(`/api/event-records/${eventId}/fee`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.error ?? "Couldn't save");
    onSaved(d);
  }
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (type === "set") void send({ feeType: "set", fee: total, stages: pays.map(p => ({ id: p.id, label: p.label, amount: p.amount, dueDate: day(p.dueDate) || null, invoicedAt: p.invoicedAt ?? null, paidAt: p.paidAt ?? null })) });
    else void send({ feeType: "weekly", feeWeekly: weekly, feeEvery: every, feeInAdvance: advance, feeFrom: from, feeTo: to });
  }
  const label = (t: string, el: React.ReactNode) => <label className="flex flex-col text-xs gap-1">{t}{el}</label>;

  return (
    <Modal title="Event management fee" onClose={onClose}>
      <form onSubmit={save} className="nl-scope flex flex-col gap-3">
        <div className="flex gap-2" role="radiogroup" aria-label="Kind of fee">
          {(Object.keys(FEE_TYPES) as FeeType[]).map(k => (
            <Button key={k} kind={type === k ? "primary" : "outline"} onClick={() => setType(k)} role="radio" aria-checked={type === k}>{FEE_TYPES[k]}</Button>
          ))}
        </div>
        {type === "set" ? (
          <>
            <div className="flex flex-wrap gap-2 items-end">
              {label("The fee in all (£)", <input style={{ ...inputStyle, width: 140 }} inputMode="decimal" value={total} onChange={e => setTotal(e.target.value)} />)}
              {Number(total) > 0 && pays.every(p => !locked(p)) && <Button kind="outline" onClick={() => setPays(splitEventFee(Number(total), today(), fee.buildStart))}>Split in two: booking and before build</Button>}
            </div>
            {pays.map((p, i) => (
              <fieldset key={i} className="flex flex-wrap gap-2 items-end m-0 p-0" style={{ border: 0 }} disabled={locked(p)}>
                {label(`Payment ${i + 1}`, <input style={{ ...inputStyle, width: 150 }} value={p.label} onChange={e => set(i, { label: e.target.value })} />)}
                {label("Amount (£)", <input style={{ ...inputStyle, width: 110 }} inputMode="decimal" value={p.amount} onChange={e => set(i, { amount: e.target.value as unknown as number })} />)}
                {label("Due", <input type="date" style={inputStyle} value={day(p.dueDate)} onChange={e => set(i, { dueDate: e.target.value })} />)}
                {locked(p) ? <span className="text-xs" style={{ color: "var(--nl-text-muted)" }}>On {p.invoice?.number ?? "a draft invoice"}</span>
                  : <Button kind="outline" onClick={() => setPays(ps => ps.filter((_, j) => j !== i))} aria-label={`Remove payment ${i + 1}`}>Remove</Button>}
              </fieldset>
            ))}
            <div className="flex items-center gap-3">
              <Button kind="outline" onClick={() => setPays(ps => [...ps, { label: ps.length ? "Balance" : "On booking", amount: 0, dueDate: null }])}>+ Add a payment</Button>
              {pays.length > 0 && <span className="text-sm" style={{ color: Number(total) && Math.abs(sum - Number(total)) > 0.5 ? "var(--nl-warn)" : "var(--nl-text-muted)" }}>Payments add up to {money(sum)}</span>}
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 items-end">
              {label("A week (£)", <input style={{ ...inputStyle, width: 110 }} inputMode="decimal" value={weekly} onChange={e => setWeekly(e.target.value)} />)}
              {label("Invoiced every", <select style={inputStyle} value={every} onChange={e => setEvery(e.target.value)}>{[1, 2, 3, 4, 6, 8].map(w => <option key={w} value={w}>{w === 1 ? "week" : `${w} weeks`}</option>)}</select>)}
              {label("Invoiced", <select style={inputStyle} value={advance ? "advance" : "worked"} onChange={e => setAdvance(e.target.value === "advance")}><option value="advance">In advance</option><option value="worked">For weeks worked</option></select>)}
            </div>
            <div className="flex flex-wrap gap-2 items-end">
              {label("From", <input type="date" style={inputStyle} value={from} onChange={e => setFrom(e.target.value)} />)}
              {label("To", <input type="date" style={inputStyle} value={to} onChange={e => setTo(e.target.value)} />)}
            </div>
            <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>
              {preview.length ? `${preview.length} invoice${preview.length === 1 ? "" : "s"}, ${money(preview.reduce((a, p) => a + p.amount, 0))} in all. The first: ${preview[0].label}, ${money(preview[0].amount)}, due ${dm(preview[0].dueDate)}.` : "Give the weekly fee and the weeks it runs to see the invoices."}
              {fee.stages.some(p => p.invoice) ? " Invoices already made stay as they are." : ""}
            </p>
          </>
        )}
        {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
        <div className="flex gap-2 justify-end">
          {fee.feeType && !fee.stages.some(p => p.invoice) && <Button kind="outline" onClick={() => void send({ feeType: null })} disabled={busy}>Clear the fee</Button>}
          <Button kind="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save the fee"}</Button>
        </div>
      </form>
    </Modal>
  );
}
