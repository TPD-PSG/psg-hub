"use client";

// The Apps space (13 Dec 2026): PSG's own software at a glance. The four totals, every app's inbox as one
// list, a card per app, and each app's money (recurring, this month, six months of billed vs paid). An app
// that isn't connected shows why and the rest carry on. Everything from the apps is shown as plain text;
// links only ever go to that app's own site (checked in lib/appsFeedCore.ts).
import { useState } from "react";
import { ExternalLink, Plus, RefreshCw } from "lucide-react";
import { fmtMoney, fmtMonthYear, fmtTime } from "@/lib/format";
import NewAccountDialog from "./NewAccountDialog";
import { APPS, KIND_LABEL, ageText, barScale, type AppResult, type AppsOverview, type Overview } from "@/lib/appsFeedCore";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const gbp = (pence: number, whole = false) => fmtMoney(pence / 100, { whole });
const shortMonth = (ym: string) => fmtMonthYear(ym).slice(0, 3);

function Tile({ label, value, sub }: { label: string; value: string | number; sub: string }) {
  return (
    <section className="rounded-xl border px-4 py-3" style={card} aria-label={label}>
      <div className="text-[11px] uppercase tracking-wider" style={muted}>{label}</div>
      <div className="text-2xl font-semibold tabular-nums text-white mt-1">{value}</div>
      <div className="text-xs" style={muted}>{sub}</div>
    </section>
  );
}

function Panel({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <section className="rounded-xl border px-4 py-3" style={card} aria-label={title}>
      <h2 className="text-base font-bold text-white m-0 mb-1">{title}</h2>
      {note && <p className="text-xs m-0 mb-2" style={muted}>{note}</p>}
      {children}
    </section>
  );
}

const Dot = ({ colour }: { colour: string }) => <span aria-hidden className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ background: colour }} />;

function OpenLink({ href, label }: { href: string; label: string }) {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold no-underline" style={{ color: "#C9D2F0" }} aria-label={label}>
      Open <ExternalLink size={12} aria-hidden />
    </a>
  );
}

/** The space's header band: the title and the four apps' colours. */
function Header({ onRefresh, busy, at }: { onRefresh: () => void; busy: boolean; at: string | null }) {
  return (
    <header className="rounded-xl border overflow-hidden" style={card}>
      <div className="flex h-1.5" aria-hidden>{APPS.map(a => <span key={a.key} className="flex-1" style={{ background: a.colour }} />)}</div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">PSG Apps</h1>
          <p className="text-sm m-0 mt-1" style={muted}>PSG&apos;s software at a glance: support, requests and billing from each app.</p>
          <div className="flex flex-wrap gap-3 mt-2">
            {APPS.map(a => <span key={a.key} className="inline-flex items-center gap-1.5 text-xs font-semibold text-white"><Dot colour={a.colour} />{a.name}</span>)}
          </div>
        </div>
        <div className="text-right">
          <button type="button" onClick={onRefresh} disabled={busy} className="inline-flex items-center gap-2 px-3 py-2 text-sm font-semibold rounded-lg border text-white disabled:opacity-60" style={{ borderColor: "var(--psg-card-border)", background: "transparent", cursor: busy ? "wait" : "pointer" }}>
            <RefreshCw size={14} aria-hidden className={busy ? "animate-spin" : undefined} /> {busy ? "Refreshing…" : "Refresh"}
          </button>
          {at && <div className="text-[11px] mt-1" style={muted}>Updated {fmtTime(at)}</div>}
        </div>
      </div>
    </header>
  );
}

