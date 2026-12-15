"use client";

// Assets stage 5 (15 Dec 2026): the workshop's tool cage and assets, in the space's own look.
import Link from "next/link";
import { useEffect, useState } from "react";
import { fmtDateTime } from "@/lib/format";
import { ASSET_STATUS, ASSET_TYPES } from "@/lib/assetsCore";
import { card, h2, input, link, muted } from "@/lib/twsUi";

type Row = { id: number; number: string; name: string; type: string; status: string; location: string | null; machineId?: number | null; issues: { personName: string; cage?: boolean }[] };
type Out = { id: number; personName: string; issuedAt: string; asset: { id: number; number: string; name: string } };

export default function SpaceAssets({ entityId }: { entityId: number }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [out, setOut] = useState<Out[]>([]);
  const [q, setQ] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    Promise.all([
      fetch(`/api/assets?company=${entityId}&status=current`).then(r => (r.ok ? r.json() : Promise.reject())),
      fetch("/api/assets/cage").then(r => (r.ok ? r.json() : { out: [] })),
    ]).then(([a, c]) => { setRows(a.assets); setOut(c.entityId === entityId ? c.out : []); }).catch(() => setFailed(true));
  }, [entityId]);
  if (failed) return <p className="text-sm" style={{ color: "#B3261E" }}>Assets didn&apos;t load. Refresh to try again.</p>;
  if (!rows) return <p className="text-sm" style={muted}>Loading…</p>;
  const s = q.trim().toLowerCase();
  const shown = rows.filter(r => !s || [r.number, r.name, r.location, r.issues[0]?.personName].some(x => x?.toLowerCase().includes(s)));
  return (
    <>
      <section style={card} className="flex flex-col gap-2" aria-label="Tool cage">
        <h2 style={h2}>Out of the tool cage</h2>
        {out.length ? (
          <ul className="m-0 pl-4 text-sm">
            {out.map(o => <li key={o.id}><Link href={`/assets/${o.asset.number}`} style={link}>{o.asset.number} {o.asset.name}</Link>: <strong>{o.personName}</strong> <span style={muted}>since {fmtDateTime(o.issuedAt)}</span></li>)}
          </ul>
        ) : <p className="text-sm m-0" style={muted}>Everything&apos;s in the cage.</p>}
      </section>
      <section style={card} className="flex flex-col gap-3" aria-label="Assets">
        <div className="flex flex-wrap justify-between gap-2 items-center">
          <h2 style={h2}>All {rows.length} assets</h2>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search number, name, who has it…" style={{ ...input, width: 280 }} aria-label="Search assets" />
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 620 }}>
            <thead><tr className="text-left text-xs" style={muted}><th className="py-1.5 pr-3">Number</th><th className="py-1.5 pr-3">Asset</th><th className="py-1.5 pr-3">Type</th><th className="py-1.5 pr-3">Who has it or where</th><th className="py-1.5">Status</th></tr></thead>
            <tbody>
              {shown.map(r => (
                <tr key={r.id} style={{ borderTop: "1px solid var(--tws-line)" }}>
                  <td className="py-2 pr-3"><Link href={`/assets/${r.number}`} style={{ ...link, fontFamily: "monospace", fontSize: 12 }}>{r.number}</Link></td>
                  <td className="py-2 pr-3"><strong>{r.name}</strong>{r.machineId ? <span className="block text-xs" style={muted}>Workshop machine: induction needed</span> : null}</td>
                  <td className="py-2 pr-3">{ASSET_TYPES[r.type as keyof typeof ASSET_TYPES] ?? r.type}</td>
                  <td className="py-2 pr-3">{r.issues[0] ? <strong>{r.issues[0].personName}</strong> : r.location ?? <span style={muted}>In the cage</span>}</td>
                  <td className="py-2">{ASSET_STATUS[r.status as keyof typeof ASSET_STATUS] ?? r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Link href="/assets" style={link}>Open the Hub&apos;s Assets register (add, labels, checks)</Link>
      </section>
    </>
  );
}
