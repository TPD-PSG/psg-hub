"use client";
// Marketing › Campaigns & leads: the leads half (stage 2e, 6 Dec 2026). Leads arrive from the website's
// enquiry form, the enquiries inbox, or are typed in here. Each waits as "new" until someone checks it:
// "Add to BD" makes a BD deal at Lead stage carrying the source; "Not a lead" sets it aside.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";
import { fmtDayTime } from "@/lib/format";
import { sourceLabel } from "@/lib/marketingLeadCore";
import { card, inp, inpStyle, muted } from "./marketingTypes";

type Lead = {
  id: number; source: string; channel: string | null; page: string | null; name: string; organisation: string | null;
  email: string | null; phone: string | null; message: string | null; status: string; opportunityId: number | null; createdAt: string;
  brand: { id: number; name: string; color: string | null } | null; campaign: { id: number; name: string } | null;
};
type Data = {
  leads: Lead[]; bySource: { source: string; label: string; total: number; added: number }[]; last30: number;
  brands: { id: number; name: string }[]; campaigns: { id: number; name: string }[]; canBd: boolean;
};
type Form = { name: string; organisation: string; email: string; phone: string; message: string; brandId: string; channel: string; campaignId: string };
const blank: Form = { name: "", organisation: "", email: "", phone: "", message: "", brandId: "", channel: "", campaignId: "" };
const FILTERS = [{ k: "new", label: "New" }, { k: "added", label: "Added to BD" }, { k: "dismissed", label: "Not leads" }, { k: "all", label: "All" }] as const;

