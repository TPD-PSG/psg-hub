"use client";
// Marketing › Overview: the SocialPilot switch-over (stage 3e, 6 Dec 2026). Each connected
// LinkedIn, Facebook and Instagram account's clean month of direct posting. When all are through,
// cancel the subscription in SocialPilot itself and press "SocialPilot is cancelled" (admins); the
// SocialPilot link then goes from the Marketing page.
import { useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { channelShort } from "@/lib/marketingCore";
import { card, muted } from "./marketingTypes";

type Account = { brandId: number; brand: string; channel: string; cleanDays: number; ready: boolean; note: string };
type State = { accounts: Account[]; ready: boolean; summary: string; cleanDays: number; cancelledAt: string | null; cancelledBy: string | null; admin: boolean };

export default function SwitchOverCard() {
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/marketing/switch-over").then(r => (r.ok ? r.json() : null)).then(x => { if (x) setS(x); }).catch(() => {}); }, []);

  async function mark(cancelled: boolean) {
    const ask = cancelled
      ? (s?.ready ? "Have you cancelled the subscription in SocialPilot? The SocialPilot link then goes from the Marketing page." : "Direct posting hasn't had its clean month on every account yet. Say SocialPilot is cancelled anyway?")
      : "Put the SocialPilot link back (SocialPilot is still running)?";
    if (!(await confirmDialog(ask))) return;
    setBusy(true);
    const r = await fetch("/api/marketing/switch-over", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cancelled }) });
    setBusy(false);
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(x.error ?? "Couldn't change it"); return; }
    setS(x);
    window.location.reload(); // the page header shows or hides the SocialPilot link
  }

  if (!s) return null;
  if (s.cancelledAt) {
    return s.admin ? (
      <p className="text-xs" style={muted}>SocialPilot cancelled {new Date(s.cancelledAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}{s.cancelledBy ? ` (${s.cancelledBy})` : ""}: everything posts from the Hub. <button disabled={busy} onClick={() => mark(false)} className="text-blue-400 disabled:opacity-50">Undo</button></p>
    ) : null;
  }
  return (
    <div className="border p-5 space-y-3 text-sm" style={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-white">Switching off SocialPilot</h2>
        {s.admin && <button disabled={busy} onClick={() => mark(true)} className={`px-3 py-1.5 font-medium disabled:opacity-50 ${s.ready ? "text-white" : "text-blue-400"}`} style={s.ready ? { backgroundColor: "var(--psg-blue)" } : undefined}>SocialPilot is cancelled</button>}
      </div>
      <p style={muted}>SocialPilot keeps running until every connected account has posted from the Hub for {s.cleanDays} days with no failed post. {s.summary}</p>
      {s.ready && <p className="text-green-400">Cancel the subscription in SocialPilot&apos;s own billing page (the Hub doesn&apos;t touch it), then press SocialPilot is cancelled.</p>}
      {s.accounts.length > 0 && (
        <ul className="space-y-1.5">
          {s.accounts.map(a => (
            <li key={`${a.brandId}-${a.channel}`} className="flex items-center gap-3">
              <span className="w-40 shrink-0 text-white truncate">{a.brand} · {channelShort(a.channel)}</span>
              <span className="h-1.5 w-32 shrink-0 bg-white/10" aria-hidden><span className="block h-full" style={{ width: `${Math.min(100, (a.cleanDays / s.cleanDays) * 100)}%`, backgroundColor: a.ready ? "#10b981" : "#3b82f6" }} /></span>
              <span className="text-xs" style={a.ready ? { color: "#10b981" } : muted}>{a.note}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
