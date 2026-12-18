"use client";

// My TV screens (stage 4, 14 Dec 2026): put up an announcement on a wall screen ("Fire drill at 2pm"), take it
// down, and change which pages the screen shows. Admins see every screen; others the ones they're named on.
import LinkTv from "@/components/LinkTv";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ANNOUNCE_FOR, ANNOUNCE_MAX, TV_PAGES } from "@/lib/tvScreenCore";

const card = "rounded-xl border p-4";
const cardStyle = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "text-sm rounded border px-2 py-1.5 bg-transparent text-white";
const inpStyle = { borderColor: "rgba(255,255,255,0.2)" };
const btn = "text-sm px-3 py-1.5 rounded border";
const btnStyle = { borderColor: "rgba(255,255,255,0.25)", color: "#fff" };
const accent = { ...btnStyle, backgroundColor: "var(--psg-accent, #4f7cff)", borderColor: "transparent" };

type Screen = {
  id: number; name: string; placeLabel: string; token: string | null; pages: string[]; secondsPerPage: number; showMoney: boolean;
  announcement: string | null; announcementUntil: string | null; announcementBy: string | null; announcementOn: boolean;
};
const until = (iso: string | null) => (iso ? `until ${new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "until it's taken down");

export default function MyScreens() {
  const [screens, setScreens] = useState<Screen[]>([]);
  const [admin, setAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/tv-screens").catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setLoading(false);
    if (!r?.ok || !j) return setError(j?.error ?? "Your screens didn't load. Try again.");
    setScreens(j.screens); setAdmin(!!j.admin);
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  return (
    <div className="max-w-3xl">
      <h1 className="text-xl font-semibold text-white mb-1">My TV screens</h1>
      <p className="text-sm mb-4" style={muted}>
        Put a message up on a wall screen, take it down, and choose which pages it shows.
        {admin && <> Setting up screens, their links and where they are is in <Link href="/admin/tv-screens" className="underline">Admin › TV screens</Link>.</>}
      </p>
      {error && <p className="text-sm mb-3" style={{ color: "#f28b82" }}>{error}</p>}
      {loading ? <p className="text-sm" style={muted}>Loading…</p> : screens.length === 0 ? (
        <p className="text-sm" style={muted}>You don&apos;t look after any TV screens. An admin can add you to one in Admin › TV screens.</p>
      ) : (
        <div className="flex flex-col gap-3">{screens.map(s => <ScreenCard key={s.id} s={s} onSaved={load} />)}</div>
      )}
    </div>
  );
}

function ScreenCard({ s, onSaved }: { s: Screen; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [forKey, setForKey] = useState<string>("today");
  const [pages, setPages] = useState(s.pages);
  const [seconds, setSeconds] = useState(s.secondsPerPage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changed = JSON.stringify(pages) !== JSON.stringify(s.pages) || seconds !== s.secondsPerPage;

  async function send(body: unknown) {
    setBusy(true); setError("");
    const r = await fetch(`/api/tv-screens/${s.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setBusy(false);
    if (!r?.ok) { setError(j?.error ?? "That didn't save. Try again."); return; }
    setText(""); onSaved();
  }
  const toggle = (k: string) => setPages(p => (p.includes(k) ? p.filter(x => x !== k) : [...p, k]));

  return (
    <div className={card} style={cardStyle}>
      <div className="flex items-baseline gap-2 mb-3">
        <span className="text-white font-semibold">{s.name}</span>
        <span className="text-sm" style={muted}>· {s.placeLabel}</span>
        {s.token && <a href={`/tv/${s.token}`} target="_blank" rel="noreferrer" className="ml-auto text-sm underline" style={muted}>Open the screen</a>}
      </div>
      <div className="mb-3"><LinkTv screenId={s.id} screenName={s.name} /></div>

      {s.announcementOn ? (
        <div className="rounded-lg p-3 mb-3" style={{ backgroundColor: "rgba(79,124,255,0.15)" }}>
          <div className="text-white">{s.announcement}</div>
          <div className="text-xs mt-1" style={muted}>Up now, {until(s.announcementUntil)}{s.announcementBy ? ` · by ${s.announcementBy}` : ""}</div>
          <button type="button" disabled={busy} onClick={() => send({ clear: true })} className={`${btn} mt-2`} style={btnStyle}>Take it down</button>
        </div>
      ) : (
        <div className="mb-3">
          <label className="text-sm flex flex-col gap-1"><span style={muted}>Announcement</span>
            <textarea className={inp} style={inpStyle} rows={2} maxLength={ANNOUNCE_MAX} value={text} placeholder="e.g. Fire alarm test at 2pm today: no need to leave the building" onChange={e => setText(e.target.value)} /></label>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <select className={inp} style={inpStyle} value={forKey} onChange={e => setForKey(e.target.value)}>
              {ANNOUNCE_FOR.map(o => <option key={o.key} value={o.key} style={{ color: "#000" }}>{o.label}</option>)}
            </select>
            <button type="button" disabled={busy || !text.trim()} onClick={() => send({ announcement: text, for: forKey })} className={btn} style={accent}>Put it up</button>
            <span className="text-xs ml-auto" style={muted}>{text.length}/{ANNOUNCE_MAX}</span>
          </div>
        </div>
      )}

      <details>
        <summary className="text-sm cursor-pointer" style={muted}>Pages ({s.pages.length}) and timing</summary>
        <div className="flex flex-col gap-1.5 mt-2">
          {TV_PAGES.filter(p => p.ready && !("officeOnly" in p)).map(p => (
            <label key={p.key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={pages.includes(p.key)} onChange={() => toggle(p.key)} />
              <span className="text-white">{p.label}</span><span style={muted}>· {p.note}</span>
            </label>
          ))}
          <label className="flex items-center gap-2 text-sm mt-1"><span style={muted}>Seconds on each page</span>
            <input type="number" min={5} max={600} className={`${inp} w-20`} style={inpStyle} value={seconds} onChange={e => setSeconds(Number(e.target.value))} /></label>
          {changed && <div><button type="button" disabled={busy} onClick={() => send({ pages, secondsPerPage: seconds })} className={btn} style={accent}>Save pages</button></div>}
        </div>
      </details>
      {error && <p className="text-sm mt-2" style={{ color: "#f28b82" }}>{error}</p>}
    </div>
  );
}
