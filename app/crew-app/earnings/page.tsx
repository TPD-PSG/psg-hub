"use client";

// Crew app (stage 3c, 7 Dec 2026): Earnings. Last month, this month and next: what they're booked for
// at their day rate, expenses claimed, and (crew) the next pay day with the shifts it covers. Then each
// job with its days and, for crew, the pay day. Self-bill invoices (crew) and invoicing against a PO
// (freelancers) come with stage 4b; until then these are booked figures, not what's been paid.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { crewUi } from "../CrewAppShell";
import CheckTimes from "../CheckTimes";
import MySelfBills from "../MySelfBills";
import MyPos from "../MyPos";
import TwsEarnings, { type TwsPay } from "../TwsEarnings";
import { tws } from "../WorkshopJobs";

type Job = { pickId: number; job: string; role: string; status: string; days: string[]; dayRate: number | null; amount: number | null; payDays: string[]; done: boolean };
type Data = {
  month: string; months: string[]; crew: boolean; type: string; booked: number; dayCount: number; noRate: number; expenses: number; expenseCount: number;
  next: { payDay: string; moved: boolean; shiftsFrom: string; shiftsTo: string; amount: number; days: number } | null; jobs: Job[];
};

const money = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const day = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const span = (d: string[]) => (d.length === 1 ? day(d[0]) : `${day(d[0])} to ${day(d[d.length - 1])}`);

