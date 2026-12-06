"use client";
// Marketing stage 1e (6 Dec 2026): a brand's channels with Connect / Disconnect for LinkedIn,
// Facebook and Instagram (admins), the page posted to, the last problem, and a warning 14 days
// before a connection runs out. Facebook and Instagram connect together with one Meta sign-in.
import { useState } from "react";
import { CONNECTION, channelLabel } from "@/lib/marketingCore";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import type { Channel } from "./marketingTypes";

const DIRECT = ["linkedin", "facebook", "instagram"];
const muted = { color: "var(--text-muted, #9ca3af)" };
const days = (d: string | null) => (d ? Math.floor((new Date(d).getTime() - Date.now()) / 86400e3) : null);

export default function ChannelConnect({ brandId, channels, canConnect, onChanged }: { brandId: number; channels: Channel[]; canConnect: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ id: number; value: string } | null>(null);
  async function disconnect(c: Channel) {
    if (!(await confirmDialog(`Disconnect ${channelLabel(c.platform)}? Posts for it will wait until it's connected again.`))) return;
    setBusy(true);
    const r = await fetch(`/api/marketing/connect/${c.platform}?brandId=${brandId}`, { method: "DELETE" });
    setBusy(false);
    if (!r.ok) await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't disconnect it");
    onChanged();
  }
  async function saveAccount(c: Channel, e: React.FormEvent) {
    e.preventDefault();
    if (!edit) return;
    const r = await fetch(`/api/marketing/brands/${brandId}/channels`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform: c.platform, accountId: edit.value.trim() || null }) });
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't save it"); return; }
    setEdit(null); onChanged();
  }
  if (!channels.length) return <span style={muted}>None yet</span>;
  return (
    <div className="space-y-1.5 mt-0.5">
      {channels.map(c => {
        const direct = DIRECT.includes(c.platform);
        const left = c.status === "connected" ? days(c.tokenExpiresAt) : null;
        return (
          <div key={c.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-white">{channelLabel(c.platform)}</span>
            <span className="text-xs" style={{ color: CONNECTION[c.status]?.color }}>({CONNECTION[c.status]?.label ?? c.status}{c.status === "connected" && c.accountName ? `: ${c.accountName}` : ""})</span>
            {!direct && c.platform !== "google_ads" && <span className="text-xs" style={muted}>posted by hand for now</span>}
            {direct && canConnect && (
              <span className="flex gap-2 text-xs">
                <a href={`/api/marketing/connect/${c.platform}?brandId=${brandId}`} className="text-blue-400 hover:text-blue-300">{c.status === "connected" ? "Reconnect" : "Connect"}</a>
                {c.status !== "not_connected" && <button disabled={busy} onClick={() => disconnect(c)} className="text-red-400 hover:text-red-300">Disconnect</button>}
                <button onClick={() => setEdit({ id: c.id, value: c.accountId ?? "" })} className="text-blue-400 hover:text-blue-300" title="The page to post to: the number in its web address. Only needed if your login manages several pages.">{c.accountId ? `Page ${c.accountId}` : "Set page"}</button>
              </span>
            )}
            {edit?.id === c.id && (
              <form onSubmit={e => saveAccount(c, e)} className="w-full flex flex-wrap items-center gap-2 text-xs">
                <label htmlFor={`acct-${c.id}`} style={muted}>Page ID</label>
                <input id={`acct-${c.id}`} autoFocus value={edit.value} onChange={e => setEdit({ ...edit, value: e.target.value })} className="px-2 py-1 bg-transparent border text-white w-40" style={{ borderColor: "var(--border, #374151)" }} />
                <button className="text-blue-400 hover:text-blue-300">Save</button>
                <button type="button" onClick={() => setEdit(null)} style={muted}>Cancel</button>
              </form>
            )}
            {left !== null && left <= 14 && <span className="w-full text-xs text-amber-400">Runs out in {Math.max(left, 0)} day{left === 1 ? "" : "s"}: press Reconnect</span>}
            {direct && c.lastError && <span className="w-full text-xs text-red-400">{c.lastError}</span>}
          </div>
        );
      })}
    </div>
  );
}
