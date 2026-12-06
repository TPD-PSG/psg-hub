"use client";
// A production's "Marketing sign-off" tick (6 Dec 2026, Marketing module). Only people with the
// Marketing section see it (the API refuses everyone else, and then nothing shows). The producer
// owns the design, so this production's photos stay "awaiting client" until it's ticked.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";

type State = { signedOffAt: string | null; by: string | null; assets: number; waiting: number; request: { toEmail: string; lastSentAt: string } | null };

export default function MarketingSignOff({ productionId }: { productionId: number }) {
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    fetch(`/api/marketing/signoff?productionId=${productionId}`).then(r => (r.ok ? r.json() : null)).then(setS).catch(() => {});
  }, [productionId]);
  useEffect(() => { load(); }, [load]);
  if (!s) return null;

  async function toggle(on: boolean) {
    if (!(await confirmDialog(on
      ? "Record that the client has signed off this production's photos for PSG's marketing? Its photos will be marked cleared."
      : "Take the Marketing sign-off off? Its cleared photos go back to awaiting client."))) return;
    setBusy(true);
    const r = await fetch("/api/marketing/signoff", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productionId, signedOff: on }) });
    setBusy(false);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't change it"); return; }
    load();
  }

  return (
    <label className="inline-flex items-center gap-2 text-xs mt-2" style={{ color: "var(--psg-muted)" }} title="The producer owns the design: its photos are only used in PSG's marketing once this is ticked">
      <input type="checkbox" className="w-3.5 h-3.5" checked={!!s.signedOffAt} disabled={busy} onChange={e => toggle(e.target.checked)} />
      <span>
        Marketing sign-off
        {s.signedOffAt
          ? ` · ${new Date(s.signedOffAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}${s.by ? ` by ${s.by}` : ""}`
          : s.waiting ? ` · ${s.waiting} photo${s.waiting === 1 ? "" : "s"} waiting${s.request ? ", client asked" : ""}` : " · not given"}
      </span>
    </label>
  );
}
