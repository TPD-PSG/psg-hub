"use client";
// The Wise bank feed (13 Dec 2026, Toby: live bank feed). Money in, read from Wise every hour (or
// Check now), with the invoices it's probably for. Match records the payment; Not a client payment sets
// it aside.
import { useEffect, useState } from "react";
import { fmtDate, fmtMoney } from "@/lib/format";
import { alertDialog, confirmDialog, promptDialog } from "@/components/Dialogs";

type Sug = { invoiceId: number; number: string; party: string; left: number; score: number; why: string[] };
type Line = { id: number; date: string; amount: number; currency: string; counterparty: string | null; reference: string | null; description: string | null; status: string; direction?: string; kind?: string | null; auto?: boolean; nominalCode?: string | null; details?: string | null; expenseId?: number | null; hasReceipt?: boolean; suggestions?: Sug[]; invoice?: { id: number; number: string | null; party: string; reference?: string | null } | null; doneAt?: string | null };
type OutSug = { kind: "invoice" | "expense"; id: number; label: string; amount: number; already: boolean; score: number; why: string[] };
type OutLine = Omit<Line, "suggestions"> & { suggestions: OutSug[]; rule: { nominalCode: string; taxCode: string; details: string | null } | null; book?: "psg" | "tws" };
type Bal = { currency: string; value: number; jar?: string | null };
type Acct = { id: number; name: string; entityId: number | null; list: Bal[] | null; at: string | null };
type Data = { entities: { id: number; name: string }[]; waiting?: { entityId: number | null; count: number }[]; status: { accounts?: Acct[]; entityId: number | null; balances: { at: string; list: { currency: string; value: number }[] } | null; token: boolean; publicKey: string | null; keyChanged?: boolean; last: { at: string; added?: number; error?: string; seen?: number; matched?: number; coded?: number } | null; admin: boolean; viewOnly: boolean }; fresh: Line[]; out: OutLine[]; done: Line[] };
type Code = { code: string; name: string };
const KIND: Record<string, string> = { card: "Card", direct_debit: "Direct debit", fee: "Wise fee", transfer: "Transfer", other: "" };
const TAX = [{ v: "standard", l: "20% VAT" }, { v: "zero", l: "Zero rated" }, { v: "exempt", l: "Exempt (bank charges, insurance)" }, { v: "none", l: "No VAT (wages, HMRC, transfers)" }];

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const btn = "px-2.5 py-1 rounded text-xs font-medium border";
const money = (n: number, c: string) => c === "GBP" ? fmtMoney(n) : `${c} ${n.toFixed(2)}`;
const errOf = async (r: Response) => (await r.json().catch(() => ({}))).error ?? "That didn't work";

