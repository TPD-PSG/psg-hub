"use client";

// Assets stage 9 (15 Dec 2026): the insurance list on screen, with XLSX and PDF downloads.
import { useEffect, useState } from "react";
import { fetchLogoAsset } from "@/lib/exports";
import { fmtMoney } from "@/lib/format";
import { buildInsurancePdf, type InsuranceRow } from "@/lib/assetInsurancePdf";
import { btn, btnMain, card, inp, lbl, muted } from "../ui";

type Data = { rows: InsuranceRow[]; total: number; missingValue: number; companies: { id: number; name: string; shortName: string | null }[] };

export default function InsuranceView() {
  const [company, setCompany] = useState("");
  const [d, setD] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/assets/insurance${company ? `?company=${company}` : ""}`).then(r => (r.ok ? r.json() : Promise.reject())).then(j => { if (live) setD(j); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [company]);
  if (failed) return <p className="text-sm" style={{ color: "#FFB4A8" }}>The insurance list didn&apos;t load. Refresh to try again.</p>;
  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const co = d.companies.find(c => String(c.id) === company);
  const title = `Insurance list${co ? `: ${co.name}` : ""}`;
  async function pdf() {
    setBusy(true);
    try { buildInsurancePdf(d!.rows, d!.total, title, await fetchLogoAsset()).save(`${title.replace(/[^\w]+/g, "-").toLowerCase()}-${new Date().toISOString().slice(0, 10)}.pdf`); } finally { setBusy(false); }
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2 items-end">
        <label className={lbl}>Company<select value={company} onChange={e => setCompany(e.target.value)} style={inp}><option value="">Both companies</option>{d.companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <a href={`/api/assets/insurance?format=xlsx${company ? `&company=${company}` : ""}`} style={{ ...btnMain, textDecoration: "none" }}>Download spreadsheet</a>
        <button type="button" disabled={busy} onClick={() => void pdf()} style={btn}>{busy ? "Making the PDF…" : "Download PDF"}</button>
      </div>
      <p className="text-sm m-0 text-white">{d.rows.length} items · total replacement value <strong>{fmtMoney(d.total)}</strong> before VAT</p>
      {d.missingValue > 0 && <p className="text-sm m-0 rounded-lg border p-3" style={{ borderColor: "#8A5A00", color: "#FFF3D6", background: "rgba(138,90,0,0.25)" }}>{d.missingValue} item{d.missingValue === 1 ? " has" : "s have"} no replacement value yet. Open each from the register and fill it in before sending the list.</p>}
      <div className="overflow-x-auto rounded-lg border" style={card}>
        <table className="w-full text-sm">
          <thead><tr className="text-left" style={muted}>{["Asset no.", "Company", "Type", "Item", "Make and model", "Serial", "Where", "Replacement value"].map(h => <th key={h} className="py-2 px-3 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {d.rows.map(r => (
              <tr key={r.number} style={{ borderTop: "1px solid #22307A" }} className="text-white">
                <td className="py-2 px-3"><a href={`/assets/${encodeURIComponent(r.number)}`} style={{ color: "#C9D2F0" }}>{r.number}</a></td>
                <td className="py-2 px-3">{r.company}</td><td className="py-2 px-3">{r.type}</td><td className="py-2 px-3">{r.name}</td>
                <td className="py-2 px-3">{r.makeModel}</td><td className="py-2 px-3">{r.serial}</td><td className="py-2 px-3">{r.location}</td>
                <td className="py-2 px-3 text-right">{r.replacementValue != null ? fmtMoney(r.replacementValue) : <span style={{ color: "#F2C46B" }}>Not set</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
