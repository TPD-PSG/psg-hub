"use client";
// Marketing › Mailing list (19 Dec 2026): the whole PSG list in one place. The numbers (PSG news and Apps as a whole,
// each brand, how people joined), everyone on it with what they've ticked, filters, and a spreadsheet download of
// what's shown. Adding, changing and erasing people stays in Email, Google & reviews.
import { useCallback, useEffect, useState } from "react";
import { card, inp, inpStyle, muted } from "./marketingTypes";

type Brand = { id: number; name: string; isApp: boolean };
type Summary = { getting: number; waiting: number; unsubscribed: number; newThisMonth: number; psg: number; apps: number; brands: (Brand & { count: number; newThisMonth: number })[]; sources: { source: string; label: string; count: number }[] };
type Contact = { id: number; email: string; name: string | null; organisation: string | null; brandIds: number[]; consentSource: string; consentNote: string | null; consentAt: string | null; state: "subscribed" | "waiting" | "unsubscribed" };
type Data = { summary: Summary; brands: Brand[]; sources: { key: string; label: string }[]; total: number; contacts: Contact[] };

const SHORT: Record<string, string> = { website: "Website sign-up", hub: "Added in the Hub", soft_opt_in: "Existing client", preferences: "Chose for themselves", app: "From an app" };
const STATE: Record<Contact["state"], { label: string; color: string }> = {
  subscribed: { label: "Getting emails", color: "#10b981" },
  waiting: { label: "Waiting to confirm", color: "#f59e0b" },
  unsubscribed: { label: "Unsubscribed", color: "#ef4444" },
};
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

function Stat({ label, value, hint, onClick, on }: { label: string; value: number; hint?: string; onClick?: () => void; on?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className="border px-4 py-3 text-left hover:bg-white/5" style={{ ...card, outline: on ? "2px solid var(--psg-blue)" : undefined }}>
      <div className="text-2xl font-bold text-white">{value.toLocaleString("en-GB")}</div>
      <div className="text-sm text-white">{label}</div>
      {hint && <div className="text-xs" style={muted}>{hint}</div>}
    </button>
  );
}

