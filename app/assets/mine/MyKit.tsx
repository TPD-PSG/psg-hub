"use client";

// Assets stage 3 (15 Dec 2026): your kit. Anything not signed for yet shows the use policy, a signature
// box and the "I agree" tick.
import Link from "next/link";
import { useEffect, useState } from "react";
import SignaturePad from "@/components/SignaturePad";
import { fmtDate } from "@/lib/format";
import { card, muted, send, typeLabel } from "../ui";

type Kit = {
  id: number; personName: string; issuedAt: string; issuedByName: string | null; dueBack: string | null; notes: string | null; signedAt: string | null; policy: { version: number } | null; cage?: boolean;
  asset: { id: number; number: string; name: string; type: string; make: string | null; model: string | null; serial: string | null; entity: { name: string; shortName: string | null } };
};
type Data = { kit: Kit[]; policy: { version: number; text: string; publishedAt: string } };

function SignFor({ k, policy, onDone }: { k: Kit; policy: Data["policy"]; onDone: (kit: Kit[]) => void }) {
  const [sig, setSig] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  async function sign() {
    setBusy(true);
    try { const j = await send(`/api/asset-issues/${k.id}/sign`, "POST", { signature: sig, agreed }); if (j) onDone(j.kit); }
    finally { setBusy(false); }
  }
  return (
    <div className="flex flex-col gap-2 mt-2">
      <details open>
        <summary className="text-sm cursor-pointer text-white font-semibold">IT and equipment use policy (version {policy.version})</summary>
        <div className="text-sm whitespace-pre-wrap mt-2 p-3 rounded" style={{ ...muted, background: "rgba(255,255,255,0.04)", maxHeight: 320, overflowY: "auto" }}>{policy.text}</div>
      </details>
      <SignaturePad label="Your signature" onChange={setSig} mine />
      <label className="text-sm flex items-center gap-2 text-white"><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />I have read and agree to the use policy</label>
      <button type="button" disabled={busy || !sig || !agreed} onClick={() => void sign()} className="px-4 py-2 rounded font-bold self-start" style={{ background: "#C9D2F0", color: "#10184A" }}>{busy ? "Saving…" : `Sign for ${k.asset.number}`}</button>
    </div>
  );
}

export default function MyKit() {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch("/api/assets/mine").then(r => (r.ok ? r.json() : Promise.reject())).then(setData).catch(() => setFailed(true));
  }, []);
  if (failed) return <p className="text-sm" style={{ color: "#FFB4A8" }}>Your kit didn&apos;t load. Refresh to try again.</p>;
  if (!data) return <p className="text-sm" style={muted}>Loading…</p>;
  if (!data.kit.length) return <p className="text-sm" style={muted}>No company kit is issued to you.</p>;
  return (
    <div className="flex flex-col gap-3">
      {data.kit.map(k => (
        <section key={k.id} className="rounded-lg border p-4" style={card}>
          <div className="flex flex-wrap justify-between gap-2">
            <div>
              <Link href={`/assets/${k.asset.number}`} className="font-bold text-white">{k.asset.number} · {k.asset.name}</Link>
              <p className="text-sm m-0" style={muted}>{typeLabel(k.asset.type)}{k.asset.make || k.asset.model ? ` · ${[k.asset.make, k.asset.model].filter(Boolean).join(" ")}` : ""}{k.asset.serial ? ` · serial ${k.asset.serial}` : ""} · {k.asset.entity.shortName ?? k.asset.entity.name}</p>
              <p className="text-sm m-0" style={muted}>Issued {fmtDate(k.issuedAt)}{k.issuedByName ? ` by ${k.issuedByName}` : ""}{k.dueBack ? `, due back ${fmtDate(k.dueBack)}` : ""}{k.notes ? `. ${k.notes}` : ""}</p>
            </div>
            {k.cage ? <span className="text-sm" style={muted}>From the tool cage: put it back when you&apos;re done</span> : k.signedAt ? <span className="text-sm" style={{ color: "#7FE0A8" }}>Signed for {fmtDate(k.signedAt)} (policy v{k.policy?.version})</span> : <span className="text-sm font-bold" style={{ color: "#F2C46B" }}>Sign for this</span>}
          </div>
          {!k.signedAt && !k.cage && <SignFor k={k} policy={data.policy} onDone={kit => setData(d => d && { ...d, kit })} />}
        </section>
      ))}
    </div>
  );
}
