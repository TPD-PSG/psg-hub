// Finance › Sage 50 export › Nominal codes (7 Dec 2026): each expense category's default code, and the nominal
// list itself (from PSG's Sage 50 list): rename, hide or add a code. View-only Finance can look, not change.
// One list per Sage company (13 Dec 2026): PSG / TWS switch, and Load from Sage reads a list Sage exported.
"use client";
import { useEffect, useMemo, useState } from "react";
import NominalSelect, { loadNominals } from "@/components/NominalSelect";
import type { Book, Nominal } from "@/lib/nominalCore";
import { EXPENSE_CATEGORIES, cap } from "./financeTypes";
import { useFinanceViewOnly } from "./viewOnly";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const field = "rounded px-2 py-1 text-sm text-white border";
const fieldStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };

/** book: shown for one Sage company (the Sage export page picks it); without it, a PSG / TWS switch shows. */
export default function NominalSettings({ book: fixed }: { book?: Book } = {}) {
  const viewOnly = useFinanceViewOnly();
  const [codes, setCodes] = useState<Nominal[] | null>(null);
  const [cats, setCats] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [adding, setAdding] = useState({ code: "", name: "" });
  const [names, setNames] = useState<Record<string, string>>({});
  const [own, setBook] = useState<Book>("psg");
  const book = fixed ?? own;
  const [books, setBooks] = useState<{ key: Book; label: string; companies: string[] }[]>([]);
  const [loading, setLoading] = useState<false | "open" | "busy">(false);
  const [pasted, setPasted] = useState("");

  useEffect(() => {
    let live = true;
    fetch(`/api/finance/nominal-codes?all=1&book=${book}`).then(r => r.json()).then(d => { if (live) { setCodes(d.codes ?? []); setCats(d.categories ?? {}); if (d.books) setBooks(d.books); } }).catch(() => setMsg({ ok: false, text: "Couldn't load the nominal list" }));
    return () => { live = false; };
  }, [book]);

  async function save(body: object, done: string) {
    setMsg(null);
    const r = await fetch("/api/finance/nominal-codes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, book }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg({ ok: false, text: d.error ?? "Couldn't save" }); return false; }
    setCodes(d.codes); setCats(d.categories); setMsg({ ok: true, text: done });
    void loadNominals(true, book); // the pickers on this page see the change
    return true;
  }

  // Load from Sage: a CSV or text export (a PDF's text can be pasted), read in the browser
  async function loadFromSage(text: string) {
    setMsg(null); setLoading("busy");
    const r = await fetch("/api/finance/nominal-codes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ book, text }) });
    const d = await r.json().catch(() => ({}));
    setLoading(r.ok ? false : "open");
    if (!r.ok) { setMsg({ ok: false, text: d.error ?? "Couldn't load that list" }); return; }
    setCodes(d.codes); setCats(d.categories); setPasted("");
    setMsg({ ok: true, text: `Loaded ${d.total} codes from Sage: ${d.added} new, ${d.renamed} renamed, ${d.hidden} not in Sage now hidden.` });
    void loadNominals(true, book);
  }
  const label = book === "tws" ? "TWS" : "PSG";

  const shown = useMemo(() => {
    const w = q.trim().toLowerCase();
    return (codes ?? []).filter(n => !w || n.code.startsWith(w) || n.name.toLowerCase().includes(w));
  }, [codes, q]);

  return (
    <section className="rounded-lg border p-4 space-y-4" style={card} aria-label="Nominal codes">
      <div>
        <h3 className="font-semibold text-white">Nominal codes</h3>
        <p className="text-xs mt-1" style={muted}>Expenses, purchase invoices and sales invoice lines are coded to these, and each goes to Sage on its code. A purchase invoice with no code uses its supplier&apos;s; anything else with none uses the sales or purchase code above.</p>
        <p className="text-xs mt-1" style={muted}>PSG and TWS are separate Sage companies, so each has its own list. Each company&apos;s invoices and expenses pick from its own.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {!fixed && <div role="group" aria-label="Whose list" className="inline-flex rounded border overflow-hidden" style={{ borderColor: "var(--psg-card-border)" }}>
          {(["psg", "tws"] as Book[]).map(b => (
            <button key={b} type="button" aria-pressed={book === b} onClick={() => { if (b !== book) { setCodes(null); setNames({}); setBook(b); setMsg(null); setLoading(false); } }}
              className="px-3 py-1.5 text-sm font-medium" style={book === b ? { backgroundColor: "var(--psg-blue)", color: "#fff" } : { color: "var(--psg-muted)" }}>{b === "tws" ? "TWS" : "PSG"}</button>
          ))}
        </div>}
        {books.find(b => b.key === book) && <span className="text-xs" style={muted}>Used by {books.find(b => b.key === book)!.companies.join(", ") || "no company yet"}</span>}
        {!viewOnly && <button type="button" onClick={() => setLoading(l => (l ? false : "open"))} className="ml-auto text-sm text-blue-400 hover:text-blue-300">Load {label}&apos;s list from Sage</button>}
      </div>
      {loading && !viewOnly && (
        <div className="rounded border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
          <p className="text-xs" style={muted}>In {label}&apos;s Sage 50, open <b className="text-white">Nominal codes</b>, then <b className="text-white">Reports</b>, and export the nominal list as a CSV file. Or open the PDF, copy all the text, and paste it below. Codes in the file are added or renamed; codes not in it are hidden (anything already coded to them keeps its code).</p>
          <input type="file" accept=".csv,.txt,text/csv,text/plain" aria-label={`${label}'s nominal list from Sage`} disabled={loading === "busy"}
            onChange={async e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) await loadFromSage(await f.text()); }} className="text-sm text-white" />
          <textarea aria-label="Or paste the list" value={pasted} onChange={e => setPasted(e.target.value)} rows={4} placeholder={"Or paste it here, e.g.\n4000 Production Management\n4004 Workshop"} className={field + " w-full font-mono"} style={fieldStyle} />
          <button type="button" disabled={!pasted.trim() || loading === "busy"} onClick={() => void loadFromSage(pasted)} className="px-3 py-1 rounded text-sm font-medium text-white disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)" }}>{loading === "busy" ? "Loading…" : "Load the pasted list"}</button>
        </div>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-green-400" : "text-red-400"}`}>{msg.text}</p>}

      <div>
        <h4 className="text-xs font-medium uppercase tracking-wider mb-2" style={muted}>Expense categories</h4>
        <div className="grid sm:grid-cols-2 gap-2">
          {EXPENSE_CATEGORIES.map(c => (
            <label key={c} className="flex items-center gap-2 text-sm">
              <span className="w-28 shrink-0 text-white">{cap(c)}</span>
              <NominalSelect book={book} ariaLabel={`${cap(c)} nominal code`} value={cats[c] ?? null} disabled={viewOnly} side="cost" blankLabel="None"
                onChange={v => void save({ categories: { [c]: v } }, `${cap(c)} expenses now default to ${v ?? "no code"}`)} className={field + " flex-1 min-w-0"} style={fieldStyle} />
            </label>
          ))}
        </div>
        <p className="text-xs mt-2" style={muted}>A new expense starts with its category&apos;s code. Changing one here doesn&apos;t change expenses already coded.</p>
      </div>

      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h4 className="text-xs font-medium uppercase tracking-wider" style={muted}>{label}&apos;s list ({codes?.length ?? "…"})</h4>
          <input type="search" aria-label="Search nominal codes" value={q} onChange={e => setQ(e.target.value)} placeholder="Find a code or name" className={field} style={fieldStyle} />
        </div>
        {!viewOnly && (
          <form className="flex flex-wrap gap-2 mb-3" onSubmit={async e => { e.preventDefault(); if (await save({ codes: [{ code: adding.code.trim(), name: adding.name.trim() }] }, `${adding.code.trim()} added`)) setAdding({ code: "", name: "" }); }}>
            <input aria-label="New code" value={adding.code} onChange={e => setAdding(a => ({ ...a, code: e.target.value }))} placeholder="Code, e.g. 7607" inputMode="numeric" className={field + " w-32"} style={fieldStyle} />
            <input aria-label="New code's name" value={adding.name} onChange={e => setAdding(a => ({ ...a, name: e.target.value }))} placeholder="Name, as in Sage" className={field + " flex-1 min-w-[12rem]"} style={fieldStyle} />
            <button type="submit" disabled={!adding.code.trim() || !adding.name.trim()} className="px-3 py-1 rounded text-sm font-medium text-white disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)" }}>Add a code</button>
          </form>
        )}
        {/* On a phone the list runs down the page (a box that scrolls inside the page couldn't be scrolled
            there: help desk #7, 16 Dec 2026); on bigger screens it's a box of its own */}
        <div className="sm:max-h-96 sm:overflow-y-auto overscroll-contain rounded border" style={{ borderColor: "var(--psg-card-border)" }}>
          <table className="w-full text-sm">
            <tbody>
              {shown.map(n => (
                <tr key={n.code} className="border-t first:border-t-0" style={{ borderColor: "var(--psg-card-border)", opacity: n.active === false ? 0.5 : 1 }}>
                  <td className="px-3 py-1.5 font-mono text-white w-20">{n.code}</td>
                  <td className="px-3 py-1.5">
                    {viewOnly ? <span className="text-white">{n.name}</span> : (
                      <input aria-label={`${n.code} name`} value={names[n.code] ?? n.name} onChange={e => setNames(m => ({ ...m, [n.code]: e.target.value }))}
                        onBlur={() => { const v = (names[n.code] ?? n.name).trim(); if (v && v !== n.name) void save({ codes: [{ code: n.code, name: v }] }, `${n.code} renamed`); }}
                        className="w-full bg-transparent text-white rounded px-1 border border-transparent hover:border-[var(--psg-card-border)] focus:border-[var(--psg-card-border)]" />
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap">
                    {!viewOnly && <button type="button" onClick={() => void save({ codes: [{ code: n.code, active: n.active === false }] }, n.active === false ? `${n.code} shows again` : `${n.code} hidden from the pickers`)} className="text-xs text-blue-400 hover:text-blue-300">{n.active === false ? "Show" : "Hide"}</button>}
                  </td>
                </tr>
              ))}
              {codes && !shown.length && <tr><td className="px-3 py-4 text-sm" style={muted}>No code matches.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="text-xs mt-2" style={muted}>Hidden codes stay on anything already coded to them, but can&apos;t be picked again. Balance-sheet codes (below 4000 and 9000 up) are on the list but never offered in the pickers.</p>
      </div>
    </section>
  );
}