export default function MailingListTab({ onOpenEmail }: { onOpenEmail: () => void }) {
  const [f, setF] = useState({ section: "all", status: "subscribed", source: "", q: "" });
  const [data, setData] = useState<Data | null>(null);
  const qs = new URLSearchParams({ section: f.section, status: f.status, ...(f.source ? { source: f.source } : {}), ...(f.q ? { q: f.q } : {}) }).toString();
  const load = useCallback(async () => {
    const r = await fetch(`/api/marketing/mailing-list?${qs}`);
    if (r.ok) setData(await r.json());
  }, [qs]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reloads when the filter changes
  useEffect(() => { load(); }, [load]);

  if (!data) return <p className="text-sm" style={muted}>Loading the mailing list…</p>;
  const s = data.summary;
  const brand = new Map(data.brands.map(b => [b.id, b]));
  const pick = (section: string) => setF({ ...f, section, status: "subscribed" });
  const group = (apps: boolean) => s.brands.filter(b => b.isApp === apps);

  return (
    <div className="space-y-6 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">The PSG mailing list</h2>
          <p style={muted}>Everyone who gets PSG emails, in one place. To add someone, take someone off or erase them, use <button type="button" onClick={onOpenEmail} className="underline">Email, Google &amp; reviews</button>.</p>
        </div>
        <a href={`/api/marketing/mailing-list?${qs}&format=csv`} className="px-3 py-1.5 text-white font-medium" style={{ backgroundColor: "var(--psg-blue)" }} download>Download spreadsheet ({data.total.toLocaleString("en-GB")})</a>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Stat label="Getting emails" value={s.getting} hint={`${s.newThisMonth} joined in the last 30 days`} onClick={() => setF({ ...f, section: "all", status: "subscribed" })} on={f.section === "all" && f.status === "subscribed"} />
        <Stat label="PSG news" value={s.psg} hint="PSG and its companies" onClick={() => pick("psg")} on={f.section === "psg"} />
        <Stat label="Apps" value={s.apps} hint="on at least one app" onClick={() => pick("apps")} on={f.section === "apps"} />
        <Stat label="Waiting to confirm" value={s.waiting} hint="haven't clicked the confirm link" onClick={() => setF({ ...f, section: "all", status: "waiting" })} on={f.status === "waiting"} />
        <Stat label="Unsubscribed" value={s.unsubscribed} hint="never emailed again" onClick={() => setF({ ...f, section: "all", status: "unsubscribed" })} on={f.status === "unsubscribed"} />
      </div>

      <div className="grid md:grid-cols-3 gap-3">
        {[{ title: "PSG news", list: group(false) }, { title: "Apps", list: group(true) }].map(g => (
          <div key={g.title} className="border p-3" style={card}>
            <h3 className="text-white font-medium mb-2">{g.title}</h3>
            {g.list.length ? (
              <table className="w-full"><tbody>
                {g.list.map(b => (
                  <tr key={b.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="py-1.5 pr-3"><button type="button" onClick={() => pick(String(b.id))} className="text-left text-white hover:underline" aria-pressed={f.section === String(b.id)}>{b.name}</button></td>
                    <td className="py-1.5 text-right text-white tabular-nums">{b.count}</td>
                    <td className="py-1.5 pl-3 text-right text-xs tabular-nums" style={muted}>{b.newThisMonth ? `+${b.newThisMonth} new` : ""}</td>
                  </tr>
                ))}
              </tbody></table>
            ) : <p style={muted}>None</p>}
          </div>
        ))}
        <div className="border p-3" style={card}>
          <h3 className="text-white font-medium mb-2">How they joined</h3>
          {s.sources.length ? (
            <table className="w-full"><tbody>
              {s.sources.map(x => (
                <tr key={x.source} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="py-1.5"><button type="button" onClick={() => setF({ ...f, source: f.source === x.source ? "" : x.source })} className="text-left text-white hover:underline" title={x.label} aria-pressed={f.source === x.source}>{SHORT[x.source] ?? x.label}</button></td>
                  <td className="py-1.5 text-right text-white tabular-nums">{x.count}</td>
                </tr>
              ))}
            </tbody></table>
          ) : <p style={muted}>Nobody yet</p>}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 items-end">
        <label className="block"><span className="block text-xs mb-1" style={muted}>Who</span>
          <select className={inp} style={inpStyle} value={f.section} onChange={e => setF({ ...f, section: e.target.value })}>
            <option value="all">Everyone</option>
            <option value="psg">PSG news (any)</option>
            <option value="apps">Apps (any)</option>
            <optgroup label="PSG news">{data.brands.filter(b => !b.isApp).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</optgroup>
            <optgroup label="Apps">{data.brands.filter(b => b.isApp).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</optgroup>
          </select></label>
        <label className="block"><span className="block text-xs mb-1" style={muted}>Status</span>
          <select className={inp} style={inpStyle} value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>
            <option value="subscribed">Getting emails</option>
            <option value="waiting">Waiting to confirm</option>
            <option value="unsubscribed">Unsubscribed</option>
            <option value="all">All</option>
          </select></label>
        <label className="block"><span className="block text-xs mb-1" style={muted}>How they joined</span>
          <select className={inp} style={inpStyle} value={f.source} onChange={e => setF({ ...f, source: e.target.value })}>
            <option value="">Any way</option>
            {data.sources.map(x => <option key={x.key} value={x.key}>{SHORT[x.key] ?? x.label}</option>)}
          </select></label>
        <label className="block flex-1 min-w-[12rem]"><span className="block text-xs mb-1" style={muted}>Search</span>
          <input className={inp} style={inpStyle} type="search" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} placeholder="Name, email or organisation" /></label>
      </div>

      <div className="border overflow-x-auto" style={card}>
        <table className="w-full min-w-[720px]">
          <caption className="sr-only">People on the PSG mailing list</caption>
          <thead><tr className="text-left text-xs" style={muted}>
            <th className="px-3 py-2 font-medium">Person</th><th className="px-3 py-2 font-medium">Gets</th><th className="px-3 py-2 font-medium">How they joined</th><th className="px-3 py-2 font-medium">Status</th>
          </tr></thead>
          <tbody>
            {data.contacts.map(c => (
              <tr key={c.id} className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
                <td className="px-3 py-2"><div className="text-white">{c.name || c.email}</div>{c.name && <div style={muted}>{c.email}</div>}{c.organisation && <div style={muted}>{c.organisation}</div>}</td>
                <td className="px-3 py-2">{c.brandIds.map(id => brand.get(id)).filter(Boolean).map(b => <span key={b!.id} className="inline-block mr-1 mb-1 px-1.5 py-0.5 text-xs border" style={{ borderColor: "var(--psg-card-border)", color: b!.isApp ? "#93c5fd" : "#fff" }}>{b!.name}</span>)}</td>
                <td className="px-3 py-2"><div className="text-white">{SHORT[c.consentSource] ?? c.consentSource}</div>{c.consentNote && <div style={muted}>{c.consentNote}</div>}<div style={muted}>{day(c.consentAt)}</div></td>
                <td className="px-3 py-2" style={{ color: STATE[c.state].color }}>{STATE[c.state].label}</td>
              </tr>
            ))}
            {!data.contacts.length && <tr><td colSpan={4} className="px-3 py-6 text-center" style={muted}>Nobody matches.</td></tr>}
          </tbody>
        </table>
        {data.total > data.contacts.length && <p className="px-3 py-2 text-xs" style={muted}>Showing the newest {data.contacts.length} of {data.total.toLocaleString("en-GB")}. The spreadsheet has them all.</p>}
      </div>
      <p className="text-xs" style={muted}>App names are in blue. Each person chooses for themselves from the link at the foot of every email.</p>
    </div>
  );
}
