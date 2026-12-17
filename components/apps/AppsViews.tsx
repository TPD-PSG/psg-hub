"use client";

// The Apps space's pages (13 Dec 2026): PSG's own software at a glance and in detail. Home (totals, health, a card
// per app, failed payments, the newest inbox items), Inbox (every app's, click one to act on it), Failed payments,
// Health, Revenue (each app's money) and New account. An app that isn't connected shows why and the rest carry
// on. An app still being built (no feed yet) shows as "Being built" and is never asked. Everything from the apps is shown as plain text; links only ever go to that app's own site (checked in
// lib/appsFeedCore.ts and lib/appsActionsCore.ts).
import { useCallback, useState, type CSSProperties } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { fmtMonthYear } from "@/lib/format";
import { ON_SITE_KEY } from "@/lib/devAppsCore";
import { KIND_LABEL, LIVE_APPS, ageText, barScale, isBuildingResult, type AppResult, type AppsOverview, type HealthResult, type MergedInboxItem, type Overview } from "@/lib/appsFeedCore";
import NewAccountDialog from "./NewAccountDialog";
import ItemPanel from "./ItemPanel";
import { Dot, OpenLink, PageHead, Panel, Tile, bad, btnGhost, btnGhostStyle, card, gbp, good, muted, useOverview } from "./AppsUi";

const shortMonth = (ym: string) => fmtMonthYear(ym).slice(0, 3);
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric" });

function Problem({ error }: { error: string | null }) {
  return error ? <p className="text-sm m-0" style={bad} role="alert">{error}</p> : null;
}

// ── Health ───────────────────────────────────────────────────────────────────────────────────────────────
function useHealth(initial: HealthResult[] | null) {
  const [health, setHealth] = useState<HealthResult[] | null>(initial);
  const load = useCallback(async (fresh = false) => {
    const res = await fetch(`/api/apps/health${fresh ? "?fresh=1" : ""}`, { cache: "no-store" }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (json && Array.isArray(json.health)) setHealth(json.health);
  }, []);
  return { health, load };
}

const isUp = (h: HealthResult) => h.ok && h.data.ok && h.data.db.ok;
const BUILDING_BADGE: CSSProperties = { background: "var(--psg-card-border)", color: "#E6E9F2" };
/** "Being built" (no feed yet), "Up" or "Down", with the dot's colour and the badge's colours. */
function healthState(h: HealthResult): { label: string; dot: string; text: CSSProperties; badge: CSSProperties } {
  if (isBuildingResult(h)) return { label: "Being built", dot: "var(--psg-muted)", text: muted, badge: BUILDING_BADGE };
  return isUp(h)
    ? { label: "Up", dot: "#3fbf74", text: good, badge: { background: "#12321f", color: "#7FD1A3" } }
    : { label: "Down", dot: "#e5484d", text: bad, badge: { background: "#3A1820", color: "#FFB4A8" } };
}

/** The small status strip: up or down, database time and version for each app. */
export function HealthStrip({ health, base }: { health: HealthResult[] | null; base: string }) {
  if (!health) return <p className="text-xs m-0" style={muted}>Checking each app…</p>;
  return (
    <section aria-label="Health" className="grid gap-2 grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {health.map(h => {
        const st = healthState(h);
        return (
          <Link key={h.key} href={`${base}/apps/health`} className="rounded-lg border px-3 py-2 no-underline flex items-center gap-2 text-xs" style={card}>
            <span aria-hidden className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ background: st.dot }} />
            <span className="text-white font-semibold">{h.name}</span>
            <span style={st.text}>{st.label}</span>
            <span className="ml-auto tabular-nums" style={muted}>{h.ok ? `DB ${h.data.db.ms} ms${h.data.version ? ` · ${h.data.version.slice(0, 7)}` : ""}` : isBuildingResult(h) ? "" : h.reason}</span>
          </Link>
        );
      })}
    </section>
  );
}

