"use client";
// Sage 50 export (6 Dec 2026): what's ready to go into Sage, what's held back (and the Sage codes to
// fix it), making the import file, and the batches made so far.
// PSG and TWS are separate Sage companies (13 Dec 2026): a switch picks whose file, settings and codes.
import { useEffect, useState } from "react";
import type { Book } from "@/lib/nominalCore";
import { fmtDate, fmtMoney } from "@/lib/format";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { saveFile } from "./InvoiceBulkBar";
import NominalSettings from "./NominalSettings";

type Totals = Record<string, { count: number; net: number; tax: number }>;
type Held = { kind: "invoice" | "payment" | "expense"; id: number; type: "sales" | "purchase"; party: string; partyId: number | null; reference: string; amount: number; why: string };
type Exp = { id: number; createdAt: string; rows: number; invoices: number; payments: number; summary: Totals; undoneAt: string | null; by: string | null; undoneBy: string | null };
type Settings = { salesNominal: string; purchaseNominal: string; bankNominal: string; department: string; standardTax: string; zeroTax: string; noVatTax: string; badDebtNominal: string };
type Fix = { id: number; createdAt: string; note: string; reason: string | null; invoiceId: number; by: string | null };
type Data = { settings: Settings; ready: { rows: number; invoices: number; payments: number; byType: Totals }; held: Held[]; exports: Exp[];
  corrections: { id: number; note: string; reason: string | null; invoiceId: number }[]; toFix: Fix[] };

const TYPES: [string, string][] = [["SI", "Sales invoices"], ["SC", "Sales credit notes"], ["PI", "Purchase invoices"], ["PC", "Purchase credit notes"], ["SR", "Payments received"], ["PP", "Payments made"], ["BP", "Expenses paid"]];
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const btn = "px-3 py-1.5 rounded text-sm font-medium border disabled:opacity-50";
const errOf = async (r: Response) => (await r.json().catch(() => ({}))).error ?? "That didn't work";

