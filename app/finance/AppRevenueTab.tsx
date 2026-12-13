"use client";
// Finance › App revenue (13 Dec 2026): each PSG app's billed, paid and owed by month for the last six months, and
// its monthly recurring, from the apps themselves (the same feed as the PSG Apps space). Read-only: the apps'
// own billing is the record. Customer payouts will add a column here later (see lib/appsRevenueCore.ts).
import { useCallback, useEffect, useState } from "react";
import { fmtMoney, fmtMonthYear } from "@/lib/format";
import type { RevenueReport, RevenueMonth } from "@/lib/appsRevenueCore";
import { BUILDING_NOTE } from "@/lib/appsFeedCore";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const gbp = (p: number) => fmtMoney(p / 100);

function MonthTable({ months, label }: { months: RevenueMonth[]; label: string }) {
  return (
    <table className="w-full text-sm" aria-label={label}>
      <thead>
        <tr className="text-left text-[11px] uppercase tracking-wider" style={muted}>
          <th className="font-normal pb-1 pr-3">Month</th><th className="font-normal pb-1 pr-3 text-right">Billed</th><th className="font-normal pb-1 pr-3 text-right">Paid</th><th className="font-normal pb-1 pr-3 text-right">Owed</th><th className="font-normal pb-1 text-right">Failed</th>
        </tr>
      </thead>
      <tbody className="tabular-nums text-white">
        {months.map(m => (
          <tr key={m.month} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
            <td className="py-1 pr-3">{fmtMonthYear(m.month)}</td>
            <td className="py-1 pr-3 text-right">{gbp(m.billedPence)}</td>
            <td className="py-1 pr-3 text-right">{gbp(m.paidPence)}</td>
            <td className="py-1 pr-3 text-right">{gbp(m.owedPence)}</td>
            <td className="py-1 text-right" style={m.failedPence ? { color: "#FFB4A8" } : undefined}>{gbp(m.failedPence)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function AppRevenueTab() {
  const [res, setRes] = useState<RevenueReport | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (fresh = false) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/finance/app-revenue${fresh ? "?fresh=1" : ""}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (r.ok && Array.isArray(j.apps)) { setRes(j); setErr(""); } else setErr(j.error ?? "Couldn't load it");
    } catch { setErr("Couldn't load it"); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => {
    let live = true;
    fetch("/api/finance/app-revenue", { cache: "no-store" })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!live) return; if (r.ok && Array.isArray(j.apps)) { setRes(j); setErr(""); } else setErr(j.error ?? "Couldn't load it"); })
      .catch(() => { if (live) setErr("Couldn't load it"); });
    return () => { live = false; };
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm max-w-2xl m-0" style={muted}>What PSG&apos;s own apps (x-over, Stage Door, Stagecycle and Nightrun; Stagestruck once it&apos;s live) billed their customers and were paid, month by month, as each app reports it. Bills include VAT; recurring is monthly, before VAT. Read-only: each app&apos;s own billing is the record.</p>
        <button type="button" onClick={() => load(true)} disabled={busy} className="px-3 py-1.5 text-sm rounded-lg border text-white disabled:opacity-60" style={{ borderColor: "var(--psg-card-border)", background: "transparent" }}>{busy ? "Refreshing…" : "Refresh"}</button>
      </div>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {res && (
        <>
          <section className="rounded-xl border px-4 py-3" style={card} aria-label="All apps">
            <h3 className="text-base font-bold text-white m-0 mb-1">All apps</h3>
            <p className="text-sm m-0 mb-2 text-white">Recurring: {gbp(res.recurringPence)} / month{res.recurringPartial ? <span style={muted}> (not every app could say)</span> : null}</p>
            <MonthTable months={res.totals} label="All apps by month" />
          </section>
          <div className="grid gap-3 lg:grid-cols-2">
            {res.apps.map(a => (
              <section key={a.key} className="rounded-xl border px-4 py-3" style={{ ...card, borderTop: `4px solid ${a.colour}` }} aria-label={a.name}>
                <h3 className="text-base font-bold text-white m-0 mb-1">{a.name}</h3>
                {a.ok ? (
                  <>
                    <p className="text-sm m-0 mb-2 text-white">Recurring: {a.recurringPence === null ? <span style={muted}>not worked out</span> : `${gbp(a.recurringPence)} / month`}</p>
                    <MonthTable months={a.months} label={`${a.name} by month`} />
                    {a.note && <p className="text-[11px] m-0 mt-1" style={muted}>{a.note}</p>}
                  </>
                ) : a.building ? <p className="text-sm m-0" style={muted}>Being built. {BUILDING_NOTE}</p>
                  : <p className="text-sm m-0" style={muted}>Not connected: {a.reason}</p>}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
