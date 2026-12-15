"use client";

// Assets stage 3 (15 Dec 2026): who has it, on the asset's page. Issue it (they sign on this screen now,
// or later in the Hub under My kit), hand it on to someone else, or return it with its condition; and
// every time it's been issued, with the signed record.
import Link from "next/link";
import { useState } from "react";
import SignaturePad from "@/components/SignaturePad";
import { RETURN_CONDITIONS } from "@/lib/assetIssueCore";
import { fmtDate } from "@/lib/format";
import { useOptions } from "./AssetForm";
import { btn, btnMain, card, inp, lbl, muted, send, type AssetRow } from "./ui";

export type IssueRow = {
  id: number; userId: number | null; personName: string; issuedAt: string; issuedByName: string | null; dueBack: string | null; notes: string | null; signedAt: string | null;
  returnedAt: string | null; returnedByName: string | null; returnCondition: string | null; returnNotes: string | null; policy: { version: number } | null; cage?: boolean;
};

export default function AssetHolder({ asset, issues, onChange }: { asset: AssetRow; issues: IssueRow[]; onChange: (j: { asset: AssetRow; issues: IssueRow[] }) => void }) {
  const o = useOptions();
  const open = issues.find(i => !i.returnedAt) ?? null;
  const [mode, setMode] = useState<null | "issue" | "return">(null);
  const [f, setF] = useState({ userId: "", personName: "", dueBack: "", notes: "", signNow: true, agreed: false });
  const [sig, setSig] = useState<string | null>(null);
  const [ret, setRet] = useState({ condition: "good", notes: "" });
  const [busy, setBusy] = useState(false);
  const blocked = asset.status === "disposed" || asset.status === "lost";
  const person = f.userId ? o?.staff.find(s => String(s.id) === f.userId)?.name : f.personName;

  async function issue(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const j = await send(`/api/assets/${asset.id}/issue`, "POST", { userId: f.userId || null, personName: f.userId ? null : f.personName, dueBack: f.dueBack || null, notes: f.notes, handOn: !!open, ...(f.signNow ? { signature: sig, agreed: f.agreed } : {}) });
      if (j) { onChange(j); setMode(null); setSig(null); setF({ userId: "", personName: "", dueBack: "", notes: "", signNow: true, agreed: false }); }
    } finally { setBusy(false); }
  }
  async function giveBack(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try { const j = await send(`/api/assets/${asset.id}/return`, "POST", ret); if (j) { onChange(j); setMode(null); setRet({ condition: "good", notes: "" }); } }
    finally { setBusy(false); }
  }

  return (
    <section className="rounded-lg border p-4 flex flex-col gap-3" style={card} aria-label="Who has it">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-white m-0">Who has it</h2>
        {!mode && !blocked && (
          <span className="flex gap-2">
            <button type="button" onClick={() => setMode("issue")} style={btnMain}>{open ? "Hand on to someone else" : "Issue to someone"}</button>
            {open && <button type="button" onClick={() => setMode("return")} style={btn}>It&apos;s come back</button>}
          </span>
        )}
      </div>
      {open ? (
        <p className="text-sm m-0 text-white">
          <strong>{open.personName}</strong> since {fmtDate(open.issuedAt)}{open.dueBack ? `, due back ${fmtDate(open.dueBack)}` : ""}.{" "}
          {open.cage ? <span style={muted}>Signed out from the tool cage.</span> : open.signedAt ? <span style={muted}>Signed for on {fmtDate(open.signedAt)} under use policy v{open.policy?.version} (<a href={`/api/asset-issues/${open.id}/signature`} target="_blank" rel="noreferrer" style={{ color: "#C9D2F0" }}>signature</a>).</span>
            : <span style={{ color: "#F2C46B" }}>Not signed for yet{open.userId ? ": it's in their Waiting on you." : "."}</span>}
        </p>
      ) : <p className="text-sm m-0" style={muted}>No one: it&apos;s {asset.location ? `at ${asset.location}` : "not issued"}.</p>}
      {!open && asset.setAsides?.[0] && (
        <p className="text-sm m-0" style={{ color: "#C9D2F0" }}>Set aside for {asset.setAsides[0].personName}{asset.setAsides[0].startDate ? `, starting ${fmtDate(asset.setAsides[0].startDate)}` : ""}. Issue it to them on the day (see <Link href="/assets/starters" style={{ color: "#C9D2F0" }}>Starters and leavers</Link>).</p>
      )}

      {mode === "issue" && (
        <form onSubmit={issue} className="grid gap-3 p-3 rounded-lg" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", background: "rgba(255,255,255,0.04)" }}>
          <label className={lbl}>To someone on the Hub
            <select value={f.userId} onChange={e => setF(x => ({ ...x, userId: e.target.value }))} style={inp}>
              <option value="">Not on the Hub: type a name</option>
              {o?.staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          {!f.userId && <label className={lbl}>Their name<input value={f.personName} onChange={e => setF(x => ({ ...x, personName: e.target.value }))} style={inp} maxLength={120} required /></label>}
          <label className={lbl}>Due back (optional)<input type="date" value={f.dueBack} onChange={e => setF(x => ({ ...x, dueBack: e.target.value }))} style={inp} /></label>
          <label className={lbl}>Notes<input value={f.notes} onChange={e => setF(x => ({ ...x, notes: e.target.value }))} placeholder="With charger and case" style={inp} maxLength={1000} /></label>
          <label className="text-sm flex items-center gap-2 text-white" style={{ gridColumn: "1 / -1" }}>
            <input type="checkbox" checked={f.signNow} onChange={e => setF(x => ({ ...x, signNow: e.target.checked }))} disabled={!f.userId} />
            {person || "They"} {f.signNow || !f.userId ? "sign" : "will sign"} for it {f.signNow || !f.userId ? "now, on this screen" : "later in the Hub (My kit)"}
          </label>
          {(f.signNow || !f.userId) && (
            <div className="flex flex-col gap-2" style={{ gridColumn: "1 / -1" }}>
              <SignaturePad label={`${person || "Their"} signature`} onChange={setSig} />
              <label className="text-sm flex items-center gap-2 text-white"><input type="checkbox" checked={f.agreed} onChange={e => setF(x => ({ ...x, agreed: e.target.checked }))} />I have read and agree to the <Link href="/assets/policy" target="_blank" style={{ color: "#C9D2F0" }}>IT and equipment use policy</Link></label>
            </div>
          )}
          <span className="flex gap-2" style={{ gridColumn: "1 / -1" }}>
            <button type="submit" disabled={busy || ((f.signNow || !f.userId) && (!sig || !f.agreed))} style={btnMain}>{busy ? "Saving…" : open ? `Hand on to ${person || "them"}` : `Issue to ${person || "them"}`}</button>
            <button type="button" onClick={() => setMode(null)} style={btn}>Cancel</button>
          </span>
        </form>
      )}
      {mode === "return" && (
        <form onSubmit={giveBack} className="flex flex-wrap gap-3 items-end p-3 rounded-lg" style={{ background: "rgba(255,255,255,0.04)" }}>
          <label className={lbl}>Condition
            <select value={ret.condition} onChange={e => setRet(x => ({ ...x, condition: e.target.value }))} style={{ ...inp, width: 160 }}>
              {Object.entries(RETURN_CONDITIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label className={lbl}>{ret.condition === "good" ? "Notes" : "What's wrong (needed)"}<input value={ret.notes} onChange={e => setRet(x => ({ ...x, notes: e.target.value }))} style={{ ...inp, width: 320 }} required={ret.condition !== "good"} maxLength={1000} /></label>
          <button type="submit" disabled={busy} style={btnMain}>Returned</button><button type="button" onClick={() => setMode(null)} style={btn}>Cancel</button>
          <span className="text-xs w-full" style={muted}>Good goes to Spare; damaged or faulty goes to In repair.</span>
        </form>
      )}
      {issues.filter(i => i.returnedAt).length > 0 && (
        <details>
          <summary className="text-xs cursor-pointer" style={muted}>Everyone who has had it ({issues.filter(i => i.returnedAt).length})</summary>
          <ul className="m-0 pl-4 pt-2 text-sm flex flex-col gap-1">
            {issues.filter(i => i.returnedAt).map(i => (
              <li key={i.id}><span className="text-white">{i.personName}</span>: {fmtDate(i.issuedAt)} to {fmtDate(i.returnedAt)}{i.returnCondition ? `, back ${RETURN_CONDITIONS[i.returnCondition as keyof typeof RETURN_CONDITIONS]?.toLowerCase() ?? i.returnCondition}` : ""}{i.returnNotes ? ` (${i.returnNotes})` : ""}{i.signedAt && <> · <a href={`/api/asset-issues/${i.id}/signature`} target="_blank" rel="noreferrer" style={{ color: "#C9D2F0" }}>signed</a></>}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