export default function EarningsPage() {
  const [month, setMonth] = useState<string | null>(null);
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback((m: string | null) => {
    fetch(`/api/crew-app/earnings${m ? `?month=${m}` : ""}`).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setErr(j.error ?? "Couldn't load your earnings"); }).catch(() => setErr("Couldn't reach the Hub. Check your connection."));
  }, []);
  useEffect(() => load(month), [load, month]);
  // TWS stage part d: TWS work is paid by TWS, so its earnings sit behind a TWS/PSG switch
  const [co, setCo] = useState<"psg" | "tws">("psg");
  const [twsPay, setTwsPay] = useState<TwsPay[]>([]);
  useEffect(() => { fetch("/api/crew-app/tws-pay").then(r => (r.ok ? r.json() : null)).then(j => j && setTwsPay(j.bookings ?? [])).catch(() => null); }, []);

  if (err && !d) return <div role="alert" style={{ ...crewUi.card, color: "#b91c1c" }}>{err}</div>;
  if (!d) return <p style={crewUi.muted}>Loading your earnings…</p>;
  const tile = (label: string, value: string, line: string) => (
    <div style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
      <span style={{ fontSize: 13, ...crewUi.muted }}>{label}</span>
      <span style={{ fontSize: 26, fontWeight: 800 }}>{value}</span>
      <span style={{ fontSize: 13, ...crewUi.muted }}>{line}</span>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        <h1 style={{ fontSize: 24, margin: 0 }}>Earnings</h1>
        <p style={{ margin: "2px 0 0", ...crewUi.muted }}>{co === "tws" ? "TWS · you invoice TWS for workshop work" : d.crew ? "Crew · paid by self-billed invoice" : "Freelancer · you invoice us"}</p>
      </div>
      {twsPay.length > 0 && (
        <div role="tablist" aria-label="Company" style={{ display: "flex", gap: 8 }}>
          {(["psg", "tws"] as const).map(k => {
            const on = co === k, colour = k === "tws" ? tws.steel : crewUi.navy;
            return <button key={k} role="tab" aria-selected={on} onClick={() => setCo(k)} style={{ flex: 1, minHeight: 44, borderRadius: 8, border: `2px solid ${on ? colour : "#c9cdd4"}`, background: on ? colour : "#fff", color: on ? "#fff" : "#1a1d21", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>{k.toUpperCase()}</button>;
          })}
        </div>
      )}
      {co === "tws" ? <TwsEarnings bookings={twsPay} onChange={setTwsPay} /> : <>
      <div role="tablist" aria-label="Month" style={{ display: "flex", gap: 8 }}>
        {d.months.map(m => (
          <button key={m} role="tab" aria-selected={m === d.month} onClick={() => setMonth(m)} style={{ flex: 1, minHeight: 44, borderRadius: 8, border: `2px solid ${m === d.month ? crewUi.navy : "#c9cdd4"}`, background: m === d.month ? crewUi.navy : "#fff", color: m === d.month ? "#fff" : "#1a1d21", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>{monthName(m)}</button>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {tile(`Booked in ${monthName(d.month)}`, money(d.booked), `${d.dayCount} day${d.dayCount === 1 ? "" : "s"} at your ${d.crew ? "hourly" : "day"} rate`)}
        {tile("Expenses and mileage", money(d.expenses), d.expenseCount ? `${d.expenseCount} sent` : d.crew ? "paid with your pay" : "add to your invoice")}
      </div>
      {d.noRate > 0 && <p style={{ margin: 0, fontSize: 14, color: "#78350f" }}>{d.noRate === 1 ? "One job has" : `${d.noRate} jobs have`} no {d.crew ? "hourly" : "day"} rate set for you yet. The office will confirm it.</p>}

      {d.crew && d.next && (
        <section aria-label="Next pay day" style={{ ...crewUi.card, background: "#ecfdf5", borderColor: "#a7f3d0", display: "flex", flexDirection: "column", gap: 4 }}>
          <p style={{ ...crewUi.label, color: "#065f46" }}>Next pay day · {day(d.next.payDay)}{d.next.moved ? " (moved for the bank holiday)" : ""}</p>
          <p style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{d.next.days ? `${money(d.next.amount)} booked` : "Nothing booked in this run"}</p>
          <p style={{ margin: 0, fontSize: 14, color: "#3f434a" }}>We pay crew on the first and third Friday of each month. This run covers shifts from {day(d.next.shiftsFrom)} to {day(d.next.shiftsTo)}, once their times are confirmed.</p>
        </section>
      )}

      <CheckTimes showSent />

      {d.crew ? <MySelfBills /> : <MyPos />}

      <section aria-label="By job" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <p style={crewUi.label}>By job</p>
        {d.jobs.length === 0 ? <p style={{ ...crewUi.card, margin: 0, ...crewUi.muted }}>Nothing booked in {monthName(d.month)}.</p> : (
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            {d.jobs.map(j => (
              <li key={j.pickId} style={{ ...crewUi.card, display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <Link href={`/crew-app/shift/${j.pickId}`} style={{ fontWeight: 700, color: crewUi.navy }}>{j.job}</Link>
                  <span style={{ fontWeight: 700 }}>{j.amount != null ? money(j.amount) : "Rate to come"}</span>
                </div>
                <span style={{ fontSize: 14, color: "#3f434a" }}>{span(j.days)} · {j.days.length} day{j.days.length === 1 ? "" : "s"} · {j.role}</span>
                <span style={{ fontSize: 13, ...crewUi.muted }}>
                  {j.dayRate != null ? `${money(j.dayRate)} ${d.crew ? "an hour" : "a day"}` : ""}
                  {d.crew && j.payDays.length ? `${j.dayRate != null ? " · " : ""}pay day ${j.payDays.map(day).join(" and ")}` : ""}
                  {!d.crew && j.done ? `${j.dayRate != null ? " · " : ""}finished: send us your invoice` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p style={{ margin: 0, fontSize: 13, textAlign: "center", ...crewUi.muted }}>
        {d.crew ? "These are your booked hours at your hourly rate, less the unpaid break on longer shifts, with the overnight extra for hours between 23:00 and 08:00. Your self-billed invoice uses the times you actually worked, once they're confirmed. You don't need to send us an invoice."
          : "These are booked days at your day rate: a day covers up to 12 hours, 6 hours or less is a half day, and over 12 adds a half day. Invoice us against your purchase order once the job's done."}
      </p>
      </>}
    </div>
  );
}