function AppCard({ r, onNewAccount }: { r: AppResult; onNewAccount?: () => void }) {
  return (
    <section className="rounded-xl border px-4 py-3 flex flex-col gap-2" style={{ ...card, borderTop: `4px solid ${r.colour}` }} aria-label={r.name}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-white m-0 flex items-center gap-2"><Dot colour={r.colour} />{r.name}</h2>
        {r.ok && <OpenLink href={r.data.adminUrl} label={`Open ${r.name} admin`} />}
      </div>
      {r.ok ? (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 m-0 text-sm">
          {r.data.counts.map(c => (
            <div key={c.key} className="contents">
              <dt style={muted}>{c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>{c.label}</a> : c.label}</dt>
              <dd className="m-0 text-right tabular-nums text-white font-semibold">{c.value}</dd>
            </div>
          ))}
          <div className="contents"><dt style={muted}>Paying customers</dt><dd className="m-0 text-right tabular-nums text-white font-semibold">{r.data.customers.paying}</dd></div>
          <div className="contents"><dt style={muted}>On trial</dt><dd className="m-0 text-right tabular-nums text-white font-semibold">{r.data.customers.trial}</dd></div>
        </dl>
      ) : (
        <div>
          <span className="text-xs font-bold px-2.5 py-0.5" style={{ background: "#3A1820", color: "#FFB4A8" }}>Not connected</span>
          <p className="text-xs m-0 mt-2" style={muted}>{r.reason}</p>
        </div>
      )}
      {onNewAccount && (
        <div className="mt-auto pt-1">
          <button type="button" onClick={onNewAccount} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border text-white" style={{ borderColor: "var(--psg-card-border)", background: "transparent", cursor: "pointer" }} aria-label={`New account in ${r.name}`}>
            <Plus size={13} aria-hidden /> New account
          </button>
        </div>
      )}
    </section>
  );
}

function Bars({ d, colour }: { d: Overview; colour: string }) {
  const bars = barScale(d.money.months);
  if (!bars.length) return <p className="text-xs m-0" style={muted}>No months yet.</p>;
  return (
    <div>
      <div className="flex items-end gap-2 h-28" role="img" aria-label={`Billed and paid, last ${bars.length} months: ${d.money.months.map(m => `${fmtMonthYear(m.month)} billed ${gbp(m.billedPence, true)}, paid ${gbp(m.paidPence, true)}`).join("; ")}`}>
        {bars.map(b => (
          <div key={b.month} className="flex-1 flex items-end justify-center gap-0.5 h-full">
            <span className="w-1/3 rounded-t-sm" style={{ height: `${b.billed}%`, background: colour, opacity: 0.45 }} />
            <span className="w-1/3 rounded-t-sm" style={{ height: `${b.paid}%`, background: colour }} />
          </div>
        ))}
      </div>
      <div className="flex gap-2 mt-1">{bars.map(b => <span key={b.month} className="flex-1 text-center text-[11px]" style={muted}>{shortMonth(b.month)}</span>)}</div>
      <div className="flex gap-3 mt-1 text-[11px]" style={muted}>
        <span className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5" style={{ background: colour, opacity: 0.45 }} />Billed</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block w-2.5 h-2.5" style={{ background: colour }} />Paid</span>
      </div>
    </div>
  );
}

