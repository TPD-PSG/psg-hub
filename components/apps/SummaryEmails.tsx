"use client";

// Your PSG Apps summary emails (13 Dec 2026, wave 2): daily on weekdays and weekly on Mondays, both at 07:30 London.
// Off unless chosen, except admins, who get the daily one until they turn it off. "Send me a test now" sends
// today's to you straight away.
import { useEffect, useState } from "react";
import type { SummaryPrefs } from "@/lib/appsSummaryCore";
import { PageHead, Panel, bad, btnGhost, btnGhostStyle, good, muted } from "./AppsUi";

export default function SummaryEmails() {
  const [prefs, setPrefs] = useState<SummaryPrefs | null>(null);
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/apps/summary", { cache: "no-store" }).then(r => r.json()).then(j => { if (j?.prefs) { setPrefs(j.prefs); setEmail(j.email ?? ""); } else setMsg({ ok: false, text: j?.error ?? "Couldn't load your choice" }); })
      .catch(() => setMsg({ ok: false, text: "Couldn't load your choice" }));
  }, []);

  async function save(next: SummaryPrefs) {
    setSaving(true); setMsg(null);
    const before = prefs;
    setPrefs(next);
    try {
      const r = await fetch("/api/apps/summary", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(next) });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.prefs) { setPrefs(j.prefs); setMsg({ ok: true, text: "Saved" }); } else { setPrefs(before); setMsg({ ok: false, text: j?.error ?? "Couldn't save" }); }
    } catch { setPrefs(before); setMsg({ ok: false, text: "Couldn't save" }); }
    finally { setSaving(false); }
  }

  async function test() {
    setTesting(true); setMsg(null);
    try {
      const r = await fetch("/api/apps/summary/test", { method: "POST" });
      const j = await r.json().catch(() => null);
      setMsg(r.ok ? { ok: true, text: j?.message ?? "Sent" } : { ok: false, text: j?.error ?? "Couldn't send it" });
    } catch { setMsg({ ok: false, text: "Couldn't send it" }); }
    finally { setTesting(false); }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5 w-full">
      <PageHead title="Summary emails" sub="New sign-ups, what's waiting in each app, failed payments, this month's money and any app that's down." />
      <Panel title="Send me" note={email ? `To ${email}, at 07:30 London time.` : undefined}>
        {!prefs ? <p className="text-sm m-0" style={muted}>Loading…</p> : (
          <div className="space-y-2">
            <label className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" className="w-4 h-4 mt-0.5" checked={prefs.daily} disabled={saving} onChange={e => save({ ...prefs, daily: e.target.checked })} />
              <span><span className="text-sm text-white">Daily summary</span><span className="block text-xs" style={muted}>Monday to Friday: the last day.</span></span>
            </label>
            <label className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" className="w-4 h-4 mt-0.5" checked={prefs.weekly} disabled={saving} onChange={e => save({ ...prefs, weekly: e.target.checked })} />
              <span><span className="text-sm text-white">Weekly summary</span><span className="block text-xs" style={muted}>Mondays: the last week.</span></span>
            </label>
          </div>
        )}
        <div className="mt-4 flex items-center gap-3">
          <button type="button" onClick={test} disabled={testing} className={btnGhost} style={{ ...btnGhostStyle, cursor: testing ? "wait" : "pointer" }}>{testing ? "Sending…" : "Send me a test now"}</button>
          {msg && <span className="text-sm" style={msg.ok ? good : bad} role={msg.ok ? "status" : "alert"}>{msg.text}</span>}
        </div>
      </Panel>
      <p className="text-xs" style={muted}>Failed payments also come as a Hub notification as soon as the Hub sees them; choose how in My notifications › Settings (PSG Apps).</p>
    </div>
  );
}
