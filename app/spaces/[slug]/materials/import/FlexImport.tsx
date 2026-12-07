"use client";

// Import from Flex (8 Dec 2026): choose Flex's inventory export (CSV), read the dry run (what's new,
// what's already here, what to check), then import. Nothing already in the Hub is overwritten; importing
// the same file again changes nothing.
import { useState } from "react";
import Link from "next/link";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import type { SpaceTheme } from "@/lib/spaces";
import type { PlanRow } from "@/lib/flexStockImportCore";
import { card, h2, muted, link, btnSolid, btnLine, pageHeader } from "@/lib/twsUi";

type Summary = { rows: number; new: number; update: number; same: number; skipped: number; toCheck: number; inStock: number; noCost: number; sections: number };
type Report = { summary: Summary; rows: PlanRow[]; skipped: { line: number; name: string; why: string }[] };
const ACTION: Record<PlanRow["action"], string> = { new: "New", update: "Already here: fill gaps", same: "Already here: nothing to change" };
const money = (n: number | null) => (n == null ? "–" : `£${n.toFixed(2)}`);

export default function FlexImport({ space, canImport }: { space: SpaceTheme; canImport: boolean }) {
  const base = `/spaces/${space.slug}`;
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState<"all" | "check" | "new" | "update" | "skipped">("all");
  const [done, setDone] = useState<{ added: number; updated: number } | null>(null);

  async function run(apply: boolean, text = csv) {
    if (!text) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/spaces/${space.slug}/materials/import-flex`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ csv: text, apply }) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) return alertDialog(x.error ?? "That didn't work");
      if (apply) { setDone({ added: x.added, updated: x.updated }); setReport(null); }
      else { setReport(x); setDone(null); }
    } catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  async function pick(f: File | undefined) {
    if (!f) return;
    const text = await f.text();
    setCsv(text); setFileName(f.name); setDone(null);
    await run(false, text);
  }
  async function importNow() {
    const s = report?.summary;
    if (!s) return;
    const what = [s.new ? `add ${s.new} new stock item${s.new === 1 ? "" : "s"}` : "", s.update ? `fill in missing details on ${s.update} already here` : ""].filter(Boolean).join(" and ");
    if (await confirmDialog(`Import from Flex: ${what}?`, { confirmLabel: "Import" })) await run(true);
  }

  const s = report?.summary;
  const rows = report?.rows.filter(r => show === "all" || (show === "check" ? r.problems.length > 0 : r.action === show)) ?? [];
  const th: React.CSSProperties = { textAlign: "left", padding: "6px 8px", fontSize: 12, fontWeight: 700, color: "var(--tws-muted)", borderBottom: "1px solid var(--tws-line)" };
  const td: React.CSSProperties = { padding: "6px 8px", fontSize: 13, borderBottom: "1px solid var(--tws-line)", verticalAlign: "top" };

  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-3">
        <div className="text-[13px]" style={muted}><Link href={base} style={{ color: "var(--tws-accent-ink)" }}>{space.name}</Link> › <Link href={`${base}/materials`} style={{ color: "var(--tws-accent-ink)" }}>Materials &amp; kit</Link> › Import from Flex</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Import from Flex</h1>
        <p className="text-sm max-w-3xl" style={{ ...muted, margin: 0 }}>Choose Flex&apos;s inventory export (CSV). You&apos;ll see a dry run first: what&apos;s new, what&apos;s already here and anything to check. Each Flex item becomes a stock item, in a section named after its Flex group, with Flex&apos;s cost as £ each and what Flex says you own as the stock level. Items already in the Hub keep their stock level: only gaps are filled. Virtual and discontinued Flex items are left out. Importing the same file again changes nothing.</p>
      </header>

      <div className="px-4 sm:px-10 pt-6 pb-10 flex flex-col gap-6 max-w-6xl">
        {!canImport ? <p style={{ ...card, margin: 0 }}>Only workshop managers and admins can import stock. Ask one of them, or see <Link href={`${base}/materials`} style={link}>Materials &amp; kit</Link>.</p> : <>
        <label style={{ ...card, cursor: "pointer" }} className="flex flex-col gap-2">
          <span style={h2}>Flex inventory export</span>
          <input type="file" accept=".csv,text/csv" disabled={busy} onChange={e => pick(e.target.files?.[0])} className="text-sm" />
          {fileName && <span className="text-sm" style={muted}>{fileName}</span>}
        </label>

        {busy && <p className="text-sm" style={muted}>Reading…</p>}
        {done && (
          <div role="status" style={card}>
            <p style={{ margin: 0, fontWeight: 700 }}>Imported: {done.added} added, {done.updated} updated.</p>
            <p className="text-sm" style={{ ...muted, margin: "4px 0 0" }}>They&apos;re on <Link href={`${base}/materials`} style={link}>Materials &amp; kit</Link>. Set reorder levels, suppliers and where things are kept there.</p>
          </div>
        )}

        {report && s && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {([["New", s.new, `${s.inStock} with stock, in ${s.sections} sections`], ["Already here", s.update + s.same, `${s.update} with gaps to fill`], ["To check", s.toCheck, `${s.noCost} with no cost in Flex`], ["Left out", s.skipped, `of ${s.rows} rows`]] as const).map(([k, v, line]) => (
                <div key={k} style={{ ...card, padding: 14 }}><div className="text-xs" style={muted}>{k}</div><div style={{ fontSize: 26, fontWeight: 800 }}>{v}</div><div className="text-xs" style={muted}>{line}</div></div>
              ))}
            </div>
            <div className="flex flex-wrap gap-3 items-center">
              <button type="button" onClick={importNow} disabled={busy || s.new + s.update === 0} style={btnSolid}>{s.new + s.update === 0 ? "Nothing to import" : `Import ${s.new} new${s.update ? ` and fill ${s.update}` : ""}`}</button>
              <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Show">
                {([["all", "All"], ["new", "New"], ["update", "Fill gaps"], ["check", "To check"], ["skipped", "Left out"]] as const).map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)} className="text-xs font-bold px-2.5 py-1.5"
                    style={show === k ? { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" } : { background: "var(--tws-ground)", color: "var(--tws-ink)", border: "1px solid var(--tws-line)" }}>{l}</button>
                ))}
              </div>
            </div>
            <div style={{ ...card, padding: 0, overflowX: "auto" }}>
              {show === "skipped" ? (
                <table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr><th style={th}>Row</th><th style={th}>Item</th><th style={th}>Why it&apos;s left out</th></tr></thead>
                  <tbody>{report.skipped.length ? report.skipped.map(k => <tr key={k.line}><td style={td}>{k.line}</td><td style={td}>{k.name || "–"}</td><td style={td}>{k.why}</td></tr>) : <tr><td style={td} colSpan={3}>Nothing left out.</td></tr>}</tbody></table>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead><tr><th style={th}>Item</th><th style={th}>Section</th><th style={th}>In stock</th><th style={th}>£ each</th><th style={th}>Flex barcode</th><th style={th}>What happens</th></tr></thead>
                  <tbody>{rows.length ? rows.map(r => (
                    <tr key={r.line}>
                      <td style={td}>{r.name}</td><td style={td}>{r.section ?? "Other"}</td><td style={td}>{r.quantity}</td><td style={td}>{money(r.unitCost)}</td><td style={td}>{r.code}</td>
                      <td style={td}>
                        <strong>{ACTION[r.action]}</strong>{r.matchedOn ? <span style={muted}> (matched on {r.matchedOn === "flex" ? "Flex barcode" : "name"})</span> : null}
                        {r.changes.length > 0 && <div style={muted}>Adds {r.changes.join(", ")}</div>}
                        {r.problems.map(p => <div key={p} style={{ color: "var(--tws-warn-ink)" }}>{p}</div>)}
                      </td>
                    </tr>
                  )) : <tr><td style={td} colSpan={6}>Nothing here.</td></tr>}</tbody>
                </table>
              )}
            </div>
            <button type="button" onClick={() => { setReport(null); setCsv(null); setFileName(""); }} style={{ ...btnLine, alignSelf: "flex-start" }}>Choose a different file</button>
          </>
        )}
        </>}
      </div>
    </>
  );
}