export function AppsHealthView({ initial }: { initial: HealthResult[] | null }) {
  const { health, load } = useHealth(initial);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-5 w-full">
      <PageHead title="Health" sub="Is each app up, how fast its database answers, which version is live and its own checks." busy={busy} onRefresh={async () => { setBusy(true); await load(true); setBusy(false); }} at={health?.[0]?.checkedAt ?? null} />
      {!health && <p className="text-sm" style={muted}>Checking each app…</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {health?.map(h => (
          <Panel key={h.key} title={h.name} right={<span className="text-xs font-bold px-2.5 py-0.5" style={healthState(h).badge}>{healthState(h).label}</span>}>
            {h.ok ? (
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 m-0 text-sm">
                <dt style={muted}>Database</dt><dd className="m-0 text-right text-white">{h.data.db.ok ? `${h.data.db.ms} ms` : "Not answering"}</dd>
                {h.data.version && <><dt style={muted}>Version</dt><dd className="m-0 text-right text-white font-mono text-xs">{h.data.version}</dd></>}
                {h.data.startedAt && <><dt style={muted}>Running since</dt><dd className="m-0 text-right text-white">{new Date(h.data.startedAt).toLocaleString("en-GB", { timeZone: "Europe/London" })}</dd></>}
                {h.data.errors24h != null && <><dt style={muted}>Errors in the last day</dt><dd className="m-0 text-right text-white tabular-nums">{h.data.errors24h}</dd></>}
                {h.data.checks?.map(c => (
                  <div key={c.label} className="contents"><dt style={muted}>{c.label}</dt><dd className="m-0 text-right" style={c.ok ? good : bad}>{c.ok ? "OK" : "Not OK"}{c.detail ? <span style={muted}> · {c.detail}</span> : null}</dd></div>
                ))}
              </dl>
            ) : <p className="text-sm m-0" style={muted}>{h.reason}</p>}
          </Panel>
        ))}
      </div>
    </div>
  );
}

// ── Cards, inbox, failed payments ────────────────────────────────────────────────────────────────────────
function AppCard({ r, onNewAccount }: { r: AppResult; onNewAccount?: () => void }) {
  return (
    <section className="rounded-xl border px-4 py-3 flex flex-col gap-2" style={{ ...card, borderTop: `4px solid ${r.colour}` }} aria-label={r.name}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-white m-0 flex items-center gap-2"><Dot colour={r.colour} />{r.name}</h2>
        {r.ok && <OpenLink href={r.data.adminUrl} label={`Open ${r.name} admin`} />}
      </div>
      {r.ok ? (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 m-0 text-sm">
          {r.data.counts.filter(c => c.key !== ON_SITE_KEY).map(c => (
            <div key={c.key} className="contents">
              <dt style={muted}>{c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>{c.label}</a> : c.label}</dt>
              <dd className="m-0 text-right tabular-nums text-white font-semibold">{c.value}</dd>
            </div>
          ))}
          <div className="contents"><dt style={muted}>Paying customers</dt><dd className="m-0 text-right tabular-nums text-white font-semibold">{r.data.customers.paying}</dd></div>
          <div className="contents"><dt style={muted}>On trial</dt><dd className="m-0 text-right tabular-nums text-white font-semibold">{r.data.customers.trial}</dd></div>
        </dl>
      ) : null}
      {r.ok && r.data.counts.some(c => c.key === ON_SITE_KEY) && (
        <div className="border-t pt-2 flex items-baseline justify-between gap-2" style={{ borderColor: "var(--psg-card-border, rgba(255,255,255,0.12))" }}>
          <span className="text-xs font-bold uppercase tracking-wider" style={muted}>On site now</span>
          <span className="text-white font-bold text-xl tabular-nums">{r.data.counts.find(c => c.key === ON_SITE_KEY)?.value}</span>
        </div>
      )}
      {r.ok ? null : isBuildingResult(r) ? (
        <div>
          <span className="text-xs font-bold px-2.5 py-0.5" style={BUILDING_BADGE}>Being built</span>
          <p className="text-xs m-0 mt-2" style={muted}>{r.reason}</p>
        </div>
      ) : (
        <div>
          <span className="text-xs font-bold px-2.5 py-0.5" style={{ background: "#3A1820", color: "#FFB4A8" }}>Not connected</span>
          <p className="text-xs m-0 mt-2" style={muted}>{r.reason}</p>
        </div>
      )}
      {onNewAccount && !isBuildingResult(r) && (
        <div className="mt-auto pt-1">
          <button type="button" onClick={onNewAccount} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border text-white" style={{ ...btnGhostStyle, cursor: "pointer" }} aria-label={`New account in ${r.name}`}>
            <Plus size={13} aria-hidden /> New account
          </button>
        </div>
      )}
    </section>
  );
}

