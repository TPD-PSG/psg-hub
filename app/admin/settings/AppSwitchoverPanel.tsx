"use client";
// Hub Settings → Phone app switch-over (phone apps stage 10, 11 Dec 2026): the store links, who has
// which app, sending "Get the app" (email, and WhatsApp for those who chose it) to everyone who hasn't
// got theirs, and the dates the web crew app warns and then turns off. Rules in lib/appSwitchover.
import { useEffect, useState } from "react";

type App = "psg" | "tws";
type Links = Record<App, { ios: string | null; android: string | null }>;
type Person = { id: number; name: string | null; email: string; role: string; may: App[]; phones: { app: App; platform: string | null; lastUsedAt: string }[]; needs: App[]; whatsapp: boolean; invitedAt: string | null };
type Status = { mode: "on" | "warn" | "off"; dates: { warnFrom: string | null; offFrom: string | null }; links: Links; people: Person[]; counts: Record<App, { may: number; have: number }>; emailOn: boolean };
type Sent = { asked: number; emailed: number; whatsapp: number; skipped: { name: string; why: string }[] };

const NAME: Record<App, string> = { psg: "PSG Hub", tws: "TWS Hub" };
const muted = { color: "var(--psg-muted)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const input = "w-full rounded px-2 py-1.5 text-sm text-white";
const inputStyle = { background: "rgba(255,255,255,0.06)", border: "1px solid var(--psg-card-border)" };
const btn = "text-sm px-3 py-1.5 rounded text-white disabled:opacity-50";
const btnStyle = { border: "1px solid var(--psg-card-border)" };
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const MODE = { on: "working as now", warn: "showing “Use the app”, still working", off: "switched off: shows only the store buttons" };

export default function AppSwitchoverPanel() {
  const [s, setS] = useState<Status | null>(null);
  const [links, setLinks] = useState<Links | null>(null);
  const [dates, setDates] = useState({ warnFrom: "", offFrom: "" });
  const [show, setShow] = useState<"needs" | "all">("needs");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const take = (d: Status) => { setS(d); setLinks(d.links); setDates({ warnFrom: d.dates.warnFrom ?? "", offFrom: d.dates.offFrom ?? "" }); };
  useEffect(() => { fetch("/api/admin/app-switchover").then(r => (r.ok ? r.json() : null)).then(d => d && take(d)).catch(() => {}); }, []);
  if (!s || !links) return null;

  async function call(method: "PUT" | "POST", body: object, done: (d: Status & { sent?: Sent }) => string) {
    setBusy(true); setMsg(null); setSure(false);
    const r = await fetch("/api/admin/app-switchover", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => null);
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: d?.error ?? "That didn't work" });
    take(d);
    setMsg({ ok: true, text: done(d) });
  }
  const sentText = (x?: Sent) => !x ? "Done." : `Asked ${x.asked} ${x.asked === 1 ? "person" : "people"}: ${x.emailed} by email, ${x.whatsapp} by WhatsApp, all in their Hub notifications.${x.skipped.length ? ` Not sent: ${x.skipped.map(k => `${k.name} (${k.why})`).join(", ")}.` : ""}`;

  const hasLink = (a: App) => !!(s.links[a].ios || s.links[a].android);
  const ready = s.people.filter(p => p.needs.some(hasLink));
  const list = show === "needs" ? s.people.filter(p => p.needs.length) : s.people;

  return (
    <div className="rounded-xl border p-6 space-y-5" style={card}>
      <div>
        <h2 className="font-semibold text-white">Phone app switch-over</h2>
        <p className="text-sm mt-1" style={muted}>Once PSG Hub and TWS Hub are in the stores: add their links, send everyone &ldquo;Get the app&rdquo;, see who has it, and move the crew off the web crew app. The message goes by email{s.emailOn ? "" : " (email isn't set up on this server, so only Hub notifications and WhatsApp)"}, by WhatsApp to people who chose WhatsApp, and into their Hub notifications. It links to the public page <a href="/get-app" className="underline" target="_blank" rel="noreferrer">/get-app</a>.</p>
      </div>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-white">Store links</h3>
        {(["psg", "tws"] as const).map(a => (
          <div key={a} className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs space-y-1" style={muted}>{NAME[a]}: App Store
              <input className={input} style={inputStyle} value={links[a].ios ?? ""} placeholder="https://apps.apple.com/…" onChange={e => setLinks({ ...links, [a]: { ...links[a], ios: e.target.value } })} />
            </label>
            <label className="text-xs space-y-1" style={muted}>{NAME[a]}: Google Play
              <input className={input} style={inputStyle} value={links[a].android ?? ""} placeholder="https://play.google.com/store/apps/details?id=…" onChange={e => setLinks({ ...links, [a]: { ...links[a], android: e.target.value } })} />
            </label>
          </div>
        ))}
        <button className={btn} style={btnStyle} disabled={busy} onClick={() => call("PUT", { links }, () => "Store links saved.")}>Save links</button>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-white">Who has the app</h3>
        <p className="text-sm text-white">{(["psg", "tws"] as const).map(a => `${NAME[a]}: ${s.counts[a].have} of ${s.counts[a].may}`).join(" · ")}</p>
        <div className="flex gap-2 text-sm">
          {(["needs", "all"] as const).map(k => <button key={k} className={btn} style={{ ...btnStyle, background: show === k ? "rgba(255,255,255,0.12)" : undefined }} onClick={() => setShow(k)}>{k === "needs" ? `Hasn't got it (${s.people.filter(p => p.needs.length).length})` : `Everyone (${s.people.length})`}</button>)}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-white">
            <thead><tr className="text-left" style={muted}><th className="py-1 pr-3 font-normal">Name</th><th className="py-1 pr-3 font-normal">App</th><th className="py-1 pr-3 font-normal">On a phone</th><th className="py-1 pr-3 font-normal">Asked</th><th /></tr></thead>
            <tbody>
              {list.map(p => (
                <tr key={p.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="py-1.5 pr-3">{p.name ?? p.email}<div className="text-xs" style={muted}>{p.role}{p.whatsapp ? " · WhatsApp" : ""}</div></td>
                  <td className="py-1.5 pr-3">{p.may.map(a => NAME[a]).join(", ")}</td>
                  <td className="py-1.5 pr-3">{p.phones.length ? p.phones.map(x => `${NAME[x.app]} (${x.platform === "android" ? "Android" : x.platform === "ios" ? "iPhone" : "phone"}, used ${day(x.lastUsedAt)})`).join("; ") : <span style={muted}>Not yet</span>}</td>
                  <td className="py-1.5 pr-3">{p.invitedAt ? day(p.invitedAt) : <span style={muted}>No</span>}</td>
                  <td className="py-1.5 text-right">{p.needs.some(hasLink) && <button className={btn} style={btnStyle} disabled={busy} onClick={() => call("POST", { userIds: [p.id] }, d => sentText(d.sent))}>Send</button>}</td>
                </tr>
              ))}
              {!list.length && <tr><td colSpan={5} className="py-2" style={muted}>{show === "needs" ? "Everyone has their app." : "Nobody yet."}</td></tr>}
            </tbody>
          </table>
        </div>
        {!(hasLink("psg") || hasLink("tws")) ? <p className="text-sm" style={muted}>Add a store link to send &ldquo;Get the app&rdquo;.</p>
          : sure ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-white">
              <span>{`Send “Get the app” to ${ready.length} ${ready.length === 1 ? "person" : "people"} who haven't got it? Anyone asked in the last day is skipped.`}</span>
              <button className={btn} style={{ ...btnStyle, background: "#1d4ed8" }} disabled={busy || !ready.length} onClick={() => call("POST", {}, d => sentText(d.sent))}>Yes, send it</button>
              <button className={btn} style={btnStyle} onClick={() => setSure(false)}>Not now</button>
            </div>
          ) : <button className={btn} style={btnStyle} disabled={busy || !ready.length} onClick={() => setSure(true)}>{`Send “Get the app” to everyone who hasn't got it (${ready.length})`}</button>}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-white">Web crew app</h3>
        <p className="text-sm" style={muted}>{`Today it's ${MODE[s.mode]}. From the warning date it shows “Use the app” with the store buttons and keeps working; from the switch-off date it shows only the buttons. The app itself and crew booking links aren't affected.`}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs space-y-1" style={muted}>Warn from<input type="date" className={input} style={inputStyle} value={dates.warnFrom} onChange={e => setDates({ ...dates, warnFrom: e.target.value })} /></label>
          <label className="text-xs space-y-1" style={muted}>Switch off from<input type="date" className={input} style={inputStyle} value={dates.offFrom} onChange={e => setDates({ ...dates, offFrom: e.target.value })} /></label>
        </div>
        <button className={btn} style={btnStyle} disabled={busy} onClick={() => call("PUT", { dates }, d => `Saved. The web crew app is ${MODE[d.mode]}.`)}>Save dates</button>
      </section>

      {msg && <p className="text-sm" style={{ color: msg.ok ? "#6ee7b7" : "#fca5a5" }}>{msg.text}</p>}
    </div>
  );
}