export default function LeadsPanel() {
  const [status, setStatus] = useState<string>("new");
  const [d, setD] = useState<Data | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState<number | "form" | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/marketing/leads?status=${status}`);
    if (r.ok) setD(await r.json());
  }, [status]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server when the filter changes
  useEffect(() => { load(); }, [load]);

  async function act(l: Lead, action: "bd" | "dismiss" | "reopen") {
    setBusy(l.id);
    const r = await fetch(`/api/marketing/leads/${l.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    setBusy(null);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't change it"); return; }
    load();
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy("form");
    const r = await fetch("/api/marketing/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, brandId: Number(form.brandId) || null, campaignId: Number(form.campaignId) || null }) });
    setBusy(null);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't add the lead"); return; }
    setForm(null);
    if (status === "new" || status === "all") load(); else setStatus("new");
  }

  if (!d) return <p className="text-sm" style={muted}>Loading leads…</p>;
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm(f => (f ? { ...f, [k]: e.target.value } : f));

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-white">Leads</h2>
        <button onClick={() => setForm(form ? null : { ...blank, brandId: d.brands.length === 1 ? String(d.brands[0].id) : "" })} className="px-3 py-1.5 text-white font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>{form ? "Close" : "Add a lead"}</button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="border p-3" style={card}>
          <div className="text-xs" style={muted}>Last 30 days</div>
          <div className="text-2xl font-bold text-white">{d.last30}</div>
          <div className="text-xs" style={muted}>{d.bySource.reduce((n, s) => n + s.added, 0)} added to BD</div>
        </div>
        {d.bySource.map(s => (
          <div key={s.source} className="border p-3" style={card}>
            <div className="text-xs" style={muted}>{s.label}</div>
            <div className="text-2xl font-bold text-white">{s.total}</div>
            <div className="text-xs" style={muted}>{s.added} added to BD</div>
          </div>
        ))}
      </div>

      {form && (
        <form onSubmit={add} className="border p-4 space-y-3" style={card}>
          <div className="grid md:grid-cols-2 gap-3">
            <label className="block"><span className="block text-xs mb-1" style={muted}>Name *</span><input className={inp} style={inpStyle} value={form.name} onChange={set("name")} required /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Organisation</span><input className={inp} style={inpStyle} value={form.organisation} onChange={set("organisation")} /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Email</span><input type="email" className={inp} style={inpStyle} value={form.email} onChange={set("email")} /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Phone</span><input className={inp} style={inpStyle} value={form.phone} onChange={set("phone")} /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Brand</span>
              <select className={inp} style={inpStyle} value={form.brandId} onChange={set("brandId")}>
                <option value="">—</option>
                {d.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>How they found us</span><input className={inp} style={inpStyle} value={form.channel} onChange={set("channel")} placeholder="e.g. Phone call, LinkedIn, Trade show" /></label>
            {d.campaigns.length > 0 && (
              <label className="block"><span className="block text-xs mb-1" style={muted}>From a campaign</span>
                <select className={inp} style={inpStyle} value={form.campaignId} onChange={set("campaignId")}>
                  <option value="">—</option>
                  {d.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select></label>
            )}
          </div>
          <label className="block"><span className="block text-xs mb-1" style={muted}>What they want</span><textarea rows={3} className={inp} style={inpStyle} value={form.message} onChange={set("message")} /></label>
          <p className="text-xs" style={muted}>A name, and an email or phone number to reply to.</p>
          <button disabled={busy === "form"} className="px-3 py-1.5 text-white font-medium disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Add lead</button>
        </form>
      )}

      <div className="flex flex-wrap gap-2">
        {FILTERS.map(f => (
          <button key={f.k} onClick={() => setStatus(f.k)} className="px-3 py-1 text-xs border" style={{ ...card, color: status === f.k ? "white" : "var(--psg-muted)", borderColor: status === f.k ? "var(--psg-blue)" : "var(--psg-card-border)" }}>{f.label}</button>
        ))}
      </div>

      {d.leads.length === 0 ? (
        <p style={muted}>{status === "new" ? "No new leads waiting." : "None here."}</p>
      ) : (
        <div className="border overflow-x-auto" style={card}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs" style={muted}><th className="py-2 px-3">Came in</th><th className="pr-3">Who</th><th className="pr-3">What they want</th><th className="pr-3">Source</th><th className="pr-3">Status</th><th className="pr-3"></th></tr></thead>
            <tbody>
              {d.leads.map(l => (
                <tr key={l.id} className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="py-2 px-3 whitespace-nowrap" style={muted}>{fmtDayTime(l.createdAt)}</td>
                  <td className="pr-3 py-2 text-white">
                    <div className="font-medium">{l.name}{l.organisation ? <span style={muted}> · {l.organisation}</span> : null}</div>
                    <div className="text-xs" style={muted}>{[l.email, l.phone].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td className="pr-3 py-2 text-white max-w-md"><div className="line-clamp-3 whitespace-pre-line">{l.message ?? <span style={muted}>—</span>}</div></td>
                  <td className="pr-3 py-2 text-xs">
                    <div className="text-white">{sourceLabel(l.source)}</div>
                    <div style={muted}>{[l.brand?.name, l.channel, l.campaign?.name].filter(Boolean).join(" · ")}</div>
                  </td>
                  <td className="pr-3 py-2 text-xs whitespace-nowrap">
                    {l.status === "added"
                      ? (l.opportunityId ? <Link href={`/bd?deal=${l.opportunityId}`} className="text-emerald-400 hover:text-emerald-300">In BD ›</Link> : <span className="text-emerald-400">In BD</span>)
                      : l.status === "dismissed" ? <span style={muted}>Not a lead</span> : <span className="text-amber-400">New</span>}
                  </td>
                  <td className="pr-3 py-2 text-xs whitespace-nowrap space-x-3">
                    {l.status === "new" && d.canBd && <button disabled={busy === l.id} onClick={() => act(l, "bd")} className="text-blue-400 hover:text-blue-300 disabled:opacity-50">Add to BD</button>}
                    {l.status === "new" && <button disabled={busy === l.id} onClick={() => act(l, "dismiss")} className="hover:text-white disabled:opacity-50" style={muted}>Not a lead</button>}
                    {l.status === "dismissed" && <button disabled={busy === l.id} onClick={() => act(l, "reopen")} className="hover:text-white disabled:opacity-50" style={muted}>Reopen</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