export default function BankTab() {
  const [d, setD] = useState<Data | null>(null);
  // each Sage company's list (13 Dec 2026): a TWS Wise line is coded from TWS's
  const [codes, setCodes] = useState<{ psg: Code[]; tws: Code[] }>({ psg: [], tws: [] });
  useEffect(() => {
    for (const b of ["psg", "tws"] as const) fetch(`/api/finance/nominal-codes?book=${b}`, { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(j => { if (j?.codes) setCodes(c => ({ ...c, [b]: j.codes })); }).catch(() => {});
  }, []);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const reload = () => setTick(t => t + 1);
  // Which company's reconciliation (13 Dec 2026: PSG and TWS each have a Wise account): "" = all, "none" = an
  // account not yet given a company, else the company's id. Remembered on this computer.
  const [co, setCo] = useState<string>(() => { try { return localStorage.getItem("bank.company") ?? ""; } catch { return ""; } });
  const pickCo = (v: string) => { setCo(v); try { localStorage.setItem("bank.company", v); } catch { /* not kept */ } };
  useEffect(() => {
    let live = true;
    fetch(`/api/finance/bank${co ? `?entity=${encodeURIComponent(co)}` : ""}`, { cache: "no-store" }).then(r => r.ok ? r.json() : null).then((j: Data | null) => {
      if (!live || !j) return;
      // A remembered company that no longer has a Wise account goes back to All
      const accts = j.status.accounts ?? [];
      const ok = !co || (co === "none" ? accts.some(a => !a.entityId) || (j.waiting ?? []).some(w => w.entityId == null) : accts.some(a => String(a.entityId) === co));
      if (ok) setD(j); else pickCo("");
    }).catch(() => {});
    return () => { live = false; };
  }, [tick, co]);

  async function post(body: object) {
    setBusy(true);
    const r = await fetch("/api/finance/bank", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    return r;
  }
  async function checkNow() {
    const r = await post({ action: "check" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) await alertDialog(j.error ?? "Couldn't reach Wise");
    else if (!j.added) await alertDialog("Nothing new from Wise.");
    else if (j.matched || j.coded) await alertDialog(`${j.added} new from Wise: ${j.matched} matched and ${j.coded} coded automatically.`);
    reload();
  }
  async function uploadCsv(f: File | undefined) {
    if (!f) return;
    const named = (d?.status.accounts ?? []).filter(a => a.entityId).length;
    if (!co && named > 1) { await alertDialog("Choose whose statement it is first: open that company's page above, then upload it there."); return; }
    const r = await post({ action: "csv", csv: await f.text(), entityId: co && co !== "none" ? Number(co) : (d?.status.accounts ?? []).find(a => a.entityId)?.entityId ?? null });
    const j = await r.json().catch(() => ({}));
    await alertDialog(!r.ok ? (j.error ?? "Couldn't read that file") : j.found ? `${j.found} payment${j.found === 1 ? "" : "s"} in that file, ${j.added} new${j.alreadyIn ? ` (${j.alreadyIn} already read from Wise, so left out)` : ""}${j.matched || j.coded ? `: ${j.matched} matched and ${j.coded} coded automatically` : ""}.` : "No payments in that file.");
    reload();
  }
  async function makeKey(replace: boolean) {
    if (replace && !(await confirmDialog("Make a new key? The old one stops working, so you'll need to add the new public key in Wise.", { confirmLabel: "Make a new key", danger: true }))) return;
    const r = await post({ action: "key", replace });
    if (!r.ok) await alertDialog(await errOf(r));
    reload();
  }
  async function act(l: { id: number }, body: object) {
    const r = await fetch(`/api/finance/bank/${l.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) await alertDialog(await errOf(r));
    reload();
  }
  async function matchOther(l: Line) {
    const n = await promptDialog(`Which invoice is the ${money(l.amount, l.currency)} from ${l.counterparty ?? "this payer"} for? Type its number.`, { confirmLabel: "Find it", placeholder: "e.g. 3140" });
    if (n) await act(l, { action: "match", invoiceNumber: n.trim() });
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); await alertDialog("Copied."); } catch { await alertDialog("Couldn't copy: select the key and copy it."); }
  }

  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const s = d.status, edit = !s.viewOnly;
  const accts = s.accounts ?? [];
  const waitN = (id: number | null) => (d.waiting ?? []).find(w => w.entityId === id)?.count ?? 0;
  const coIds = [...new Set(accts.map(a => a.entityId).filter((x): x is number => !!x))];
  const tabs = [
    ...coIds.map(id => ({ v: String(id), label: d.entities.find(e => e.id === id)?.name ?? `Company ${id}`, n: waitN(id) })),
    ...(accts.some(a => !a.entityId) || waitN(null) ? [{ v: "none", label: "No company yet", n: waitN(null) }] : []),
    { v: "", label: "All", n: (d.waiting ?? []).reduce((t, w) => t + w.count, 0) },
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm max-w-2xl" style={muted}>Money in and out of the Wise accounts (every currency and jar), read from Wise every hour, with a page for each company. The Hub matches everything it&apos;s sure of by itself (shown under Recently dealt with, with Undo). What&apos;s left waits here: match money in to the invoice it pays, and money out to the supplier invoice or expense, or code it (direct debits, fees, anything with no invoice). It all goes to Sage in the next export.</p>
        <div className="flex flex-wrap items-center gap-2">
        {edit && <label className="px-3 py-1.5 rounded text-sm border cursor-pointer" style={{ borderColor: "var(--psg-card-border)", color: "#fff" }} title="In Wise: Statements › download as CSV, then choose the file here">Upload a Wise CSV<input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy} onChange={e => { void uploadCsv(e.target.files?.[0]); e.target.value = ""; }} /></label>}
        {s.token && edit && <button type="button" disabled={busy} onClick={checkNow} className="px-3 py-1.5 rounded text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{busy ? "Checking…" : "Check Wise now"}</button>}
        </div>
      </div>
      {s.last && <p className="text-xs" style={s.last.error ? { color: "#f87171" } : muted}>Last checked {fmtDate(s.last.at)} {new Date(s.last.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}{s.last.error ? `: ${s.last.error}` : s.last.added != null ? `: ${s.last.added} new${s.last.seen != null ? ` (of ${s.last.seen} on the activity list)` : ""}` : ""}</p>}

      {s.token && !!accts.length && (
        <section className="space-y-2" aria-label="Wise accounts">
          {accts.map(a => (
            <div key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm rounded-lg border px-3 py-2" style={card}>
              <span className="text-white font-medium">{a.name}</span>
              <span className="text-white">{a.list ? <span className="tabular-nums">{a.list.map((b, k) => <span key={k} className="mr-3">{b.jar ? <span style={muted}>{b.jar}: </span> : null}<b>{money(b.value, b.currency)}</b></span>)}{!a.list.length && "–"}</span> : <span style={muted}>balances show after the next check</span>}</span>
              <label className="flex items-center gap-2 text-xs ml-auto" style={muted}>Company
                <select disabled={!edit || busy} value={a.entityId ?? ""} onChange={async e => { const r = await post({ action: "entity", profileId: a.id, entityId: e.target.value || null }); if (!r.ok) await alertDialog(await errOf(r)); reload(); }} className="rounded border px-2 py-1 text-sm text-white" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }}>
                  <option value="">Not chosen yet</option>
                  {d.entities.map(en => <option key={en.id} value={en.id}>{en.name}</option>)}
                </select>
              </label>
            </div>
          ))}
          <p className="text-xs" style={muted}>Each Wise business account belongs to a company: its payments wait on that company&apos;s page and are matched only to that company&apos;s invoices, and its pounds (jars included) fill in that company&apos;s bank balance on Cash flow every hour. Other currencies are matched by hand. Moving money between your own balances or jars isn&apos;t shown.</p>
        </section>
      )}
      {s.token && !accts.length && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm rounded-lg border px-3 py-2" style={card}>
          <span className="text-white">Wise balance{s.balances ? <> <b className="tabular-nums">{s.balances.list.map(b => money(b.value, b.currency)).join(" · ") || "–"}</b> <span className="text-xs" style={muted}>at {new Date(s.balances.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })}</span></> : <span style={muted}> shows after the next check</span>}</span>
          <label className="flex items-center gap-2 text-xs" style={muted}>Fills in the bank balance on Cash flow for
            <select disabled={!edit || busy} value={s.entityId ?? ""} onChange={async e => { const r = await post({ action: "entity", entityId: e.target.value || null }); if (!r.ok) await alertDialog(await errOf(r)); reload(); }} className="rounded border px-2 py-1 text-sm text-white" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }}>
              <option value="">No company (don&apos;t fill it in)</option>
              {d.entities.map(en => <option key={en.id} value={en.id}>{en.name}</option>)}
            </select>
          </label>
          <span className="text-xs w-full" style={muted}>The pounds balance, updated every hour. Choose no company if that company banks elsewhere as well, and keep typing its total on Cash flow.</span>
        </div>
      )}

      {(!s.token || !s.publicKey) && (
        <section className="rounded-lg border p-4 space-y-2" style={card} aria-label="Connect Wise">
          <h3 className="font-semibold text-white">Connecting Wise</h3>
          <ol className="text-sm list-decimal pl-5 space-y-1" style={muted}>
            <li className={s.publicKey ? "line-through" : ""}>An admin makes the Hub&apos;s key here{!s.publicKey && s.admin && edit && <> · <button type="button" disabled={busy} onClick={() => makeKey(false)} className="text-blue-400 underline">Make the key</button></>}.</li>
            <li>In Wise (business account), go to Settings › API tokens › Manage public keys, and add the Hub&apos;s public key below.</li>
            <li>In Wise, add an API token with <b className="text-white">Read only</b> access.</li>
            <li className={s.token ? "line-through" : ""}>Put the token in Railway as the variable WISE_API_TOKEN.</li>
          </ol>
        </section>
      )}
      {s.keyChanged && <p role="alert" className="text-sm" style={{ color: "#f59e0b" }}>The Hub&apos;s public key below is different from the one shown before. Add this one in Wise (Manage public keys), then press Check Wise now.</p>}
      {s.publicKey && (
        <details className="rounded-lg border p-3 text-sm" style={card} open={s.keyChanged || undefined}>
          <summary className="cursor-pointer text-white">The Hub&apos;s public key for Wise</summary>
          <pre className="mt-2 text-xs whitespace-pre-wrap break-all p-2 rounded" style={{ backgroundColor: "var(--psg-dark-bg)", color: "var(--psg-muted)" }}>{s.publicKey}</pre>
          <div className="mt-2 flex gap-3">
            <button type="button" onClick={() => copy(s.publicKey!)} className="text-xs text-blue-400">Copy</button>
            {s.admin && edit && <button type="button" onClick={() => makeKey(true)} className="text-xs text-red-400">Make a new key</button>}
          </div>
        </details>
      )}

      {tabs.length > 1 && (
        <nav className="flex flex-wrap gap-2" aria-label="Whose bank lines">
          {tabs.map(t => (
            <button key={t.v} type="button" onClick={() => pickCo(t.v)} aria-pressed={co === t.v} className="px-3 py-1.5 rounded-full text-sm border" style={co === t.v ? { backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" } : { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
              {t.label}{t.n ? ` (${t.n})` : ""}
            </button>
          ))}
        </nav>
      )}
      <div className="grid gap-4 lg:grid-cols-2 items-start">
      <section className="space-y-2 min-w-0" aria-label="Money in to match">
        <h3 className="font-semibold text-white">Money in to match ({d.fresh.length})</h3>
        {!d.fresh.length ? <p className="text-sm" style={muted}>{s.token ? "Nothing waiting." : "Nothing yet: once Wise is connected, money in shows here."}</p> : (
          <ul className="space-y-2">
            {d.fresh.map(l => (
              <li key={l.id} className="rounded-lg border p-3 space-y-2" style={card}>
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
                  <span className="text-white font-semibold tabular-nums">{money(l.amount, l.currency)}</span>
                  <span className="text-white">{l.counterparty ?? "Unknown payer"}</span>
                  <span style={muted}>{fmtDate(l.date)}{l.reference ? ` · “${l.reference}”` : ""}</span>
                </div>
                {edit && (
                  <div className="flex flex-wrap gap-2 items-center">
                    {l.suggestions?.map(sg => (
                      <button key={sg.invoiceId} type="button" onClick={() => act(l, { action: "match", invoiceId: sg.invoiceId })} className={btn} style={{ borderColor: sg.score >= 60 ? "#10b981" : "var(--psg-card-border)", color: "#fff" }} title={sg.why.join(", ")}>
                        Match to {sg.number} · {sg.party} ({fmtMoney(sg.left)} left){sg.why.length ? <span className="font-normal" style={muted}> · {sg.why[0]}</span> : null}
                      </button>
                    ))}
                    {l.currency === "GBP" && <button type="button" onClick={() => matchOther(l)} className="text-xs text-blue-400">Another invoice…</button>}
                    <button type="button" onClick={() => act(l, { action: "ignore" })} className="text-xs ml-auto" style={muted}>Not a client payment</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2 min-w-0" aria-label="Money out to reconcile">
        <h3 className="font-semibold text-white">Money out to reconcile ({d.out.length})</h3>
        {!d.out.length ? <p className="text-sm" style={muted}>{s.token ? "Nothing waiting." : "Once Wise is connected, money going out shows here."}</p> : (
          <ul className="space-y-2">
            {d.out.map(l => <OutCard key={l.id} l={l} edit={edit} codes={codes[l.book ?? "psg"]} act={act} reload={reload} />)}
          </ul>
        )}
      </section>
      </div>

      {d.done.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-white">Recently dealt with ({d.done.length})</summary>
          <ul className="mt-2 space-y-1">
            {d.done.map(l => (
              <li key={l.id} className="flex flex-wrap gap-x-3 items-baseline" style={muted}>
                <span className="text-white tabular-nums">{l.direction === "out" ? "−" : ""}{money(l.amount, l.currency)}</span><span>{l.counterparty ?? "Unknown"}</span><span>{fmtDate(l.date)}</span>
                <span>{l.status === "matched" ? (l.expenseId ? "matched to an expense" : `matched to ${l.invoice?.number ?? l.invoice?.reference ?? "an invoice"}${l.invoice?.party ? ` (${l.invoice.party})` : ""}`) : l.status === "coded" ? `coded to ${l.nominalCode}${l.details ? `: ${l.details}` : ""}` : "set aside"}</span>
                {l.auto && <span className="text-xs rounded px-1.5" style={{ backgroundColor: "rgba(16,185,129,0.15)", color: "#34d399" }}>Matched automatically</span>}
                {l.hasReceipt && <a href={`/api/finance/bank/${l.id}/receipt`} target="_blank" rel="noreferrer" className="text-xs text-blue-400">Receipt</a>}
                {edit && <button type="button" onClick={() => act(l, { action: "undo" })} className="text-xs text-blue-400">Undo</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** One payment out: suggested supplier invoices or expenses, another invoice by number, code it, a receipt. */
function OutCard({ l, edit, codes, act, reload }: { l: OutLine; edit: boolean; codes: Code[]; act: (l: { id: number }, body: object) => Promise<void>; reload: () => void }) {
  const [coding, setCoding] = useState(false);
  const [f, setF] = useState({ nominalCode: l.rule?.nominalCode ?? "", tax: l.rule?.taxCode ?? (l.kind === "fee" ? "exempt" : "standard"), vat: "", details: l.rule?.details ?? l.counterparty ?? "", remember: true });
  const vatShown = f.tax === "standard" ? (f.vat || (l.amount / 6).toFixed(2)) : "";
  async function anotherBill() {
    const n = await promptDialog(`Which supplier invoice is the ${money(l.amount, l.currency)} to ${l.counterparty ?? "this payee"} for? Type the supplier's invoice number.`, { confirmLabel: "Find it" });
    if (n) await act(l, { action: "match", invoiceNumber: n.trim() });
  }
  async function upload(file: File | undefined) {
    if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    const r = await fetch(`/api/finance/bank/${l.id}/receipt`, { method: "POST", body: fd });
    if (!r.ok) await alertDialog(await errOf(r));
    reload();
  }
  async function save() {
    if (!f.nominalCode) { await alertDialog("Pick a nominal code"); return; }
    await act(l, { action: "code", nominalCode: f.nominalCode, tax: f.tax, vat: f.tax === "standard" ? vatShown : 0, details: f.details, remember: f.remember });
  }
  const inp = "rounded border px-2 py-1 text-sm text-white";
  const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
  return (
    <li className="rounded-lg border p-3 space-y-2" style={card}>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        <span className="text-white font-semibold tabular-nums">−{money(l.amount, l.currency)}</span>
        <span className="text-white">{l.counterparty ?? "Unknown payee"}</span>
        <span style={muted}>{fmtDate(l.date)}{l.kind && KIND[l.kind] ? ` · ${KIND[l.kind]}` : ""}{l.reference ? ` · “${l.reference}”` : ""}</span>
        {l.hasReceipt && <a href={`/api/finance/bank/${l.id}/receipt`} target="_blank" rel="noreferrer" className="text-xs text-blue-400">Receipt</a>}
      </div>
      {edit && (
        <div className="flex flex-wrap gap-2 items-center">
          {l.suggestions.map(sg => (
            <button key={`${sg.kind}${sg.id}`} type="button" onClick={() => act(l, sg.kind === "invoice" ? { action: "match", invoiceId: sg.id } : { action: "expense", expenseId: sg.id })} className={btn} style={{ borderColor: sg.score >= 70 ? "#10b981" : "var(--psg-card-border)", color: "#fff" }} title={sg.why.join(", ")}>
              {sg.already ? "Tick off" : "Match to"} {sg.kind === "expense" ? "expense " : ""}{sg.label} ({fmtMoney(sg.amount)}){sg.why.length ? <span className="font-normal" style={muted}> · {sg.why[0]}</span> : null}
            </button>
          ))}
          {l.currency === "GBP" && <button type="button" onClick={anotherBill} className="text-xs text-blue-400">Another supplier invoice…</button>}
          {l.currency === "GBP" && <button type="button" onClick={() => setCoding(c => !c)} className="text-xs text-blue-400">{coding ? "Close" : l.rule ? "Code it (as last time)…" : "Code it…"}</button>}
          <label className="text-xs text-blue-400 cursor-pointer">{l.hasReceipt ? "Replace receipt" : "Upload receipt"}<input type="file" accept="application/pdf,image/*" className="sr-only" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ""; }} /></label>
          <button type="button" onClick={async () => { if (await confirmDialog("Set this aside as money moved to another of our own accounts? It won't go to Sage.", { confirmLabel: "Set aside" })) await act(l, { action: "ignore" }); }} className="text-xs ml-auto" style={muted}>Our own account</button>
        </div>
      )}
      {edit && coding && (
        <div className="grid gap-2 sm:grid-cols-2 pt-1">
          <label className="text-xs space-y-1" style={muted}>Nominal code
            <select value={f.nominalCode} onChange={e => setF({ ...f, nominalCode: e.target.value })} className={`${inp} w-full`} style={inpStyle}>
              <option value="">Pick…</option>
              {codes.map(c => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
            </select>
          </label>
          <label className="text-xs space-y-1" style={muted}>VAT
            <select value={f.tax} onChange={e => setF({ ...f, tax: e.target.value, vat: "" })} className={`${inp} w-full`} style={inpStyle}>
              {TAX.map(t => <option key={t.v} value={t.v}>{t.l}</option>)}
            </select>
          </label>
          {f.tax === "standard" && <label className="text-xs space-y-1" style={muted}>VAT amount (£)
            <input inputMode="decimal" value={vatShown} onChange={e => setF({ ...f, vat: e.target.value })} className={`${inp} w-full`} style={inpStyle} />
          </label>}
          <label className="text-xs space-y-1" style={muted}>Details (what it was for)
            <input value={f.details} onChange={e => setF({ ...f, details: e.target.value })} maxLength={200} className={`${inp} w-full`} style={inpStyle} />
          </label>
          <label className="text-xs flex items-center gap-2 sm:col-span-2" style={muted}>
            <input type="checkbox" checked={f.remember} onChange={e => setF({ ...f, remember: e.target.checked })} /> Code {l.counterparty ?? "this payee"} like this automatically from now on
          </label>
          <div className="sm:col-span-2"><button type="button" onClick={save} className="px-3 py-1.5 rounded text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button></div>
        </div>
      )}
    </li>
  );
}