function Money({ apps }: { apps: AppResult[] }) {
  const ok = apps.filter((r): r is Extract<AppResult, { ok: true }> => r.ok);
  if (!ok.length) return null;
  return (
    <Panel title="Money" note="Recurring is monthly, before VAT. This month's bills include VAT.">
      <div className="space-y-4 mt-2">
        {ok.map(r => {
          const m = r.data.money, t = m.thisMonth;
          return (
            <div key={r.key} className="grid gap-4 lg:grid-cols-[1fr_minmax(0,18rem)] border-t pt-3" style={{ borderColor: "var(--psg-card-border)" }}>
              <div>
                <h3 className="text-sm font-bold text-white m-0 mb-2 flex items-center gap-2"><Dot colour={r.colour} />{r.name}</h3>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wider" style={muted}>
                      <th className="font-normal pb-1">Recurring</th><th className="font-normal pb-1 text-right">Billed</th><th className="font-normal pb-1 text-right">Paid</th><th className="font-normal pb-1 text-right">Owed</th><th className="font-normal pb-1 text-right">Failed</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums text-white">
                    <tr>
                      <td>{m.recurringPence === null ? <span style={muted}>Not worked out</span> : `${gbp(m.recurringPence)} / month`}</td>
                      <td className="text-right">{gbp(t.billedPence)}</td>
                      <td className="text-right">{gbp(t.paidPence)}</td>
                      <td className="text-right">{gbp(t.owedPence)}</td>
                      <td className="text-right" style={t.failedPence ? { color: "#FFB4A8" } : undefined}>{gbp(t.failedPence)}</td>
                    </tr>
                  </tbody>
                </table>
                <p className="text-[11px] m-0 mt-1" style={muted}>Billed, paid, owed and failed: this month.</p>
                {m.note && <p className="text-[11px] m-0 mt-1" style={muted}>{m.note}</p>}
              </div>
              <Bars d={r.data} colour={r.colour} />
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export default function AppsView({ initial, canCreate = false }: { initial: AppsOverview | null; canCreate?: boolean }) {
  const [data, setData] = useState<AppsOverview | null>(initial);
  const [newIn, setNewIn] = useState<AppResult | null>(null); // the app whose New account form is open
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initial ? null : "Couldn't load the apps. Press Refresh to try again.");

  async function refresh() {
    setBusy(true);
    try {
      const res = await fetch("/api/apps/overview?fresh=1", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || !Array.isArray(json.apps)) throw new Error(json?.error ?? "Couldn't load the apps");
      setData(json as AppsOverview);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the apps");
    } finally {
      setBusy(false);
    }
  }

  // Ages are counted from when the Hub asked, so the server and the browser draw the same words
  const now = new Date(data?.generatedAt ?? 0);
  const t = data?.totals;
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <Header onRefresh={refresh} busy={busy} at={data?.generatedAt ?? null} />
      {error && <p className="text-sm m-0" style={{ color: "#FFB4A8" }} role="alert">{error}</p>}
      {data && t && (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Tile label="Monthly recurring" value={gbp(t.recurringPence, true)} sub={t.recurringPartial ? "Not every app could say" : "Across every app, before VAT"} />
            <Tile label="Paying customers" value={t.paying} sub={`${t.connected} of ${data.apps.length} apps connected`} />
            <Tile label="On trial" value={t.trial} sub="Trying an app now" />
            <Tile label="Waiting" value={t.waiting} sub="Inbox items for PSG staff" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{data.apps.map(r => <AppCard key={r.key} r={r} onNewAccount={canCreate ? () => setNewIn(r) : undefined} />)}</div>

          <Panel title="Inbox" note="Every app's support, ideas, requests and sign-ups, newest first. Open takes you to it in that app.">
            {data.inbox.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing waiting.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wider" style={muted}>
                      <th className="font-normal pb-1 pr-3">App</th><th className="font-normal pb-1 pr-3">Kind</th><th className="font-normal pb-1 pr-3">Title</th><th className="font-normal pb-1 pr-3">Status</th><th className="font-normal pb-1 pr-3">From</th><th className="font-normal pb-1 pr-3">Age</th><th className="pb-1"><span className="sr-only">Open</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.inbox.map(i => (
                      <tr key={`${i.app}:${i.id}`} className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
                        <td className="py-1.5 pr-3 whitespace-nowrap"><span className="inline-flex items-center gap-1.5 text-white"><Dot colour={i.colour} />{i.appName}</span></td>
                        <td className="py-1.5 pr-3 whitespace-nowrap" style={muted}>{KIND_LABEL[i.kind]}</td>
                        <td className="py-1.5 pr-3 text-white">{i.title}</td>
                        <td className="py-1.5 pr-3 whitespace-nowrap" style={muted}>{i.status}</td>
                        <td className="py-1.5 pr-3" style={muted}>{i.from ?? ""}</td>
                        <td className="py-1.5 pr-3 whitespace-nowrap" style={muted} title={new Date(i.createdAt).toLocaleString("en-GB", { timeZone: "Europe/London" })}>{ageText(i.createdAt, now)}</td>
                        <td className="py-1.5 whitespace-nowrap"><OpenLink href={i.url} label={`Open ${i.title} in ${i.appName}`} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Money apps={data.apps} />

          {data.apps.flatMap(r => (r.ok && r.data.extra ? r.data.extra.map((x, n) => (
            <Panel key={`${r.key}:${n}`} title={`${r.name}: ${x.title}`}>
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 m-0 text-sm">
                {x.rows.map((row, k) => (
                  <div key={k} className="contents"><dt style={muted}>{row.label}</dt><dd className="m-0 text-right tabular-nums text-white">{row.value}</dd></div>
                ))}
              </dl>
            </Panel>
          )) : []))}
        </>
      )}
      {newIn && <NewAccountDialog app={{ key: newIn.key, name: newIn.name }} onClose={() => setNewIn(null)} />}
    </div>
  );
}
