"use client";

// Link a TV by the code it shows at hub…/tv (18 Dec 2026): used in Admin › TV screens and My TV screens
import { useState } from "react";

export default function LinkTv({ screenId, screenName }: { screenId: number; screenName: string }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function link(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(`/api/tv-screens/${screenId}/pair`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg({ ok: false, text: j.error ?? "That didn't work. Try again." }); return; }
      setMsg({ ok: true, text: `Linked. The TV will show ${screenName} in a few seconds.` }); setCode("");
    } finally { setBusy(false); }
  }

  if (!open) return <button type="button" onClick={() => setOpen(true)} className="text-sm px-3 py-1.5 rounded border" style={{ borderColor: "rgba(255,255,255,0.25)", color: "#fff" }}>Link a TV</button>;
  return (
    <form onSubmit={link} className="w-full rounded-lg p-3 mt-2 space-y-2" style={{ backgroundColor: "rgba(255,255,255,0.05)" }}>
      <p className="text-sm" style={{ color: "var(--psg-muted)" }}>On the TV&apos;s browser, go to <b className="text-white">hub.production-solutions.group/tv</b>. Type the code it shows here.</p>
      <div className="flex flex-wrap gap-2 items-center">
        <input aria-label={`Code shown on the TV for ${screenName}`} value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="ABC 123" maxLength={9} autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false}
          className="rounded px-3 py-1.5 text-lg tracking-widest font-semibold text-white border w-40 uppercase" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }} />
        <button type="submit" disabled={busy || code.replace(/[\s-]/g, "").length !== 6} className="text-sm px-3 py-1.5 rounded text-white disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)" }}>Link</button>
        <button type="button" onClick={() => { setOpen(false); setMsg(null); setCode(""); }} className="text-sm px-2 py-1.5" style={{ color: "var(--psg-muted)" }}>Close</button>
      </div>
      {msg && <p role="status" className={`text-sm ${msg.ok ? "text-green-300" : "text-red-300"}`}>{msg.text}</p>}
    </form>
  );
}
