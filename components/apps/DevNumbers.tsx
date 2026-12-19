"use client";

// Apps development stage 7 (15 Dec 2026): the app's Numbers tab. Customers and revenue each month (typed in; apps
// with a live feed show their own customers too), costs a month (stage 6), the weeks spent on the app from the dev
// schedule, and its build weeks charged to the company that owns it through Inter-company charges.
import { useState } from "react";
import Link from "next/link";
import { Pencil, Plus } from "lucide-react";
import { CUSTOMER_WORDS, NUMBER_FIELDS, customerWords, monthShort, monthsAround, pounds, revenueMonthly, type AppRevenueView, type DevAppView, type NumberRowView, type NumbersView } from "@/lib/devAppsCore";
import { Panel, SidePanel, Tile, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, inputCls, inputStyle, muted, bad } from "@/components/apps/AppsUi";

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block text-sm"><span className="text-white font-semibold">{label}</span><div className="mt-1">{children}</div></label>
);
const n = (v: number | null) => (v == null ? "—" : v.toLocaleString("en-GB"));

export function NumbersTab({ app, initial, costsMonthly, costsMissing, revenue, canManage, base }: {
  app: DevAppView; initial: NumbersView; costsMonthly: number; costsMissing: number; revenue: AppRevenueView; canManage: boolean; base: string;
}) {
  const [v, setV] = useState(initial);
  const [editing, setEditing] = useState<NumberRowView | null>(null);
  const latest = v.rows[0] ?? null;
  const live = v.live && v.live.ok ? v.live : null;
  const rev = revenueMonthly(revenue);
  const words = customerWords(app.key);
  const months = monthsAround(v.thisMonth, 11, 0).reverse();
  const shown = months.filter(m => m === v.thisMonth || v.rows.some(r => r.month === m));
  const maxWeeks = Math.max(4, ...v.weeks.months.map(m => m.planned + m.pencilled));
  const blank = (month: string): NumberRowView => ({ month, signups: null, activeUsers: null, paying: null, cancellations: null, revenue: null, note: null });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Tile label={live && app.key in CUSTOMER_WORDS ? words.paying : "Paying customers"} value={live ? live.paying : n(latest?.paying ?? null)} sub={live ? "live from the app" : latest?.paying != null ? monthShort(latest.month) : "not typed in yet"} />
        <Tile label="Revenue a month" value={rev == null ? "—" : pounds(rev)} sub={revenue.source === "feed" ? "from the app (Square)" : revenue.source === "sage" ? "from Sage" : "set on Launch and money"} />
        <Tile label="Costs a month" value={pounds(costsMonthly)} sub={costsMissing ? `${costsMissing} subscription${costsMissing === 1 ? "" : "s"} with no cost yet` : "from Software & subscriptions"} />
        <Tile label="Build weeks so far" value={v.weeks.toDate} sub={v.weeks.ahead ? `${v.weeks.ahead} more planned` : v.weeks.first ? "none planned ahead" : "none on the dev schedule yet"} />
      </div>

      {v.live && (
        <Panel title="Live from the app" note={v.live.ok ? undefined : `Couldn't reach the app just now: ${v.live.reason}`}>
          {live && (
            <dl className="grid gap-x-6 gap-y-2 grid-cols-2 sm:grid-cols-4 m-0 text-sm">
              {[[words.paying, live.paying], [words.trial, live.trial], [words.total, live.total], [words.newThisMonth, live.newThisMonth], ...live.counts.map(c => [c.label, c.value] as [string, number])].map(([k, val]) => (
                <div key={String(k)}><dt style={muted}>{k}</dt><dd className="m-0 text-white font-bold text-lg">{Number(val).toLocaleString("en-GB")}</dd></div>
              ))}
            </dl>
          )}
        </Panel>
      )}

      {live && live.onSite != null && (
        <Panel title="On site now">
          <p className="m-0 flex items-baseline gap-3"><span className="text-white font-bold text-3xl tabular-nums">{live.onSite.toLocaleString("en-GB")}</span><span className="text-sm" style={muted}>{live.onSite === 1 ? "person" : "people"} signed in across every site right now (demo accounts left out)</span></p>
        </Panel>
      )}

      {v.mailingList && (
        <Panel title="PSG mailing list">
          <p className="m-0 flex items-baseline gap-3"><span className="text-white font-bold text-3xl tabular-nums">{v.mailingList.onList.toLocaleString("en-GB")}</span><span className="text-sm" style={muted}>{v.mailingList.onList === 1 ? "person gets" : "people get"} {v.mailingList.brand} news on the PSG list · {v.mailingList.joined30.toLocaleString("en-GB")} new in the last 30 days</span></p>
        </Panel>
      )}

      <Panel title="Each month" note={v.rows.length ? undefined : "Nothing typed in yet. Add this month's sign-ups, active users, paying customers, cancellations and revenue."}
        right={canManage ? <button type="button" className={btnGhost} style={btnGhostStyle} onClick={() => setEditing(v.rows.find(r => r.month === v.thisMonth) ?? blank(v.thisMonth))}><Plus size={14} aria-hidden /> Add numbers</button> : undefined}>
        {(v.rows.length > 0) && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase tracking-wider" style={muted}>
                <th className="py-1.5 pr-3">Month</th>{NUMBER_FIELDS.map(f => <th key={f.key} className="py-1.5 pr-3 text-right">{f.label}</th>)}<th className="py-1.5 pr-3 text-right">Revenue</th><th className="py-1.5"><span className="sr-only">Edit</span></th>
              </tr></thead>
              <tbody>
                {shown.map(m => {
                  const r = v.rows.find(x => x.month === m);
                  return (
                    <tr key={m} className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="py-2 pr-3 text-white font-semibold whitespace-nowrap">{monthShort(m)}{r?.note && <span className="block text-xs font-normal" style={muted}>{r.note}</span>}</td>
                      {NUMBER_FIELDS.map(f => <td key={f.key} className="py-2 pr-3 text-right text-white">{n(r?.[f.key] ?? null)}</td>)}
                      <td className="py-2 pr-3 text-right text-white whitespace-nowrap">{r?.revenue == null ? "—" : pounds(r.revenue)}</td>
                      <td className="py-2 text-right">{canManage && <button type="button" className="text-xs underline" style={muted} onClick={() => setEditing(r ?? blank(m))} aria-label={`Edit the numbers for ${monthShort(m)}`}><Pencil size={12} aria-hidden className="inline" /> Edit</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <Panel title="Weeks spent" right={<Link href={`${base}/apps/schedule`} className="text-sm font-bold no-underline" style={{ color: "#C9D2F0" }}>Dev schedule →</Link>}
          note={v.weeks.first ? undefined : "No weeks on the dev schedule for this app yet."}>
          <p className="text-sm m-0 mb-2" style={muted}>Planned weeks on the dev schedule{v.weeks.first ? `, since the week of ${new Date(`${v.weeks.first}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}` : ""}: <strong className="text-white">{v.weeks.toDate}</strong> so far, <strong className="text-white">{v.weeks.ahead}</strong> to come{v.weeks.pencilled ? `, ${v.weeks.pencilled} pencilled` : ""}.</p>
          <ul className="m-0 p-0 list-none space-y-1.5" aria-label="Weeks a month">
            {v.weeks.months.map(m => (
              <li key={m.month} className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2 text-sm">
                <span style={m.month === v.thisMonth ? { color: "#fff", fontWeight: 700 } : muted}>{monthShort(m.month)}</span>
                <span className="flex h-3 rounded overflow-hidden" style={{ background: "var(--psg-dark-bg)" }} aria-hidden>
                  <span style={{ width: `${(m.planned / maxWeeks) * 100}%`, background: app.colour ?? "#5B7BE0" }} />
                  <span style={{ width: `${(m.pencilled / maxWeeks) * 100}%`, background: `repeating-linear-gradient(45deg, ${app.colour ?? "#5B7BE0"}66 0 4px, transparent 4px 8px)` }} />
                </span>
                <span className="text-right text-white">{m.planned}{m.pencilled ? <span style={muted}> +{m.pencilled}</span> : null}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs mt-2 m-0" style={muted}>Solid = planned. Striped = pencilled, which isn&apos;t charged.</p>
        </Panel>

        <Panel title="Build time charged" note={v.recharge.length ? undefined : app.company && !/production solutions group/i.test(app.company)
          ? `${app.company} owns this app. To charge it the build weeks, Finance adds a "Build weeks" rule under Finance › Inter-company › Rules.`
          : "PSG owns this app, so its build weeks aren't charged on."}>
          {v.recharge.map(r => (
            <div key={r.ruleId} className="text-sm border-t py-2" style={{ borderColor: "var(--psg-card-border)" }}>
              <p className="m-0 text-white font-semibold">{r.name}: PSG charges {r.company}</p>
              {r.rate == null ? (
                <p className="m-0" style={bad}>No weekly rate yet, so nothing is charged. Finance sets it under Finance › Inter-company › Rules.</p>
              ) : (
                <p className="m-0" style={muted}>{pounds(r.rate)} a build week + VAT {r.vatRate}%. {monthShort(r.month)}: {r.weeks} build week{r.weeks === 1 ? "" : "s"} = <strong className="text-white">{pounds(r.net ?? 0)}</strong> before VAT.</p>
              )}
              <Link href={`/intercompany?month=${r.month}${r.partner === "TWS" ? "" : `&with=${r.partner}`}`} className="text-sm font-bold no-underline" style={{ color: "#C9D2F0" }}>Open {monthShort(r.month)} in Inter-company charges →</Link>
            </div>
          ))}
        </Panel>
      </div>

      {editing && <NumbersForm app={app} row={editing} thisMonth={v.thisMonth} onClose={() => setEditing(null)} onSaved={next => { setV(x => ({ ...next, live: x.live })); setEditing(null); }} />}
    </div>
  );
}

function NumbersForm({ app, row, thisMonth, onClose, onSaved }: { app: DevAppView; row: NumberRowView; thisMonth: string; onClose: () => void; onSaved: (v: NumbersView) => void }) {
  const s = (x: number | null) => (x == null ? "" : String(x));
  const [f, setF] = useState({ month: row.month, signups: s(row.signups), activeUsers: s(row.activeUsers), paying: s(row.paying), cancellations: s(row.cancellations), revenue: s(row.revenue), note: row.note ?? "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const res = await fetch(`/api/apps/dev/${app.key}/numbers`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(f) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : "Couldn't save");
      onSaved(json as NumbersView);
    } catch (e2) { setErr(e2 instanceof Error ? e2.message : "Couldn't save"); }
    finally { setBusy(false); }
  }
  return (
    <SidePanel title={`${app.name}: numbers`} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <Field label="Month">
          <select className={inputCls} style={inputStyle} value={f.month} onChange={set("month")}>
            {monthsAround(thisMonth, 23, 0).reverse().map(m => <option key={m} value={m}>{monthShort(m)}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {NUMBER_FIELDS.map(x => <Field key={x.key} label={x.label}><input className={inputCls} style={inputStyle} inputMode="numeric" value={f[x.key]} onChange={set(x.key)} /></Field>)}
        </div>
        <Field label="Revenue, before VAT (£)"><input className={inputCls} style={inputStyle} inputMode="decimal" value={f.revenue} onChange={set("revenue")} /></Field>
        <Field label="Note (optional)"><input className={inputCls} style={inputStyle} value={f.note} maxLength={300} onChange={set("note")} /></Field>
        <p className="text-xs m-0" style={muted}>Leave a box empty if you don&apos;t know it. Clearing every box removes the month.</p>
        {err && <p role="alert" className="text-sm m-0" style={bad}>{err}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} style={btnGhostStyle} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnSolid} style={btnSolidStyle} disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </SidePanel>
  );
}
