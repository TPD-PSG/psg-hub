"use client";
// My notifications: All (every notification you've been sent, with filters) and Settings (for each
// kind: in the Hub, by email, WhatsApp or Teams). Your settings are yours: if an admin changes the Hub's
// defaults later, what you have here stays as it is.
import { useEffect, useMemo, useRef, useState } from "react";
import WhatsAppCard from "@/app/profile/WhatsAppCard";
import { alertDialog } from "@/components/Dialogs";

type Item = { id: number; title: string; body: string | null; link: string | null; read: boolean; kind: string | null; createdAt: string };
export type Page = { items: Item[]; next: number | null };
type Kind = { key: string; label: string; area: string; locked: boolean; chosen: boolean; hub: boolean; email: boolean; whatsapp: boolean; teams: boolean };
export type Settings = { kinds: Kind[]; email: boolean; whatsapp: boolean; teams: boolean; teamsLinked: boolean; mobile: string | null; whatsappOptIn: boolean; canAllShows?: boolean; showReportsAll?: boolean };

const muted = { color: "var(--tws-muted, var(--psg-muted))" };
const card = { backgroundColor: "var(--tws-card-bg, var(--psg-card-bg))", borderColor: "var(--tws-card-border, var(--psg-card-border))" };
const when = (d: string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

// A dropped connection shows an error and ends the "loading" state.
const offline = () => { void alertDialog("Couldn't reach the Hub. Check your connection and try again."); return null; };

export default function NotificationsView({ tab: startTab, initialPage, initialSettings }: { tab: "all" | "settings"; initialPage: Page | null; initialSettings: Settings | null }) {
  const [tab, setTab] = useState(startTab);
  const go = (t: "all" | "settings") => { setTab(t); const u = new URL(window.location.href); if (t === "settings") u.searchParams.set("tab", "settings"); else u.searchParams.delete("tab"); window.history.replaceState(null, "", u); };
  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h1 className="text-xl font-bold text-white mb-4">My notifications</h1>
      <div role="tablist" className="flex gap-1 mb-5 border-b" style={{ borderColor: card.borderColor }}>
        {(["all", "settings"] as const).map(t => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => go(t)}
            className="px-4 py-2 text-sm font-medium -mb-px border-b-2"
            style={tab === t ? { borderColor: "var(--tws-accent, var(--psg-blue))", color: "white" } : { borderColor: "transparent", ...muted }}>
            {t === "all" ? "All notifications" : "Settings"}
          </button>
        ))}
      </div>
      {tab === "all" ? <History initial={initialPage} areas={[...new Set((initialSettings?.kinds ?? []).map(k => k.area))]} /> : <SettingsTab initial={initialSettings} />}
    </div>
  );
}