export default function SageExportTab() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [book, setBook] = useState<Book>("psg");
  const reload = () => setTick(t => t + 1);
  const whose = book === "tws" ? "TWS" : "PSG";

  useEffect(() => {
    let live = true;
    fetch(`/api/finance/sage?book=${book}`, { cache: "no-store" }).then(async r => { const j = await r.json().catch(() => null); if (!live) return; if (!r.ok) setErr(j?.error ?? "Couldn't load"); else { setErr(""); setData(j); } }).catch(() => { if (live) setErr("Couldn't load"); });
    return () => { live = false; };
  }, [tick, book]);

  async function make() {
    if (!data || !(await confirmDialog(`Make ${whose}'s Sage 50 import file with ${data.ready.rows} row${data.ready.rows === 1 ? "" : "s"}? Everything in it is marked as exported, so it won't go again.`, { confirmLabel: "Make the file" }))) return;
    setBusy(true);
    const r = await fetch(`/api/finance/sage?book=${book}`, { method: "POST" });
    setBusy(false);
    if (!r.ok) { await alertDialog(await errOf(r)); reload(); return; }
    const { id } = await r.json();
    await saveFile(`/api/finance/sage/${id}`, `${whose} Sage 50 import.csv`);
    reload();
  }
  async function done(f: Fix) {
    const r = await fetch(`/api/finance/sage/adjustments/${f.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ done: true }) });
    if (!r.ok) { await alertDialog(await errOf(r)); return; }
    reload();
  }
  async function undo(e: Exp) {
    if (!(await confirmDialog(`Put back export ${e.id}? Its ${e.invoices} invoice${e.invoices === 1 ? "" : "s"} and ${e.payments} payment${e.payments === 1 ? "" : "s"} will go in the next export. Only do this if Sage didn't import it.`, { confirmLabel: "Put it back", danger: true }))) return;
    const r = await fetch(`/api/finance/sage/${e.id}`, { method: "DELETE" });
    if (!r.ok) { await alertDialog(await errOf(r)); return; }
    reload();
  }

  if (err) return <p role="alert" className="text-sm text-red-400">{err}</p>;
  if (!data) return <p className="text-sm" style={muted}>Loading…</p>;
  // Held back for a missing Sage code: one line per client or supplier, to fix once
  const needCode = new Map<string, { type: "sales" | "purchase"; id: number; party: string; count: number; why: string }>();
  for (const h of data.held) if (h.partyId && /Sage (account )?code/.test(h.why)) {
    const k = `${h.type}:${h.partyId}`;
    const x = needCode.get(k) ?? { type: h.type, id: h.partyId, party: h.party, count: 0, why: h.why };
    x.count++; needCode.set(k, x);
  }
  const other = data.held.filter(h => !(h.partyId && /Sage (account )?code/.test(h.why)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Which Sage company" className="inline-flex rounded border overflow-hidden" style={{ borderColor: "var(--psg-card-border)" }}>
          {(["psg", "tws"] as Book[]).map(b => (
            <button key={b} type="button" aria-pressed={book === b} onClick={() => { if (b !== book) { setData(null); setBook(b); setShowSettings(false); } }}
              className="px-3 py-1.5 text-sm font-medium" style={book === b ? { backgroundColor: "var(--psg-blue)", color: "#fff" } : { color: "var(--psg-muted)" }}>{b === "tws" ? "TWS Sage" : "PSG Sage"}</button>
          ))}
        </div>
        <span className="text-xs" style={muted}>{book === "tws" ? "The Workshop Stoke is its own Sage company: its own file, codes and account codes." : "Production Solutions Group, with Rentals/Crewing and PSG Apps."}</span>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm max-w-2xl" style={muted}>
          Make a file to import into Sage 50 (File › Import › Audit trail transactions), so invoices and payments made in the Hub don&apos;t have to be typed into Sage again.
          Each file has only what hasn&apos;t gone before.
        </p>
        <button type="button" onClick={() => setShowSettings(v => !v)} aria-expanded={showSettings} className="text-xs border rounded px-2.5 py-1.5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Sage codes and nominal list</button>
      </div>
      {showSettings && <SettingsForm key={book} book={book} s={data.settings} onSaved={() => { setShowSettings(false); reload(); }} />}
      {showSettings && <NominalSettings key={book} book={book} />}

      <section className="rounded-lg border p-4 space-y-3" style={card} aria-label="Ready for Sage">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold text-white">Ready for {whose}&apos;s Sage</h3>
          <button type="button" disabled={busy || !data.ready.rows} onClick={make} className={btn} style={{ backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" }}>Make the Sage file{data.ready.rows ? ` (${data.ready.rows} row${data.ready.rows === 1 ? "" : "s"})` : ""}</button>
        </div>
        {!data.ready.rows ? <p className="text-sm" style={muted}>Nothing new since the last export.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs" style={muted}><th className="py-1">Type</th><th className="py-1 text-right">Rows</th><th className="py-1 text-right">Net</th><th className="py-1 text-right">VAT</th></tr></thead>
            <tbody>
              {TYPES.filter(([k]) => data.ready.byType[k]).map(([k, l]) => (
                <tr key={k} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="py-1 text-white">{l} <span className="text-xs" style={muted}>{k}</span></td>
                  <td className="py-1 text-right text-white">{data.ready.byType[k].count}</td>
                  <td className="py-1 text-right text-white">{fmtMoney(data.ready.byType[k].net)}</td>
                  <td className="py-1 text-right" style={muted}>{fmtMoney(data.ready.byType[k].tax)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data.corrections.length > 0 && (
          <div className="text-sm space-y-1">
            <p style={muted}>Includes {data.corrections.length} correction{data.corrections.length === 1 ? "" : "s"} to invoices already in Sage (Sage takes only new entries, so each goes in as the difference, marked ADJ, or a reversal marked VOID):</p>
            <ul className="space-y-0.5">{data.corrections.map(c => <li key={c.id}><span className="text-white">{c.note}</span>{c.reason && <span style={muted}> · {c.reason}</span>}</li>)}</ul>
          </div>
        )}
      </section>

      {data.toFix.length > 0 && (
        <section className="rounded-lg border p-4 space-y-2" style={{ borderColor: "rgba(239,68,68,0.35)", backgroundColor: "rgba(239,68,68,0.06)" }} aria-label="Fix by hand in Sage">
          <h3 className="font-semibold text-white">Fix by hand in Sage ({data.toFix.length})</h3>
          <p className="text-sm" style={muted}>Changes the Sage file can&apos;t carry. Put each right in Sage 50, then tick it off.</p>
          <ul className="space-y-1 text-sm">
            {data.toFix.map(f => (
              <li key={f.id} className="flex flex-wrap items-center gap-2">
                <span className="text-white">{f.note}</span>
                <span className="text-xs" style={muted}>{fmtDate(f.createdAt)}{f.by ? ` · ${f.by}` : ""}{f.reason ? ` · ${f.reason}` : ""}</span>
                <button type="button" onClick={() => done(f)} className="ml-auto px-2.5 py-1 rounded text-xs font-medium border" style={{ borderColor: "var(--psg-card-border)", color: "#fff" }}>Done in Sage</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-xs" style={{ color: "var(--psg-muted)" }}>Payments recorded in Sage are brought in under Reconciliation › Payments from Sage.</p>

      <ClosedBooks />

      {data.held.length > 0 && (
        <section className="rounded-lg border p-4 space-y-3" style={{ borderColor: "rgba(245,158,11,0.35)", backgroundColor: "rgba(245,158,11,0.06)" }} aria-label="Held back">
          <h3 className="font-semibold text-white">Held back ({data.held.length})</h3>
          {needCode.size > 0 && (
            <div className="space-y-2">
              <p className="text-sm" style={muted}>These need their Sage account code: the one they have in {whose}&apos;s Sage 50, up to 8 letters or numbers.</p>
              {[...needCode.values()].map(n => <CodeRow key={`${book}:${n.type}:${n.id}`} n={n} book={book} onSaved={reload} />)}
            </div>
          )}
          {other.length > 0 && (
            <ul className="text-sm space-y-0.5">
              {other.slice(0, 50).map(h => (
                <li key={`${h.kind}${h.id}`}><span className="text-white">{h.party} {h.reference}</span> <span style={muted}>· {h.kind === "payment" ? "payment " : h.kind === "expense" ? "expense " : ""}{fmtMoney(h.amount)} · {h.why}</span></li>
              ))}
              {other.length > 50 && <li style={muted}>…and {other.length - 50} more</li>}
            </ul>
          )}
          {other.some(h => h.kind === "expense") && <p className="text-xs" style={muted}>Give expenses a nominal code under Spending › Expenses (open one and pick its code).</p>}
          {other.some(h => /not linked/.test(h.why)) && <p className="text-xs" style={muted}>Link names to a client or supplier under Sales or Purchase › Link them.</p>}
        </section>
      )}

      <section className="space-y-2" aria-label="Exports made">
        <h3 className="font-semibold text-white">Exports made</h3>
        {!data.exports.length ? <p className="text-sm" style={muted}>None yet.</p> : (
          <ul className="space-y-1">
            {data.exports.map((e, i) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 rounded border px-3 py-2 text-sm" style={card}>
                <span className="text-white">Export {e.id}</span>
                <span style={muted}>{fmtDate(e.createdAt)}{e.by ? ` · ${e.by}` : ""} · {e.invoices} invoice{e.invoices === 1 ? "" : "s"}, {e.payments} payment{e.payments === 1 ? "" : "s"}</span>
                {e.undoneAt && <span className="text-xs" style={{ color: "#fbbf24" }}>Put back {fmtDate(e.undoneAt)}{e.undoneBy ? ` by ${e.undoneBy}` : ""}</span>}
                <span className="ml-auto flex gap-3">
                  <button type="button" onClick={() => saveFile(`/api/finance/sage/${e.id}`, `${whose} Sage 50 import.csv`)} className="text-xs text-blue-400 hover:text-blue-300">Download again</button>
                  {!e.undoneAt && i === data.exports.findIndex(x => !x.undoneAt) && <button type="button" onClick={() => undo(e)} className="text-xs text-red-400">Sage didn&apos;t take it: put back</button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function CodeRow({ n, book, onSaved }: { n: { type: "sales" | "purchase"; id: number; party: string; count: number; why: string }; book: Book; onSaved: () => void }) {
  const [ref, setRef] = useState("");
  const [err, setErr] = useState("");
  async function save() {
    const r = await fetch("/api/finance/sage/account-ref", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: n.type, id: n.id, ref, book }) });
    if (!r.ok) { setErr(await errOf(r)); return; }
    onSaved();
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-white min-w-[180px]">{n.party} <span className="text-xs" style={muted}>({n.type === "sales" ? "client" : "supplier"}, {n.count} item{n.count === 1 ? "" : "s"})</span></span>
      <label className="sr-only" htmlFor={`sage-${n.type}-${n.id}`}>Sage account code for {n.party}</label>
      <input id={`sage-${n.type}-${n.id}`} value={ref} maxLength={8} onChange={e => setRef(e.target.value.toUpperCase())} placeholder={/longer/.test(n.why) ? "Shorter code" : "e.g. HACKNEY"} className="w-32 rounded px-2 py-1 text-sm text-white border uppercase" style={inpStyle} />
      <button type="button" disabled={!ref.trim()} onClick={save} className="px-2.5 py-1 rounded text-xs font-medium border disabled:opacity-50" style={{ borderColor: "var(--psg-blue)", color: "#fff" }}>Save</button>
      {err && <span className="text-xs text-red-400">{err}</span>}
    </div>
  );
}

function SettingsForm({ s, book, onSaved }: { s: Settings; book: Book; onSaved: () => void }) {
  const [f, setF] = useState(s);
  const [err, setErr] = useState("");
  async function save() {
    const r = await fetch("/api/finance/sage/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, book }) });
    if (!r.ok) { setErr(await errOf(r)); return; }
    onSaved();
  }
  const field = (k: keyof Settings, label: string) => (
    <label className="text-xs" style={muted}>{label}<input value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} className="w-full rounded px-2 py-1 text-sm text-white border" style={inpStyle} /></label>
  );
  return (
    <div className="rounded-lg border p-4 space-y-3" style={card}>
      <p className="text-sm" style={muted}>The codes from {book === "tws" ? "TWS's" : "PSG's"} Sage 50 chart of accounts. Check them with your accountant.</p>
      <div className="grid gap-2 sm:grid-cols-4">
        {field("salesNominal", "Sales nominal")}{field("purchaseNominal", "Purchases nominal")}{field("bankNominal", "Bank nominal")}{field("department", "Department")}
        {field("standardTax", "Tax code with VAT")}{field("zeroTax", "Tax code, no VAT")}{field("noVatTax", "Tax code for payments")}{field("badDebtNominal", "Bad debt write-off nominal")}
      </div>
      {err && <p role="alert" className="text-xs text-red-400">{err}</p>}
      <button type="button" onClick={save} className={btn} style={{ backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" }}>Save</button>
    </div>
  );
}

/** Closed books (13 Dec 2026): the date; only admins set it. */
function ClosedBooks() {
  const [d, setD] = useState<{ date: string | null; canSet: boolean; last: { name: string | null; at: string } | null } | null>(null);
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    fetch("/api/finance/closed-books", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(j => { if (live && j) { setD(j); setV(j.date ?? ""); } }).catch(() => {});
    return () => { live = false; };
  }, [tick]);
  async function save(date: string | null) {
    if (date && !(await confirmDialog(`Close the books up to ${fmtDate(date)}? After that only admins can change invoices or payments dated on or before it.`, { confirmLabel: "Close the books" }))) return;
    const r = await fetch("/api/finance/closed-books", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date }) });
    if (!r.ok) { setErr(await errOf(r)); return; }
    setErr(""); setTick(t => t + 1);
  }
  if (!d) return null;
  return (
    <section className="rounded-lg border p-4 space-y-2" style={card} aria-label="Closed books">
      <h3 className="font-semibold text-white">Closed books</h3>
      <p className="text-sm" style={muted}>
        {d.date ? <>The books are closed up to <span className="text-white font-medium">{fmtDate(d.date)}</span>{d.last?.name ? ` (set by ${d.last.name}, ${fmtDate(d.last.at)})` : ""}. Invoices and payments dated on or before it can be changed only by an admin, who gives a reason.</>
          : <>The books aren&apos;t closed. Once a VAT quarter or year is done, close the books up to its last day, so nothing in it changes by accident.</>}
      </p>
      {d.canSet && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs" style={muted} htmlFor="closed-books-date">Closed up to</label>
          <input id="closed-books-date" type="date" value={v} onChange={e => setV(e.target.value)} className="rounded px-2 py-1 text-sm text-white border" style={inpStyle} />
          <button type="button" disabled={!v || v === d.date} onClick={() => save(v)} className={btn} style={{ backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" }}>Save</button>
          {d.date && <button type="button" onClick={() => save(null)} className="text-xs underline" style={muted}>Open them again</button>}
        </div>
      )}
      {err && <p role="alert" className="text-xs text-red-400">{err}</p>}
    </section>
  );
}
