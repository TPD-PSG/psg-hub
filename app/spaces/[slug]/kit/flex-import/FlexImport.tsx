"use client";

// Import rental kit from Flex's Inventory Count PDF (11 Dec 2026). Upload the PDF, see every product
// Flex lists by its category and folders, tick the ones to bring in, then Import. Categories and
// folders are made from Flex's headings; Flex's barcodes go on the units, and kit Flex counts without
// a barcode for each gets new Hub barcodes.
import { useMemo, useState } from "react";
import Link from "next/link";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { RentalsHeader } from "@/components/rentals/shared";
import { card, h2, muted, btnSolid, btnLine } from "@/lib/twsUi";
import { leftOutByDefault, type PlanRow } from "@/lib/flexPdfStockCore";
import type { RentalsData } from "@/components/rentals/format";

type Done = { added: number; updated: number; units: number; newBarcodes: number };
const s = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
const pickable = (r: PlanRow) => r.action === "new" || r.action === "update";

export default function FlexImport({ space }: { space: RentalsData["space"] }) {
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [shut, setShut] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  async function send(keys?: number[]) {
    if (!file) return null;
    const fd = new FormData();
    fd.append("file", file);
    if (keys) fd.append("keys", JSON.stringify(keys));
    const r = await fetch(`/api/spaces/${space.slug}/rentals/flex-pdf`, { method: "POST", body: fd }).catch(() => null);
    if (!r) { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); return null; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(j.error ?? "That didn't work. Try again."); return null; }
    return j;
  }

  async function read(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const j = await send();
    setBusy(false);
    if (!j) return;
    const list = j.rows as PlanRow[];
    setRows(list);
    setDone(null);
    setTicked(new Set(list.filter(r => pickable(r) && !leftOutByDefault(r.category)).map(r => r.key)));
    // Categories left out to start with are folded away
    setShut(new Set(list.filter(r => leftOutByDefault(r.category)).map(r => r.category)));
  }

  const groups = useMemo(() => {
    const m = new Map<string, PlanRow[]>();
    for (const r of rows ?? []) m.set(r.category, [...(m.get(r.category) ?? []), r]);
    return [...m.entries()];
  }, [rows]);
  const chosen = (rows ?? []).filter(r => ticked.has(r.key));
  const unitsIn = chosen.reduce((a, r) => a + r.addUnits.length, 0);
  const newCodes = chosen.reduce((a, r) => a + r.makeUnits, 0);
  const zeroTicked = chosen.filter(r => r.count === 0).length;

  const set = (keys: number[], on: boolean) => setTicked(t => { const n = new Set(t); for (const k of keys) { if (on) n.add(k); else n.delete(k); } return n; });
  const toggleShut = (c: string) => setShut(x => { const n = new Set(x); if (n.has(c)) n.delete(c); else n.add(c); return n; });

  async function doImport() {
    if (!chosen.length) return;
    if (!(await confirmDialog(`Import ${s(chosen.length, "product")}? That adds ${s(unitsIn, "unit")} with Flex barcodes and ${s(newCodes, "new Hub barcode")}.`, { confirmLabel: "Import" }))) return;
    setBusy(true);
    const j = await send(chosen.map(r => r.key));
    setBusy(false);
    if (j) { setDone(j as Done); setRows(null); }
  }

  const tone = (r: PlanRow) =>
    r.action === "new" ? { text: "New", bg: "var(--tws-accent-light)", fg: "var(--tws-accent-ink)" }
    : r.action === "update" ? { text: "Update", bg: "var(--tws-warn-bg)", fg: "var(--tws-warn-ink)" }
    : r.action === "same" ? { text: "Already in the Hub", bg: "var(--tws-tint)", fg: "var(--tws-muted)" }
    : { text: "Can't import", bg: "var(--tws-bad-bg)", fg: "var(--tws-bad-ink)" };

  return (
    <>
      <RentalsHeader space={space} title="Import from Flex" line="Bring in your kit from Flex's Inventory Count PDF: categories, folders, barcodes and serial numbers.">
        <Link href={`/spaces/${space.slug}/kit`} style={btnLine}>Back to kit</Link>
      </RentalsHeader>
      <div className="px-4 sm:px-10 pt-6 pb-10 flex flex-col gap-6">
        <form onSubmit={read} style={card} className="flex flex-col gap-3" aria-label="Choose the Flex PDF">
          <h2 style={h2}>1. Choose the PDF</h2>
          <p className="text-sm" style={muted}>In Flex, run the <strong>Inventory Count</strong> report and save it as a PDF. Nothing is added until you press Import at the bottom.</p>
          <div className="flex flex-wrap gap-3 items-center">
            <input type="file" accept="application/pdf,.pdf" aria-label="Flex Inventory Count PDF" onChange={e => { setFile(e.target.files?.[0] ?? null); setRows(null); setDone(null); }} />
            <button type="submit" disabled={!file || busy} style={btnSolid}>{busy && !rows ? "Reading…" : "Read the PDF"}</button>
          </div>
        </form>

        {done && (
          <section style={{ ...card, borderTop: "6px solid var(--tws-accent)" }} className="flex flex-col gap-2" aria-label="Imported">
            <h2 style={h2}>Imported</h2>
            <p className="text-sm">{s(done.added, "new product")}, {s(done.updated, "product")} updated, {s(done.units, "unit")} added{done.newBarcodes ? ` (${s(done.newBarcodes, "with a new Hub barcode", "with new Hub barcodes")}: print their labels from Kit › Labels)` : ""}.</p>
            <div><Link href={`/spaces/${space.slug}/kit`} style={btnSolid}>Go to kit</Link></div>
          </section>
        )}

        {rows && (
          <section style={card} className="flex flex-col gap-4 min-w-0" aria-label="Pick the kit to import">
            <div className="flex flex-col gap-1">
              <h2 style={h2}>2. Pick what to bring in</h2>
              <p className="text-sm" style={muted}>Flex lists {s(rows.length, "product")}. Workshop materials, workshop tools, office kit and storage containers start unticked. Kit Flex counts without a barcode for each one gets new Hub barcodes, ready for labels. Hire prices aren&apos;t in this report: add them on each product after.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" style={btnLine} onClick={() => set(rows.filter(r => r.count === 0).map(r => r.key), false)}>Untick everything with a count of 0{zeroTicked ? ` (${zeroTicked})` : ""}</button>
              <button type="button" style={btnLine} onClick={() => set(rows.filter(pickable).map(r => r.key), true)}>Tick all</button>
              <button type="button" style={btnLine} onClick={() => setTicked(new Set())}>Untick all</button>
            </div>
            <div className="flex flex-col gap-3">
              {groups.map(([cat, list]) => {
                const can = list.filter(pickable);
                const on = can.filter(r => ticked.has(r.key)).length;
                const isShut = shut.has(cat);
                return (
                  <div key={cat} style={{ border: "1px solid var(--tws-line)", borderRadius: 10 }} className="min-w-0">
                    <div className="flex flex-wrap items-center gap-3 px-3 py-2" style={{ background: "var(--tws-tint)", borderRadius: 10 }}>
                      <input type="checkbox" aria-label={`All of ${cat}`} checked={can.length > 0 && on === can.length} disabled={!can.length}
                        ref={el => { if (el) el.indeterminate = on > 0 && on < can.length; }} onChange={e => set(can.map(r => r.key), e.target.checked)} />
                      <button type="button" onClick={() => toggleShut(cat)} aria-expanded={!isShut} className="font-bold text-left">{isShut ? "▸" : "▾"} {cat}</button>
                      <span className="text-sm" style={muted}>{on} of {s(list.length, "product")} ticked</span>
                    </div>
                    {!isShut && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
                          <thead><tr className="text-left" style={muted}><th className="px-3 py-1 w-8"><span className="sr-only">Import</span></th><th className="px-2 py-1">Product</th><th className="px-2 py-1">Folder</th><th className="px-2 py-1 text-right">Count</th><th className="px-2 py-1">Units</th><th className="px-2 py-1">What happens</th></tr></thead>
                          <tbody>
                            {list.map(r => {
                              const t = tone(r);
                              return (
                                <tr key={r.key} style={{ borderTop: "1px solid var(--tws-line)", opacity: pickable(r) && !ticked.has(r.key) ? 0.6 : 1 }}>
                                  <td className="px-3 py-1.5"><input type="checkbox" aria-label={`Import ${r.name}`} checked={ticked.has(r.key)} disabled={!pickable(r)} onChange={e => set([r.key], e.target.checked)} /></td>
                                  <td className="px-2 py-1.5 font-semibold">{r.name}</td>
                                  <td className="px-2 py-1.5" style={muted}>{r.folder?.replace(/ \/ /g, " › ") ?? "–"}</td>
                                  <td className="px-2 py-1.5 text-right tabular-nums" style={r.count === 0 ? { color: "var(--tws-warn-ink)", fontWeight: 700 } : undefined}>{r.count}</td>
                                  <td className="px-2 py-1.5" style={muted}>{[r.addUnits.length ? `${r.addUnits.length} Flex barcode${r.addUnits.length === 1 ? "" : "s"}` : "", r.makeUnits ? `${r.makeUnits} new` : ""].filter(Boolean).join(" + ") || "–"}</td>
                                  <td className="px-2 py-1.5">
                                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: t.bg, color: t.fg }}>{t.text}</span>
                                    {r.action === "update" && <span className="text-xs ml-2" style={muted}>{r.changes.join("; ")}</span>}
                                    {r.problems.map(p => <div key={p} className="text-xs" style={{ color: "var(--tws-bad-ink)" }}>{p}</div>)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2" style={{ borderTop: "1px solid var(--tws-line)" }}>
              <button type="button" style={btnSolid} disabled={busy || !chosen.length} onClick={doImport}>{busy ? "Importing…" : `Import ${s(chosen.length, "product")}`}</button>
              <span className="text-sm" style={muted}>{s(unitsIn, "unit")} with Flex barcodes · {s(newCodes, "new Hub barcode")}</span>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
