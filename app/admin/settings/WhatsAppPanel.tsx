"use client";
// Hub Settings → WhatsApp (1 Dec 2026): whether it's set up, this month's messages against the
// limit, which notifications also go by WhatsApp, and a test message to yourself.
import { useEffect, useState } from "react";

export type WhatsAppStatus = {
  configured: boolean; kinds: string[]; cap: number; sentThisMonth: number; failedThisMonth: number; optedIn: number;
  recentFailures: { kind: string; error: string | null; createdAt: string }[];
  catalogue: { key: string; label: string; area: string }[];
};

export default function WhatsAppPanel({ initial }: { initial: WhatsAppStatus | null }) {
  const [s, setS] = useState<WhatsAppStatus | null>(initial);
  const [kinds, setKinds] = useState<string[]>(initial?.kinds ?? []);
  const [cap, setCap] = useState(String(initial?.cap ?? 500));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const take = (d: WhatsAppStatus) => { setS(d); setKinds(d.kinds); setCap(String(d.cap)); };
  useEffect(() => { if (!initial) fetch("/api/admin/whatsapp").then(r => r.ok ? r.json() : null).then(d => d && take(d)); }, [initial]);

  async function call(method: "PATCH" | "POST", body?: object, done = "Saved") {
    setBusy(true); setMsg(null);
    const r = await fetch("/api/admin/whatsapp", { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: d.error ?? "Something went wrong" }); if (d.catalogue) take(d); return; }
    take(d); setMsg({ ok: true, text: done });
  }

  if (!s) return null;
  const areas = [...new Set(s.catalogue.map(k => k.area))];
  const muted = { color: "var(--psg-muted)" };
  return (
    <div className="rounded-xl border p-6 space-y-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <div>
        <h2 className="font-semibold text-white">WhatsApp</h2>
        <p className="text-sm mt-1" style={muted}>
          Chosen notifications also go by WhatsApp to people who add their mobile number and switch it on in My Profile. They still appear in the Hub as usual.
        </p>
      </div>

      <div className="rounded-lg border px-4 py-3 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
        {s.configured
          ? <p className="text-white">✓ Set up. {s.sentThisMonth} of {s.cap} messages sent this month{s.failedThisMonth ? `, ${s.failedThisMonth} failed` : ""}. {s.optedIn} {s.optedIn === 1 ? "person has" : "people have"} switched it on.</p>
          : <p className="text-white">Not switched on yet. Nothing is sent until the WhatsApp settings are added on the server (steps in docs/whatsapp.md). You can choose the notifications now, ready. {s.optedIn} {s.optedIn === 1 ? "person has" : "people have"} added their number.</p>}
        {s.recentFailures.length > 0 && (
          <details className="mt-2"><summary className="cursor-pointer text-xs" style={muted}>Latest failures</summary>
            <ul className="mt-1 text-xs space-y-0.5" style={muted}>
              {s.recentFailures.map((f, i) => <li key={i}>{new Date(f.createdAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}: {s.catalogue.find(k => k.key === f.kind)?.label ?? f.kind} ({f.error ?? "failed"})</li>)}
            </ul>
          </details>
        )}
      </div>

      <fieldset className="space-y-3">
        <legend className="text-xs font-medium mb-1.5" style={muted}>Send these by WhatsApp too</legend>
        {areas.map(area => (
          <div key={area}>
            <div className="text-xs uppercase tracking-wide mb-1" style={muted}>{area}</div>
            <div className="grid gap-1 sm:grid-cols-2">
              {s.catalogue.filter(k => k.area === area).map(k => (
                <label key={k.key} className="flex items-start gap-2 text-sm text-white">
                  <input type="checkbox" className="mt-1" checked={kinds.includes(k.key)} onChange={e => setKinds(v => e.target.checked ? [...v, k.key] : v.filter(x => x !== k.key))} />
                  {k.label}
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>

      <div className="flex items-end gap-3 flex-wrap">
        <div>
          <label htmlFor="wa-cap" className="block text-xs font-medium mb-1" style={muted}>Monthly limit (messages)</label>
          <input id="wa-cap" type="number" min={0} max={100000} value={cap} onChange={e => setCap(e.target.value)} className="w-32 rounded px-3 py-2 text-sm text-white border" style={{ backgroundColor: "rgba(255,255,255,0.05)", borderColor: "rgba(255,255,255,0.15)" }} />
        </div>
        <button disabled={busy} onClick={() => call("PATCH", { kinds, cap: Number(cap) })} className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90 disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Save WhatsApp settings</button>
        {s.configured && <button disabled={busy} onClick={() => call("POST", undefined, "Test sent: check your WhatsApp")} className="border px-4 py-2 rounded text-sm hover:bg-white/5 disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Send me a test</button>}
      </div>
      {msg && <p role="status" className="text-sm" style={{ color: msg.ok ? "#4ade80" : "#f87171" }}>{msg.text}</p>}
    </div>
  );
}