function History({ initial, areas }: { initial: Page | null; areas: string[] }) {
  const [items, setItems] = useState<Item[]>(initial?.items ?? []);
  const [next, setNext] = useState<number | null>(initial?.next ?? null);
  const [area, setArea] = useState("");
  const [unread, setUnread] = useState(false);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(!initial);
  const skipFirst = useRef(!!initial); // the first page came with the page

  const url = (before?: number) => {
    const p = new URLSearchParams({ page: "1" });
    if (area) p.set("area", area);
    if (unread) p.set("unread", "1");
    if (q.trim()) p.set("q", q.trim());
    if (before) p.set("before", String(before));
    return `/api/notifications?${p}`;
  };
  useEffect(() => {
    if (skipFirst.current) { skipFirst.current = false; return; }
    const t = setTimeout(() => {
      setLoading(true);
      fetch(url()).then(r => r.ok ? r.json() : null).catch(offline).then((d: Page | null) => { if (d) { setItems(d.items); setNext(d.next); } setLoading(false); });
    }, q ? 300 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, unread, q]);

  async function more() {
    if (!next) return;
    setLoading(true);
    const d: Page | null = await fetch(url(next)).then(r => r.ok ? r.json() : null).catch(offline);
    if (d) { setItems(v => [...v, ...d.items]); setNext(d.next); }
    setLoading(false);
  }
  async function open(n: Item) {
    if (!n.read) { setItems(v => v.map(x => x.id === n.id ? { ...x, read: true } : x)); await fetch(`/api/notifications/${n.id}/read`, { method: "PUT" }); }
    if (n.link) window.location.assign(n.link);
  }
  async function readAll() {
    await fetch("/api/notifications", { method: "PUT" });
    setItems(v => v.map(x => ({ ...x, read: true })));
  }

  const input = "rounded px-3 py-2 text-sm text-white border";
  const inStyle = { backgroundColor: "rgba(255,255,255,0.05)", borderColor: "rgba(255,255,255,0.15)" };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <label className="sr-only" htmlFor="n-q">Search</label>
        <input id="n-q" type="search" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} className={`${input} flex-1 min-w-[160px]`} style={inStyle} />
        <label className="sr-only" htmlFor="n-area">Area</label>
        <select id="n-area" value={area} onChange={e => setArea(e.target.value)} className={input} style={inStyle}>
          <option value="">Everything</option>
          {areas.map(a => <option key={a} value={a}>{a}</option>)}
          <option value="Other">Other</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={unread} onChange={e => setUnread(e.target.checked)} /> Unread only</label>
        <button onClick={readAll} className="text-sm px-3 py-2 rounded border hover:bg-white/10" style={{ borderColor: "rgba(255,255,255,0.2)", ...muted }}>Mark all read</button>
      </div>
      <div className="rounded-xl border divide-y" style={{ ...card, borderColor: card.borderColor }}>
        {items.length === 0 && !loading && <p className="p-6 text-sm text-center" style={muted}>{q || area || unread ? "Nothing matches." : "No notifications yet."}</p>}
        {items.map(n => (
          <button key={n.id} onClick={() => open(n)} className="w-full text-left px-4 py-3 flex gap-3 hover:bg-white/5" style={{ borderColor: card.borderColor }}>
            <span aria-hidden className="mt-1.5 w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: n.read ? "transparent" : "var(--tws-accent, var(--psg-blue))" }} />
            <span className="min-w-0 flex-1">
              <span className={`block text-sm text-white ${n.read ? "" : "font-semibold"}`}>{n.title}{!n.read && <span className="sr-only"> (unread)</span>}</span>
              {n.body && <span className="block text-xs mt-0.5 break-words whitespace-pre-line" style={muted}>{n.body}</span>}
              <span className="block text-xs mt-1" style={muted}>{when(n.createdAt)}</span>
            </span>
          </button>
        ))}
      </div>
      {loading && <p className="text-sm" style={muted}>Loading…</p>}
      {next && !loading && <button onClick={more} className="text-sm px-4 py-2 rounded border hover:bg-white/10 text-white" style={{ borderColor: "rgba(255,255,255,0.2)" }}>Show older</button>}
    </div>
  );
}

