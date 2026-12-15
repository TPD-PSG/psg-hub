"use client";

// Assets (15 Dec 2026): the register, with search (a scanner can type a label straight in), company,
// type and status filters, and labels for the ticked ones.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ASSET_STATUS, ASSET_TYPES } from "@/lib/assetsCore";
import { AssetTable, btn, btnMain, companyShort, inp, type AssetRow, type CompanyOpt } from "./ui";

type Data = { assets: AssetRow[]; counts: Record<string, number>; companies: CompanyOpt[]; locations: string[]; seeValue: boolean };
const STATUS_FILTERS: [string, string][] = [["current", "On the register"], ...Object.entries(ASSET_STATUS), ["noHolder", "Laptops and phones with no one named"], ["all", "Everything"]];

export default function AssetList() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [company, setCompany] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("current");
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams({ q, status, ...(company ? { company } : {}), ...(type ? { type } : {}) });
      fetch(`/api/assets?${p}`).then(r => (r.ok ? r.json() : Promise.reject())).then(j => { setData(j); setFailed(false); }).catch(() => setFailed(true));
    }, 250);
    return () => clearTimeout(t);
  }, [q, company, type, status]);
  const go = (e: React.FormEvent) => { e.preventDefault(); if (data?.assets.length === 1) router.push(`/assets/${encodeURIComponent(data.assets[0].number)}`); };
  const pick = (id: number) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const shown = data?.assets ?? [];
  const labelIds = picked.size ? [...picked] : shown.map(a => a.id);
  const sel: React.CSSProperties = { ...inp, width: "auto", maxWidth: 220 };
  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={go} className="flex gap-2 flex-wrap items-center">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Scan a label, or type a number, name, serial or place" aria-label="Find an asset" style={{ ...inp, maxWidth: 380 }} />
        <select value={company} onChange={e => setCompany(e.target.value)} aria-label="Company" style={sel}>
          <option value="">Both companies</option>
          {data?.companies.map(c => <option key={c.id} value={c.id}>{companyShort(c)}</option>)}
        </select>
        <select value={type} onChange={e => setType(e.target.value)} aria-label="Type" style={sel}>
          <option value="">Every type</option>
          {Object.entries(ASSET_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Status" style={sel}>
          {STATUS_FILTERS.map(([k, l]) => <option key={k} value={k}>{l}{data ? ` (${data.counts[k] ?? 0})` : ""}</option>)}
        </select>
        <span className="flex gap-2 ml-auto">
          {shown.length > 0 && <a href={`/assets/labels?ids=${labelIds.slice(0, 500).join(",")}`} target="_blank" rel="noreferrer" className="no-underline" style={btn}>Print {picked.size ? `${picked.size} ticked` : "these"} labels</a>}
          <Link href="/assets/new" className="no-underline" style={btnMain}>Add an asset</Link>
        </span>
      </form>
      {data && data.counts.noHolder > 0 && status !== "noHolder" && (
        <p className="text-sm m-0 rounded-lg border p-3" style={{ borderColor: "#8A5A00", color: "#FFF3D6", background: "rgba(138,90,0,0.25)" }}>
          {data.counts.noHolder} laptop{data.counts.noHolder === 1 ? "" : "s"} or phone{data.counts.noHolder === 1 ? "" : "s"} in use with no one named as having {data.counts.noHolder === 1 ? "it" : "them"}. <button type="button" onClick={() => setStatus("noHolder")} className="underline font-bold" style={{ background: "none", border: 0, color: "inherit" }}>Show them</button> and issue each to the person who has it, or mark it Spare.
        </p>
      )}
      {failed ? <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Assets couldn&apos;t be loaded. They&apos;re for PSG and TWS staff.</p>
        : !data ? <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Loading…</p>
        : <>
            <AssetTable assets={shown} picked={picked} onPick={pick} empty={q ? "Nothing matches." : data.counts.all ? "Nothing with these filters." : "No assets yet. Add one, or import a spreadsheet."} />
            <p className="text-xs m-0" style={{ color: "var(--psg-muted)" }}>{shown.length} shown. Tick some to print just their labels.</p>
          </>}
    </div>
  );
}
