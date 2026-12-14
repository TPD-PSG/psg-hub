"use client";
// "Add to Outlook or your phone" (14 Dec 2026): a private link to your Hub calendar. The link is only
// shown when it's made; a new link stops the old one.
import { useEffect, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";

export default function CalendarFeedButton() {
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState<boolean | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || on !== null) return;
    fetch("/api/calendar/feed-link").then(r => (r.ok ? r.json() : null)).then(d => setOn(!!d?.on)).catch(() => setOn(false));
  }, [open, on]);

  async function make() {
    if (on && !(await confirmDialog("Make a new link? The old one stops working, so any calendar using it stops updating."))) return;
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/calendar/feed-link", { method: "POST" });
      const d = await r.json();
      if (!r.ok || !d.url) throw new Error();
      setUrl(d.url); setOn(true);
    } catch { setMsg("Couldn't make the link. Try again."); }
    finally { setBusy(false); }
  }
  async function off() {
    if (!(await confirmDialog("Turn your calendar link off? Calendars using it stop updating."))) return;
    setBusy(true);
    await fetch("/api/calendar/feed-link", { method: "DELETE" }).catch(() => null);
    setBusy(false); setOn(false); setUrl(null);
  }
  async function copy() {
    if (!url) return;
    try { await navigator.clipboard.writeText(url); setMsg("Copied"); } catch { setMsg("Select the link and copy it"); }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="px-2 py-1 rounded border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)" }}
        title="Show your Hub calendar in Outlook, or on your phone">📅 Add to Outlook or phone</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setOpen(false)}>
          <div role="dialog" aria-label="Calendar link" className="w-full max-w-lg rounded-xl border p-5 space-y-3 text-sm" onClick={e => e.stopPropagation()}
            style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)", color: "var(--psg-text, #e5e7eb)" }}>
            <h2 className="text-base font-semibold text-white">Your Hub calendar in Outlook or on your phone</h2>
            <p style={{ color: "var(--psg-muted)" }}>A private link that shows what your Calendar shows you: key dates, performances, tour stops, tasks, meetings and leave. It updates on its own, usually within the hour. Anyone with the link can see it, so keep it to yourself.</p>
            {url ? (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <input readOnly value={url} onFocus={e => e.currentTarget.select()} aria-label="Your calendar link" className="flex-1 min-w-0 rounded border px-2 py-1 bg-transparent text-white text-xs font-mono" style={{ borderColor: "var(--psg-card-border)" }} />
                  <button type="button" onClick={copy} className="px-3 py-1 rounded text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Copy</button>
                </div>
                <p className="text-xs" style={{ color: "#fbbf24" }}>This is the only time the link is shown. Copy it now.</p>
                <ul className="text-xs list-disc pl-5 space-y-1" style={{ color: "var(--psg-muted)" }}>
                  <li><b>Outlook:</b> Calendar › Add calendar › Subscribe from web, then paste the link.</li>
                  <li><b>iPhone:</b> Settings › Calendar › Accounts › Add account › Other › Add subscribed calendar.</li>
                  <li><b>Google Calendar:</b> Other calendars › + › From URL (on a computer).</li>
                </ul>
              </div>
            ) : on === null ? <p style={{ color: "var(--psg-muted)" }}>Checking…</p> : on ? (
              <p>Your link is on. If you&apos;ve lost it, make a new one (the old one stops working).</p>
            ) : null}
            {msg && <p className="text-xs" style={{ color: "var(--psg-muted)" }}>{msg}</p>}
            <div className="flex gap-2 justify-end flex-wrap">
              {on && <button type="button" disabled={busy} onClick={off} className="px-3 py-1.5 rounded border disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)" }}>Turn off</button>}
              {on !== null && !url && <button type="button" disabled={busy} onClick={make} className="px-3 py-1.5 rounded text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{on ? "Make a new link" : "Make my link"}</button>}
              <button type="button" onClick={() => setOpen(false)} className="px-3 py-1.5 rounded border" style={{ borderColor: "var(--psg-card-border)" }}>Close</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
