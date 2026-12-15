"use client";

// Assets (15 Dec 2026): pick a sheet, see what each row becomes (or why it can't), then add them.
import Link from "next/link";
import { useState } from "react";
import { ASSET_STATUS, ASSET_TYPES, IMPORT_COLUMNS, type AssetIn } from "@/lib/assetsCore";
import { fmtDate, fmtMoney } from "@/lib/format";
import { useOptions } from "../AssetForm";
import { btn, btnMain, card, companyShort, fileAsDataUrl, inp, lbl, muted, send } from "../ui";

type Row = { line: number; number: string | null; asset: Partial<AssetIn> | null; error: string | null };

export default function ImportView() {
  const o = useOptions();
  const [file, setFile] = useState<{ name: string; dataUrl: string } | null>(null);
  const [companyId, setCompanyId] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ made: string[]; skipped: { line: number; error: string }[] } | null>(null);

  async function read(f: { name: string; dataUrl: string }, company = companyId) {
    setBusy(true); setDone(null);
    try { const j = await send("/api/assets/import", "POST", { ...f, companyId: company || null }); setRows(j?.rows ?? null); }
    finally { setBusy(false); }
  }
  async function pick(fl: File | undefined) {
    if (!fl) return;
    const f = { name: fl.name, dataUrl: await fileAsDataUrl(fl) };
    setFile(f); await read(f);
  }
  async function save() {
    if (!file) return;
    setBusy(true);
    try { const j = await send("/api/assets/import", "POST", { ...file, companyId: companyId || null, save: true }); if (j) { setDone(j); setRows(null); } }
    finally { setBusy(false); }
  }
  const good = rows?.filter(r => !r.error).length ?? 0;
  const coName = (id?: number) => { const c = o?.companies.find(c => c.id === id); return c ? companyShort(c) : "—"; };

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-lg border p-4 flex flex-col gap-3" style={card}>
        <p className="text-sm m-0" style={muted}>One row per item, headings on the first row. The Hub reads these headings (others are ignored): {IMPORT_COLUMNS.map(c => c.label).join(", ")}. Only Name is needed. Leave Asset number blank to give it the next A- number, or fill it in to keep an old tag.</p>
        <div className="flex gap-3 flex-wrap items-end">
          <label className={lbl}>Spreadsheet (.xlsx or .csv)<input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={e => pick(e.target.files?.[0])} disabled={busy} style={{ ...inp, width: 320 }} /></label>
          <label className={lbl}>Company, for rows that don&apos;t say
            <select value={companyId} onChange={e => { setCompanyId(e.target.value); if (file) read(file, e.target.value); }} style={{ ...inp, width: 260 }}>
              <option value="">The sheet says (Company column)</option>
              {o?.companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        </div>
      </section>
      {busy && <p className="text-sm m-0" style={muted}>Reading…</p>}
      {done && (
        <section className="rounded-lg border p-4 flex flex-col gap-2" style={card}>
          <p className="text-white m-0"><strong>{done.made.length} asset{done.made.length === 1 ? "" : "s"} added</strong>{done.made.length ? ` (${done.made[0]}${done.made.length > 1 ? ` to ${done.made[done.made.length - 1]}` : ""})` : ""}.{done.skipped.length ? ` ${done.skipped.length} row${done.skipped.length === 1 ? "" : "s"} left out.` : ""}</p>
          {done.skipped.map(s => <p key={s.line} className="text-sm m-0" style={{ color: "#FFB4BE" }}>Row {s.line}: {s.error}</p>)}
          <span className="flex gap-2"><Link href="/assets" className="no-underline" style={btnMain}>See the register</Link>{done.made.length > 0 && <a href={`/assets/labels?numbers=${done.made.slice(0, 500).join(",")}`} target="_blank" rel="noreferrer" className="no-underline" style={btn}>Print their labels</a>}</span>
        </section>
      )}
      {rows && (
        <section className="rounded-lg border p-4 flex flex-col gap-3" style={card}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-white m-0"><strong>{good} of {rows.length} rows ready</strong>{rows.length - good ? `; ${rows.length - good} will be left out (in red)` : ""}.</p>
            <button type="button" onClick={save} disabled={busy || !good} style={btnMain}>Add {good} asset{good === 1 ? "" : "s"}</button>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 760 }}>
              <thead><tr className="text-left text-xs" style={{ color: "#7F8BC2" }}><th className="py-1 pr-3">Row</th><th className="py-1 pr-3">Number</th><th className="py-1 pr-3">Name</th><th className="py-1 pr-3">Company</th><th className="py-1 pr-3">Type</th><th className="py-1 pr-3">Bought</th><th className="py-1 pr-3">Where</th><th className="py-1">Status</th></tr></thead>
              <tbody>
                {rows.map(r => r.error ? (
                  <tr key={r.line} style={{ borderTop: "1px solid #22307A" }}><td className="py-1.5 pr-3">{r.line}</td><td colSpan={7} className="py-1.5" style={{ color: "#FFB4BE" }}>{r.error}</td></tr>
                ) : (
                  <tr key={r.line} style={{ borderTop: "1px solid #22307A" }}>
                    <td className="py-1.5 pr-3">{r.line}</td><td className="py-1.5 pr-3" style={{ fontFamily: "monospace" }}>{r.number ?? "next"}</td>
                    <td className="py-1.5 pr-3 text-white">{r.asset?.name}</td><td className="py-1.5 pr-3">{coName(r.asset?.entityId)}</td>
                    <td className="py-1.5 pr-3">{ASSET_TYPES[r.asset?.type as keyof typeof ASSET_TYPES]}</td>
                    <td className="py-1.5 pr-3">{r.asset?.boughtAt ? fmtDate(r.asset.boughtAt as unknown as string) : "—"}{r.asset?.cost != null ? ` · ${fmtMoney(r.asset.cost)}` : ""}</td>
                    <td className="py-1.5 pr-3">{r.asset?.location ?? "—"}</td><td className="py-1.5">{ASSET_STATUS[r.asset?.status as keyof typeof ASSET_STATUS]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