function SettingsTab({ initial }: { initial: Settings | null }) {
  const [s, setS] = useState<Settings | null>(initial);
  const [saving, setSaving] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (!initial) fetch("/api/notifications/settings").then(r => r.ok ? r.json() : null).then(d => d && setS(d)); }, [initial]);
  const areas = useMemo(() => [...new Set((s?.kinds ?? []).map(k => k.area))], [s]);
  if (!s) return <p className="text-sm" style={muted}>Loading…</p>;

  async function change(k: Kind, ch: "hub" | "email" | "whatsapp" | "teams", v: boolean) {
    setSaving(k.key); setErr(null);
    setS(cur => cur && { ...cur, kinds: cur.kinds.map(x => x.key === k.key ? { ...x, [ch]: v } : x) });
    let r: Response;
    try {
      r = await fetch("/api/notifications/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: k.key, hub: k.hub, email: k.email, whatsapp: k.whatsapp, teams: k.teams, [ch]: v }) });
    } catch {
      setSaving(null);
      return setErr("Couldn't reach the Hub. Check your connection and try again.");
    }
    const d = await r.json().catch(() => null);
    setSaving(null);
    if (r.ok && d) setS(d); else setErr(d?.error ?? "Couldn't save");
  }

  async function pickShows(all: boolean) {
    setSaving("show_report"); setErr(null);
    let r: Response;
    try {
      r = await fetch("/api/notifications/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ showReportsAll: all }) });
    } catch {
      setSaving(null);
      return setErr("Couldn't reach the Hub. Check your connection and try again.");
    }
    const d = await r.json().catch(() => null);
    setSaving(null);
    if (r.ok && d) setS(d); else setErr(d?.error ?? "Couldn't save");
  }

  const waReady = s.whatsappOptIn && !!s.mobile;
  return (
    <div className="space-y-5">
      <p className="text-sm" style={muted}>
        Choose how you&apos;re told about each thing. Your choices are kept even if the Hub&apos;s defaults change later.
        {!s.email && " Email isn't set up for the Hub here, so emails won't go out yet."}
      </p>
      <WhatsAppCard initial={{ mobile: s.mobile, whatsappOptIn: s.whatsappOptIn, whatsappAvailable: s.whatsapp }} onChange={d => setS(cur => cur && { ...cur, mobile: d.mobile, whatsappOptIn: d.whatsappOptIn })} />
      {!waReady && <p className="text-xs -mt-3" style={muted}>WhatsApp choices below only work once you&apos;ve added your number and switched WhatsApp messages on.</p>}
      <div className="rounded-xl border p-6" style={card}>
        <h2 className="text-sm font-semibold text-white mb-1">Microsoft Teams</h2>
        <p className="text-xs" style={muted}>
          {s.teamsLinked
            ? "✓ Your Teams is connected. Tick Teams below for the notifications you want there."
            : s.teams
              ? "Not connected yet. In Teams, open Apps, find PSG Hub and open it (or say hello to it). It connects you straight away; then tick Teams below."
              : "Teams messages aren't switched on for the Hub yet. You can tick Teams below now, ready."}
        </p>
      </div>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {areas.map(area => (
        <div key={area} className="rounded-xl border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <caption className="text-left px-4 pt-3 pb-1 font-semibold text-white">{area}</caption>
            <thead>
              <tr className="text-xs" style={muted}>
                <th scope="col" className="text-left font-medium px-4 py-2">Notification</th>
                <th scope="col" className="font-medium px-2 py-2 w-16">In the Hub</th>
                <th scope="col" className="font-medium px-2 py-2 w-16">Email</th>
                <th scope="col" className="font-medium px-2 py-2 w-20">WhatsApp</th>
                <th scope="col" className="font-medium px-2 py-2 w-16">Teams</th>
              </tr>
            </thead>
            <tbody>
              {s.kinds.filter(k => k.area === area).map(k => (
                <tr key={k.key} className="border-t" style={{ borderColor: card.borderColor }}>
                  <th scope="row" className="text-left font-normal text-white px-4 py-2.5">
                    {k.label}
                    {k.locked && <span className="block text-xs" style={muted}>Always in the Hub (set by an admin)</span>}
                    {k.key === "show_report" && s.canAllShows && (
                      <label className="flex items-center gap-2 text-xs mt-1" style={muted}>
                        For
                        <select value={s.showReportsAll ? "all" : "mine"} disabled={saving === k.key} onChange={e => pickShows(e.target.value === "all")}
                          className="rounded border bg-transparent px-1.5 py-0.5 text-white" style={{ borderColor: "rgba(255,255,255,0.2)" }}>
                          <option value="mine" className="text-black">shows I&apos;m on the team for</option>
                          <option value="all" className="text-black">every show I can see</option>
                        </select>
                      </label>
                    )}
                  </th>
                  {(["hub", "email", "whatsapp", "teams"] as const).map(ch => (
                    <td key={ch} className="text-center px-2">
                      <input type="checkbox" aria-label={`${k.label}: ${ch === "hub" ? "in the Hub" : ch === "email" ? "by email" : ch === "teams" ? "in Teams" : "by WhatsApp"}`}
                        checked={k[ch]} disabled={saving === k.key || (ch === "hub" && k.locked)} onChange={e => change(k, ch, e.target.checked)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
