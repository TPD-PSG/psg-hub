"use client";

// Assets stage 5 (15 Dec 2026): on a TWS asset's page. Sign it out of the tool cage to yourself (after
// scanning its label on your phone), and, for a workshop machine, who's inducted and its safety checks.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { fmtDate } from "@/lib/format";
import { btn, btnMain, card, inp, muted, send, type AssetRow } from "./ui";
import type { IssueRow } from "./AssetHolder";

type Panel = {
  machines: { id: number; name: string }[]; cage: boolean;
  machine: null | {
    id: number; name: string; needsInduction: boolean; spaceSlug: string | null; unavailable: string | null; mine: string; mineOk: boolean;
    inducted: { name: string; label: string }[]; checks: { name: string; status: string; due: string | null }[];
  };
};
const TONE: Record<string, string> = { ok: "#7FE0A8", due: "#F2C46B", never: "#F2C46B", overdue: "#FFB4A8", failed: "#FFB4A8" };
const WORD: Record<string, string> = { ok: "OK", due: "Due soon", never: "Needs its first record", overdue: "Overdue", failed: "Failed" };

export default function AssetMachine({ asset, me, open, onChange }: { asset: AssetRow; me: number | null; open: IssueRow | null; onChange: (j: { asset: AssetRow; issues: IssueRow[] }) => void }) {
  const [p, setP] = useState<Panel | null>(null);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const r = await fetch(`/api/assets/${asset.id}/machine`); if (r.ok) setP(await r.json()); }, [asset.id]);
  useEffect(() => {
    let live = true;
    fetch(`/api/assets/${asset.id}/machine`).then(r => (r.ok ? r.json() : null)).then(j => { if (live && j) setP(j); }).catch(() => {});
    return () => { live = false; };
  }, [asset.id]);
  if (!p || (!p.cage && !p.machine && !p.machines.length)) return null;
  const mineOut = open && open.userId === me;

  async function signOut() {
    setBusy(true);
    try { const j = await send(`/api/assets/${asset.id}/cage`, "POST"); if (j) { onChange(j); await load(); } } finally { setBusy(false); }
  }
  async function signIn() {
    setBusy(true);
    try { const j = await send(`/api/assets/${asset.id}/return`, "POST", { condition: "good", notes: "Back in the tool cage" }); if (j) onChange(j); } finally { setBusy(false); }
  }
  async function link(id: number | null) { const j = await send(`/api/assets/${asset.id}/machine`, "PUT", { machineId: id }); if (j) { setP(j); setPick(""); } }

  const m = p.machine;
  return (
    <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Workshop">
      <h2 className="text-lg font-bold text-white m-0">{m ? `Workshop machine: ${m.name}` : "Tool cage"}</h2>
      {p.cage && !["disposed", "lost"].includes(asset.status) && (
        <div className="flex flex-wrap gap-2 items-center">
          {!open && <button type="button" disabled={busy || (!!m && (!m.mineOk || !!m.unavailable))} onClick={() => void signOut()} style={{ ...btnMain, fontSize: 16, padding: "10px 18px" }}>Sign out to me</button>}
          {mineOut && <button type="button" disabled={busy} onClick={() => void signIn()} style={{ ...btnMain, fontSize: 16, padding: "10px 18px" }}>Back in the cage</button>}
          {open && !mineOut && <span className="text-sm text-white">{open.personName} has it{open.cage ? " (signed out from the cage)" : ""}.</span>}
          {!open && m && !m.mineOk && <span className="text-sm" style={{ color: "#FFB4A8" }}>You&apos;re not inducted on this machine ({m.mine.toLowerCase()}). A trainer records it in TWS › Safety.</span>}
        </div>
      )}
      {m && (
        <>
          {m.unavailable && <p className="text-sm m-0 font-bold" style={{ color: "#FFB4A8" }}>Don&apos;t use it: {m.unavailable}.</p>}
          {m.needsInduction ? (
            <p className="text-sm m-0" style={muted}>Inducted: {m.inducted.length ? m.inducted.map(i => `${i.name}${i.label !== "Inducted" ? ` (${i.label.toLowerCase()})` : ""}`).join(", ") : "no one yet"}. You: <span className="text-white">{m.mine}</span>.</p>
          ) : <p className="text-sm m-0" style={muted}>No induction needed.</p>}
          {m.checks.length > 0 && (
            <ul className="m-0 pl-4 text-sm">
              {m.checks.map((c, i) => <li key={i} className="text-white">{c.name}: <span style={{ color: TONE[c.status] }}>{WORD[c.status] ?? c.status}</span>{c.due ? ` · due ${fmtDate(c.due)}` : ""}</li>)}
            </ul>
          )}
          <span className="text-xs" style={muted}>Its inductions and safety checks are kept in {m.spaceSlug ? <Link href={`/spaces/${m.spaceSlug}/safety`} style={{ color: "#C9D2F0" }}>the workshop&apos;s Safety page</Link> : "the workshop's Safety page"}. <button type="button" onClick={() => void link(null)} className="underline" style={{ background: "none", border: 0, color: "#C9D2F0" }}>Unlink</button></span>
        </>
      )}
      {!m && p.machines.length > 0 && (
        <span className="flex flex-wrap gap-2 items-center">
          <select value={pick} onChange={e => setPick(e.target.value)} style={{ ...inp, width: 280 }} aria-label="Workshop machine this asset is">
            <option value="">Is this a workshop machine? Pick it…</option>
            {p.machines.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <button type="button" disabled={!pick} onClick={() => void link(Number(pick))} style={btn}>Link</button>
        </span>
      )}
    </section>
  );
}
