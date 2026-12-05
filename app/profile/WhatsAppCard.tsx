"use client";
// My notifications → Settings → WhatsApp: your mobile number and whether the Hub may message you there (1 Dec 2026).
import { useState } from "react";

export default function WhatsAppCard({ initial, onChange }: { initial: { mobile: string | null; whatsappOptIn: boolean; whatsappAvailable?: boolean }; onChange?: (d: { mobile: string | null; whatsappOptIn: boolean }) => void }) {
  const [mobile, setMobile] = useState(initial.mobile ?? "");
  const [optIn, setOptIn] = useState(initial.whatsappOptIn);
  const [saved, setSaved] = useState(initial.mobile ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(body: { mobile?: string; whatsappOptIn?: boolean }) {
    setBusy(true); setMsg(null);
    let r: Response;
    try {
      r = await fetch("/api/users/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch {
      setBusy(false);
      return setMsg({ ok: false, text: "Couldn't reach the Hub. Check your connection and try again." });
    }
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: d.error ?? "Couldn't save" }); return; }
    setMobile(d.mobile ?? ""); setSaved(d.mobile ?? ""); setOptIn(d.whatsappOptIn);
    onChange?.({ mobile: d.mobile ?? null, whatsappOptIn: d.whatsappOptIn });
    setMsg({ ok: true, text: "Saved" });
  }

  const inpStyle = { backgroundColor: "rgba(255,255,255,0.05)", borderColor: "rgba(255,255,255,0.15)" };
  return (
    <div className="rounded-xl border p-6" style={{ backgroundColor: "var(--tws-card-bg, var(--psg-card-bg))", borderColor: "var(--tws-card-border, var(--psg-card-border))" }}>
      <h2 className="text-sm font-semibold text-white mb-1">WhatsApp</h2>
      <p className="text-xs mb-4" style={{ color: "var(--psg-muted)" }}>
        Get chosen notifications on WhatsApp as well. Choose which ones in the table below.
        {initial.whatsappAvailable === false && " WhatsApp isn't switched on for the Hub yet; you can add your number now, ready."}
      </p>
      <form onSubmit={e => { e.preventDefault(); save({ mobile }); }} className="flex gap-2 items-end flex-wrap">
        <div className="flex-1 min-w-[180px]">
          <label htmlFor="wa-mobile" className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Mobile number</label>
          <input id="wa-mobile" type="tel" autoComplete="tel" placeholder="07700 900123" value={mobile} onChange={e => setMobile(e.target.value)}
            className="w-full border rounded px-3 py-2 text-sm text-white" style={inpStyle} maxLength={30} />
        </div>
        <button type="submit" disabled={busy || mobile.trim() === saved} className="text-sm px-3 py-2 rounded border text-white hover:bg-white/10 disabled:opacity-50" style={{ borderColor: "rgba(255,255,255,0.2)" }}>Save number</button>
      </form>
      <label className="flex items-center gap-2 mt-4 text-sm text-white">
        <input type="checkbox" checked={optIn} disabled={busy || !saved} onChange={e => save({ whatsappOptIn: e.target.checked })} />
        Send me WhatsApp messages
      </label>
      {!saved && <p className="text-xs mt-1" style={{ color: "var(--psg-muted)" }}>Add your number first.</p>}
      {msg && <p role="status" className="text-xs mt-2" style={{ color: msg.ok ? "#4ade80" : "#f87171" }}>{msg.text}</p>}
    </div>
  );
}