function InboxTable({ items, now, onOpen }: { items: MergedInboxItem[]; now: Date; onOpen: (i: MergedInboxItem) => void }) {
  if (!items.length) return <p className="text-sm m-0" style={muted}>Nothing waiting.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider" style={muted}>
            <th className="font-normal pb-1 pr-3">App</th><th className="font-normal pb-1 pr-3">Kind</th><th className="font-normal pb-1 pr-3">Title</th><th className="font-normal pb-1 pr-3">Status</th><th className="font-normal pb-1 pr-3">From</th><th className="font-normal pb-1 pr-3">Age</th><th className="pb-1"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map(i => (
            <tr key={`${i.app}:${i.id}`} className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
              <td className="py-1.5 pr-3 whitespace-nowrap"><span className="inline-flex items-center gap-1.5 text-white"><Dot colour={i.colour} />{i.appName}</span></td>
              <td className="py-1.5 pr-3 whitespace-nowrap" style={muted}>{KIND_LABEL[i.kind]}</td>
              <td className="py-1.5 pr-3"><button type="button" onClick={() => onOpen(i)} className="text-left text-white underline decoration-dotted underline-offset-2" style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }}>{i.title}</button></td>
              <td className="py-1.5 pr-3 whitespace-nowrap" style={muted}>{i.status}</td>
              <td className="py-1.5 pr-3" style={muted}>{i.from ?? ""}</td>
              <td className="py-1.5 pr-3 whitespace-nowrap" style={muted} title={new Date(i.createdAt).toLocaleString("en-GB", { timeZone: "Europe/London" })}>{ageText(i.createdAt, now)}</td>
              <td className="py-1.5 whitespace-nowrap"><OpenLink href={i.url} label={`Open ${i.title} in ${i.appName}`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FailedTable({ data, limit }: { data: AppsOverview; limit?: number }) {
  const rows = limit ? data.failedBills.slice(0, limit) : data.failedBills;
  if (!rows.length) return <p className="text-sm m-0" style={muted}>No failed payments in the last 60 days.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider" style={muted}>
            <th className="font-normal pb-1 pr-3">App</th><th className="font-normal pb-1 pr-3">Customer</th><th className="font-normal pb-1 pr-3">Period</th><th className="font-normal pb-1 pr-3 text-right">Amount</th><th className="font-normal pb-1 pr-3">Failed</th><th className="pb-1"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map(b => (
            <tr key={`${b.app}:${b.id}`} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
              <td className="py-1.5 pr-3 whitespace-nowrap"><span className="inline-flex items-center gap-1.5 text-white"><Dot colour={b.colour} />{b.appName}</span></td>
              <td className="py-1.5 pr-3 text-white">{b.account}</td>
              <td className="py-1.5 pr-3" style={muted}>{b.period}</td>
              <td className="py-1.5 pr-3 text-right tabular-nums" style={bad}>{gbp(b.totalPence)}</td>
              <td className="py-1.5 pr-3 whitespace-nowrap" style={muted}>{when(b.failedAt)}</td>
              <td className="py-1.5 whitespace-nowrap"><OpenLink href={b.url} label={`Open ${b.account}'s bill in ${b.appName}`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Home ─────────────────────────────────────────────────────────────────────────────────────────────────
export function AppsHome({ initial, initialHealth, canManage, base }: { initial: AppsOverview | null; initialHealth: HealthResult[] | null; canManage: boolean; base: string }) {
  const { data, busy, error, refresh } = useOverview(initial);
  const { health, load } = useHealth(initialHealth);
  const [newIn, setNewIn] = useState<AppResult | null>(null);
  const [open, setOpen] = useState<MergedInboxItem | null>(null);
  const now = new Date(data?.generatedAt ?? 0);
  const t = data?.totals;
  return (
    <div className="space-y-5 w-full">
      <PageHead title="PSG Apps" sub="PSG's software at a glance: support, requests and billing from each app." onRefresh={() => { void refresh(); void load(true); }} busy={busy} at={data?.generatedAt ?? null} />
      <Problem error={error} />
      <HealthStrip health={health} base={base} />
      {data && t && (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Tile label="Monthly recurring" value={gbp(t.recurringPence, true)} sub={t.recurringPartial ? "Not every app could say" : "Across every app, before VAT"} />
            <Tile label="Paying customers" value={t.paying} sub={`${t.connected} of ${t.live} live app${t.live === 1 ? "" : "s"} connected`} />
            <Tile label="On trial" value={t.trial} sub="Trying an app now" />
            <Tile label="Waiting" value={t.waiting} sub="Inbox items for PSG staff" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">{data.apps.map(r => <AppCard key={r.key} r={r} onNewAccount={canManage ? () => setNewIn(r) : undefined} />)}</div>
          {data.failedBills.length > 0 && (
            <Panel title={`Failed payments (${data.failedBills.length})`} note="Customers' bills that failed in the last 60 days." right={<Link href={`${base}/apps/payments`} className="text-xs font-semibold" style={{ color: "#C9D2F0" }}>All failed payments</Link>}>
              <FailedTable data={data} limit={5} />
            </Panel>
          )}
          <Panel title="Inbox" note="The newest support, ideas, requests and sign-ups. Click one to read it and act on it." right={<Link href={`${base}/apps/inbox`} className="text-xs font-semibold" style={{ color: "#C9D2F0" }}>Whole inbox</Link>}>
            <InboxTable items={data.inbox.slice(0, 10)} now={now} onOpen={setOpen} />
          </Panel>
        </>
      )}
      {newIn && <NewAccountDialog app={{ key: newIn.key, name: newIn.name }} onClose={() => setNewIn(null)} />}
      {open && <ItemPanel item={open} onClose={() => setOpen(null)} onChanged={() => void refresh()} />}
    </div>
  );
}

// ── Inbox ────────────────────────────────────────────────────────────────────────────────────────────────
export function AppsInbox({ initial }: { initial: AppsOverview | null }) {
  const { data, busy, error, refresh } = useOverview(initial);
  const [open, setOpen] = useState<MergedInboxItem | null>(null);
  const [only, setOnly] = useState<string>("");
  const now = new Date(data?.generatedAt ?? 0);
  const items = (data?.inbox ?? []).filter(i => !only || i.app === only);
  return (
    <div className="space-y-5 w-full">
      <PageHead title="Inbox" sub="Every app's support, ideas, requests and sign-ups, newest first. Click one to read it, reply or decide." onRefresh={refresh} busy={busy} at={data?.generatedAt ?? null} />
      <Problem error={error} />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {[{ key: "", name: "All apps", colour: "" }, ...LIVE_APPS].map(a => (
          <button key={a.key} type="button" aria-pressed={only === a.key} onClick={() => setOnly(a.key)} className={btnGhost} style={{ ...btnGhostStyle, ...(only === a.key ? { background: "var(--psg-card-border)" } : {}) }}>
            {a.colour && <Dot colour={a.colour} />}{a.name}
          </button>
        ))}
      </div>
      {data && <Panel title={`${items.length} waiting`}><InboxTable items={items} now={now} onOpen={setOpen} /></Panel>}
      {data?.apps.filter(r => !r.ok && !isBuildingResult(r)).map(r => <p key={r.key} className="text-xs m-0" style={muted}>{r.name}: not connected ({!r.ok && r.reason}).</p>)}
      {open && <ItemPanel item={open} onClose={() => setOpen(null)} onChanged={() => void refresh()} />}
    </div>
  );
}

// ── Failed payments ──────────────────────────────────────────────────────────────────────────────────────
export function AppsPayments({ initial }: { initial: AppsOverview | null }) {
  const { data, busy, error, refresh } = useOverview(initial);
  const total = (data?.failedBills ?? []).reduce((s, b) => s + b.totalPence, 0);
  return (
    <div className="space-y-5 w-full">
      <PageHead title="Failed payments" sub="Customers' bills that failed in the last 60 days, newest first. Apps viewers get a Hub notification when a new one appears." onRefresh={refresh} busy={busy} at={data?.generatedAt ?? null} />
      <Problem error={error} />
      {data && (
        <Panel title={`${data.failedBills.length} failed${data.failedBills.length ? `, ${gbp(total)} in all` : ""}`} note="Amounts include VAT. Open takes you to the bill in that app.">
          <FailedTable data={data} />
        </Panel>
      )}
      {data?.apps.filter(r => !r.ok && !isBuildingResult(r)).map(r => <p key={r.key} className="text-xs m-0" style={muted}>{r.name}: not connected ({!r.ok && r.reason}).</p>)}
    </div>
  );
}

// ── Revenue ──────────────────────────────────────────────────────────────────────────────────────────────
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

export function AppsRevenue({ initial }: { initial: AppsOverview | null }) {
  const { data, busy, error, refresh } = useOverview(initial);
  const ok = (data?.apps ?? []).filter((r): r is Extract<AppResult, { ok: true }> => r.ok);
  return (
    <div className="space-y-5 w-full">
      <PageHead title="Revenue" sub="Each app's recurring revenue, this month's bills and six months of billed against paid." onRefresh={refresh} busy={busy} at={data?.generatedAt ?? null} />
      <Problem error={error} />
      {data && !ok.length && <p className="text-sm" style={muted}>No app is connected yet.</p>}
      {ok.length > 0 && (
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
                          <td className="text-right" style={t.failedPence ? bad : undefined}>{gbp(t.failedPence)}</td>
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
      )}
      {ok.flatMap(r => (r.data.extra ? r.data.extra.map((x, n) => (
        <Panel key={`${r.key}:${n}`} title={`${r.name}: ${x.title}`}>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 m-0 text-sm">
            {x.rows.map((row, k) => (
              <div key={k} className="contents"><dt style={muted}>{row.label}</dt><dd className="m-0 text-right tabular-nums text-white">{row.value}</dd></div>
            ))}
          </dl>
        </Panel>
      )) : []))}
    </div>
  );
}

// ── New account ──────────────────────────────────────────────────────────────────────────────────────────
export function AppsNewAccount() {
  const [newIn, setNewIn] = useState<(typeof LIVE_APPS)[number] | null>(null);
  return (
    <div className="space-y-5 w-full">
      <PageHead title="New account" sub="Create a demo, trial or standard customer account in one of PSG's apps. The app sends its usual welcome email." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {LIVE_APPS.map(a => (
          <section key={a.key} className="rounded-xl border px-4 py-3 flex flex-col gap-3" style={{ ...card, borderTop: `4px solid ${a.colour}` }} aria-label={a.name}>
            <h2 className="text-base font-bold text-white m-0 flex items-center gap-2"><Dot colour={a.colour} />{a.name}</h2>
            <button type="button" onClick={() => setNewIn(a)} className={btnGhost} style={{ ...btnGhostStyle, cursor: "pointer" }}><Plus size={13} aria-hidden /> New account in {a.name}</button>
          </section>
        ))}
      </div>
      {newIn && <NewAccountDialog app={{ key: newIn.key, name: newIn.name }} onClose={() => setNewIn(null)} />}
    </div>
  );
}
