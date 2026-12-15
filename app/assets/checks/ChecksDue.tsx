"use client";

// Assets stage 2 (15 Dec 2026): the checks due list, with company and status filters, and logging a result in place.
import Link from "next/link";
import { Fragment, useCallback, useEffect, useState } from "react";
import { STATUS_WORDS, type CheckStatus } from "@/lib/assetChecksCore";
import { fmtDate } from "@/lib/format";
import { CheckBadge, LogForm } from "../CheckBits";
import { btnMain, companyShort, inp, muted, type CompanyOpt } from "../ui";

type Line = { checkId: number; assetId: number; number: string; asset: string; entityId: number; company: string; location: string | null; name: string; often: number; status: CheckStatus; due: string | null; last: string | null; lastPassed: boolean | null; lastBy: string | null };

export default function ChecksDue() {
  const [data, setData] = useState<{ lines: Line[]; companies: CompanyOpt[] } | null>(null);
  const [company, setCompany] = useState("");
  const [show, setShow] = useState<"act" | "all" | CheckStatus>("act");
  const [logging, setLogging] = useState<number | null>(null);
  const load = useCallback(() => { fetch(`/api/assets/checks${company ? `?company=${company}` : ""}`).then(r => (r.ok ? r.json() : null)).then(setData).catch(() => setData(null)); }, [company]);
  useEffect(() => { load(); }, [load]);
  if (!data) return <p className="text-sm" style={muted}>Loading…</p>;
  const n = (s: CheckStatus) => data.lines.filter(l => l.status === s).length;
  const lines = data.lines.filter(l => show === "all" || (show === "act" ? l.status !== "ok" : l.status === show));
  const sel: React.CSSProperties = { ...inp, width: "auto" };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2 items-center">
        <select value={company} onChange={e => setCompany(e.target.value)} aria-label="Company" style={sel}>
          <option value="">Both companies</option>{data.companies.map(c => <option key={c.id} value={c.id}>{companyShort(c)}</option>)}
        </select>
        <select value={show} onChange={e => setShow(e.target.value as typeof show)} aria-label="Which checks" style={sel}>
          <option value="act">Needing something ({data.lines.length - n("ok")})</option>
          {(["failed", "overdue", "due", "never", "ok"] as CheckStatus[]).map(s => <option key={s} value={s}>{STATUS_WORDS[s]} ({n(s)})</option>)}
          <option value="all">Every check ({data.lines.length})</option>
        </select>
      </div>
      {lines.length === 0 ? <p className="text-sm m-0" style={muted}>{data.lines.length ? "Nothing here: every check is in date." : "No checks yet. Assets get their type's checks when they're added (see Types and keepers)."}</p> : (
        <div style={{ overflowX: "auto" }}>
          <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 760 }}>
            <thead><tr className="text-left text-xs" style={{ color: "#7F8BC2" }}><th className="py-1.5 pr-3">Check</th><th className="py-1.5 pr-3">Asset</th><th className="py-1.5 pr-3">Company</th><th className="py-1.5 pr-3">Due</th><th className="py-1.5 pr-3">Last done</th><th className="py-1.5 pr-3">State</th><th className="py-1.5" /></tr></thead>
            <tbody>
              {lines.map(l => (
                <Fragment key={l.checkId}>
                  <tr style={{ borderTop: "1px solid #22307A" }}>
                    <td className="py-2 pr-3 text-white">{l.name}<span className="block text-xs" style={muted}>every {l.often} month{l.often === 1 ? "" : "s"}</span></td>
                    <td className="py-2 pr-3"><Link href={`/assets/${encodeURIComponent(l.number)}`} style={{ color: "#C9D2F0", fontFamily: "monospace", fontSize: 12 }}>{l.number}</Link> {l.asset}{l.location && <span className="block text-xs" style={muted}>{l.location}</span>}</td>
                    <td className="py-2 pr-3">{l.company}</td>
                    <td className="py-2 pr-3">{l.due ? fmtDate(l.due) : "—"}</td>
                    <td className="py-2 pr-3">{l.last ? `${fmtDate(l.last)}${l.lastPassed === false ? " (failed)" : ""}` : "Never"}{l.lastBy && <span className="block text-xs" style={muted}>{l.lastBy}</span>}</td>
                    <td className="py-2 pr-3"><CheckBadge s={l.status} /></td>
                    <td className="py-2">{logging !== l.checkId && <button type="button" onClick={() => setLogging(l.checkId)} style={btnMain}>Log</button>}</td>
                  </tr>
                  {logging === l.checkId && <tr><td colSpan={7} className="pb-3"><LogForm checkId={l.checkId} name={`${l.name}: ${l.number}`} onDone={() => { setLogging(null); load(); }} onCancel={() => setLogging(null)} /></td></tr>}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
