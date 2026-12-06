"use client";
// Marketing › Ads (stage 2f, 6 Dec 2026): Google search ads by brand. Each brand's spend this month
// against its cap, and each month's Google figure against Google's invoices filed in the Hub (which go
// to Sage). Ads are drafted here, approved by the brand's approver, then made in Google Ads. The Hub
// pauses a brand's campaigns at the cap and an ad over its highest cost per click for 7 days.
// A brand with a Shopify shop shows its online sales, and those traced to ads.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { AD_STATUSES, DESCRIPTION_MAX, HEADLINE_MAX, MATCH_TYPES, showCustomerId } from "@/lib/marketingAdsCore";
import { card, inp, inpStyle, muted } from "./marketingTypes";

type Month = { month: string; google: number; invoiced: number; gap: number; state: "waiting" | "matched" | "gap" | "none" };
type Brand = {
  id: number; name: string; color: string | null; adsCustomerId: string | null; adsSupplierId: number | null; adsBilling: string; adsLastRunAt: string | null; adsLastError: string | null;
  shopDomain: string | null; shopLastRunAt: string | null; shopLastError: string | null; sales: { orders: number; total: number; fromAds: number } | null;
  approves: boolean; supplier: string | null;
  cap?: { spend: number; cap: number | null; share: number | null; level: "none" | "ok" | "near" | "over" }; months?: Month[];
};
type Ad = {
  id: number; brandId: number; campaignId: number | null; name: string; headlines: string[]; descriptions: string[]; finalUrl: string; keywords: string[]; matchType: string;
  dailyBudget: number; maxCpc: number; status: string; pausedReason: string | null; lastError: string | null; approvedAt: string | null;
  brand: { id: number; name: string; color: string | null }; campaign: { id: number; name: string } | null;
  last30: { cost: number; clicks: number; impressions: number; conversions: number; cpc: number | null; sales: number };
};
type Data = { admin: boolean; shopReady: boolean; google: { ready: boolean; connected: boolean; adsAllowed: boolean }; brands: Brand[]; ads: Ad[]; campaigns: { id: number; name: string }[]; suppliers: { id: number; name: string }[] };
type Form = { id?: number; brandId: string; name: string; campaignId: string; headlines: string; descriptions: string; finalUrl: string; keywords: string; matchType: string; dailyBudget: string; maxCpc: string };

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthName = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const send = (url: string, method: string, body?: unknown) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const LEVEL = { none: "#6b7280", ok: "#10b981", near: "#f59e0b", over: "#ef4444" } as const;
const MATCH = { matched: { label: "Matches", color: "#10b981" }, waiting: { label: "Invoices still due", color: "var(--psg-muted)" }, gap: { label: "Gap: check with Finance", color: "#ef4444" }, none: { label: "No spend", color: "var(--psg-muted)" } } as const;
const lines = (s: string) => s.split("\n").map(x => x.trim()).filter(Boolean);

export default function AdsTab() {
  const [d, setD] = useState<Data | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [setting, setSetting] = useState<{ brandId: number; customerId: string; supplierId: string; billing: string; shopDomain: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/marketing/ads");
    if (r.ok) setD(await r.json());
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server on open
  useEffect(() => { load(); }, [load]);

  async function call(p: Promise<Response>, fail: string): Promise<Record<string, unknown> | null> {
    setBusy(true);
    const r = await p;
    setBusy(false);
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(x.error ?? fail); return null; }
    await load();
    return x;
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const body = { ...form, headlines: lines(form.headlines), descriptions: lines(form.descriptions), keywords: lines(form.keywords), campaignId: Number(form.campaignId) || null, brandId: Number(form.brandId) };
    if (await call(send(form.id ? `/api/marketing/ads/${form.id}` : "/api/marketing/ads", form.id ? "PUT" : "POST", body), "Couldn't save the ad")) setForm(null);
  }
  async function act(a: Ad, action: "approve" | "pause" | "resume" | "end" | "retry") {
    const ask: Record<string, string> = {
      approve: `Approve "${a.name}"? It will be made in Google Ads and start spending up to ${gbp(a.dailyBudget)} a day.`,
      end: `End "${a.name}"? Its campaign is paused in Google Ads for good.`,
    };
    if (ask[action] && !(await confirmDialog(ask[action]))) return;
    const x = await call(send(`/api/marketing/ads/${a.id}`, "PATCH", { action }), "Couldn't change the ad");
    if (x?.note) await alertDialog(`Approved, but not in Google yet: ${x.note}`);
  }
  async function del(a: Ad) {
    if (!(await confirmDialog(`Delete the draft "${a.name}"?`))) return;
    await call(send(`/api/marketing/ads/${a.id}`, "DELETE"), "Couldn't delete it");
  }
  async function runNow() {
    const x = await call(send("/api/marketing/ads/run", "POST"), "Couldn't reach Google Ads");
    if (x) await alertDialog(`Checked ${x.brands} brand${x.brands === 1 ? "" : "s"}: ${x.capPaused} campaign${x.capPaused === 1 ? "" : "s"} paused at the cap, ${x.resumed} switched back on, ${x.cpcPaused} ad${x.cpcPaused === 1 ? "" : "s"} paused for cost per click.${(x.failed as string[])?.length ? ` Problems: ${(x.failed as string[]).join("; ")}` : ""}`);
  }
  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (setting && (await call(send("/api/marketing/ads/settings", "PUT", setting), "Couldn't save the settings"))) setSetting(null);
  }

  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm(f => (f ? { ...f, [k]: e.target.value } : f));
  const g = d.google;
  const googleLine = !g.ready ? "Google Ads isn't set up yet: it needs GOOGLE_ADS_DEVELOPER_TOKEN in Railway (see docs/MARKETING_ADS_SETUP.md). Ads can be drafted and approved meanwhile."
    : !g.connected ? "Google isn't connected: an admin connects it on the SEO tab (tick Google Ads when Google asks)."
    : !g.adsAllowed ? "Google is connected without Google Ads access: connect again on the SEO tab and tick Google Ads."
    : "Google Ads connected. Spend and results are read every hour.";
  const blank = (): Form => ({ brandId: d.brands.length === 1 ? String(d.brands[0].id) : "", name: "", campaignId: "", headlines: "", descriptions: "", finalUrl: "", keywords: "", matchType: "PHRASE", dailyBudget: "", maxCpc: "" });

  return (
    <div className="space-y-6 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p style={muted}>{googleLine}</p>
        <div className="flex gap-3">
          {d.admin && g.ready && g.connected && g.adsAllowed && <button disabled={busy} onClick={runNow} className="text-blue-400 hover:text-blue-300 disabled:opacity-50">Update now</button>}
          <button onClick={() => setForm(form ? null : blank())} className="px-3 py-1.5 text-white font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>{form ? "Close" : "+ New ad"}</button>
        </div>
      </div>

      {form && (
        <form onSubmit={save} className="border p-4 space-y-3" style={card}>
          <div className="grid md:grid-cols-3 gap-3">
            <label className="block"><span className="block text-xs mb-1" style={muted}>Brand</span>
              <select className={inp} style={inpStyle} value={form.brandId} onChange={set("brandId")} required disabled={!!form.id}>
                <option value="">—</option>
                {d.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Name (for you, not shown in the ad)</span><input className={inp} style={inpStyle} value={form.name} onChange={set("name")} required /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Campaign</span>
              <select className={inp} style={inpStyle} value={form.campaignId} onChange={set("campaignId")}>
                <option value="">—</option>
                {d.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></label>
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            <label className="block"><span className="block text-xs mb-1" style={muted}>Headlines: 3 to 15, one per line, up to {HEADLINE_MAX} characters</span>
              <textarea rows={6} className={inp} style={inpStyle} value={form.headlines} onChange={set("headlines")} />
              <span className="text-xs" style={muted}>{lines(form.headlines).length} headlines{lines(form.headlines).some(h => h.length > HEADLINE_MAX) ? <span className="text-red-400"> · one is too long</span> : null}</span></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Descriptions: 2 to 4, one per line, up to {DESCRIPTION_MAX} characters</span>
              <textarea rows={6} className={inp} style={inpStyle} value={form.descriptions} onChange={set("descriptions")} />
              <span className="text-xs" style={muted}>{lines(form.descriptions).length} descriptions{lines(form.descriptions).some(h => h.length > DESCRIPTION_MAX) ? <span className="text-red-400"> · one is too long</span> : null}</span></label>
          </div>
          <div className="grid md:grid-cols-2 gap-3">
            <label className="block"><span className="block text-xs mb-1" style={muted}>The page it links to</span><input className={inp} style={inpStyle} value={form.finalUrl} onChange={set("finalUrl")} placeholder="https://" required /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Keywords, one per line</span><textarea rows={3} className={inp} style={inpStyle} value={form.keywords} onChange={set("keywords")} /></label>
          </div>
          <div className="grid md:grid-cols-3 gap-3">
            <label className="block"><span className="block text-xs mb-1" style={muted}>Keyword match</span>
              <select className={inp} style={inpStyle} value={form.matchType} onChange={set("matchType")}>
                {MATCH_TYPES.map(t => <option key={t} value={t}>{t === "PHRASE" ? "Phrase (recommended)" : t === "EXACT" ? "Exact" : "Broad"}</option>)}
              </select></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Daily budget (£)</span><input type="number" min="1" step="0.01" className={inp} style={inpStyle} value={form.dailyBudget} onChange={set("dailyBudget")} required /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Highest cost per click (£)</span><input type="number" min="0.01" step="0.01" className={inp} style={inpStyle} value={form.maxCpc} onChange={set("maxCpc")} required /></label>
          </div>
          <p className="text-xs" style={muted}>Over its highest cost per click for 7 days running, the ad is paused and flagged. It shows across the UK on Google search. Nothing is made in Google until the brand&apos;s approver approves it.</p>
          <button disabled={busy} className="px-3 py-1.5 text-white font-medium disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{form.id ? "Save draft" : "Save as draft"}</button>
        </form>
      )}

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {d.brands.map(b => {
          const c = b.cap;
          return (
            <div key={b.id} className="border p-4 space-y-3" style={{ ...card, borderTop: `3px solid ${b.color ?? "#60a5fa"}` }}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold text-white">{b.name}</span>
                <span className="text-xs" style={muted}>{b.adsCustomerId ? `Google Ads ${showCustomerId(b.adsCustomerId)}` : "No Google Ads account"}</span>
              </div>
              <div>
                <div className="flex justify-between text-xs" style={muted}><span>This month</span><span>{c?.cap != null ? `${gbp(c.spend)} of ${gbp(c.cap)}` : c ? `${gbp(c.spend)} · no cap set` : ""}</span></div>
                <div className="h-2 mt-1" style={{ backgroundColor: "var(--psg-dark-bg)" }}>
                  <div className="h-2" style={{ width: `${Math.min(100, Math.round((c?.share ?? 0) * 100))}%`, backgroundColor: LEVEL[c?.level ?? "none"] }} />
                </div>
                {c?.level === "over" && <p className="text-xs text-red-400 mt-1">Cap reached: its campaigns are paused until next month or a higher cap.</p>}
                {c?.level === "near" && <p className="text-xs text-amber-400 mt-1">Over 90% of the cap.</p>}
                {c?.level === "none" && <p className="text-xs mt-1" style={muted}>Set a cap for this month on Brands, budgets &amp; approvers.</p>}
              </div>
              {b.adsSupplierId ? (
                <table className="w-full text-xs">
                  <thead><tr style={muted}><th className="text-left font-normal">Month</th><th className="text-right font-normal">Google</th><th className="text-right font-normal">Invoices</th><th className="text-right font-normal">Sage</th></tr></thead>
                  <tbody>
                    {(b.months ?? []).map(m => (
                      <tr key={m.month}><td className="text-white">{monthName(m.month)}</td><td className="text-right text-white">{gbp(m.google)}</td><td className="text-right text-white">{gbp(m.invoiced)}</td><td className="text-right" style={{ color: MATCH[m.state].color }}>{MATCH[m.state].label}</td></tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="text-xs" style={muted}>Choose the supplier Google&apos;s invoices are filed under to check spend against Sage.</p>}
              {b.shopDomain && (
                <p className="text-xs" style={muted}>
                  Online sales this month: {b.sales ? <span className="text-white">{gbp(b.sales.total)} from {b.sales.orders} order{b.sales.orders === 1 ? "" : "s"}, {gbp(b.sales.fromAds)} from ads</span> : "—"}
                  {!d.shopReady && " · waiting for SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET in Railway"}
                </p>
              )}
              {b.adsLastError && <p className="text-xs text-red-400">{b.adsLastError}</p>}
              {b.shopLastError && <p className="text-xs text-red-400">{b.shopLastError}</p>}
              {d.admin && (setting?.brandId === b.id ? (
                <form onSubmit={saveSettings} className="space-y-2 pt-2 border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <label className="block"><span className="block text-xs mb-1" style={muted}>Google Ads account number</span><input className={inp} style={inpStyle} value={setting.customerId} onChange={e => setSetting({ ...setting, customerId: e.target.value })} placeholder="123-456-7890" /></label>
                  <label className="block"><span className="block text-xs mb-1" style={muted}>Google&apos;s invoices are filed under</span>
                    <select className={inp} style={inpStyle} value={setting.supplierId} onChange={e => setSetting({ ...setting, supplierId: e.target.value })}>
                      <option value="">—</option>
                      {d.suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select></label>
                  <label className="block"><span className="block text-xs mb-1" style={muted}>Google bills</span>
                    <select className={inp} style={inpStyle} value={setting.billing} onChange={e => setSetting({ ...setting, billing: e.target.value })}>
                      <option value="monthly">A monthly invoice for the month before</option>
                      <option value="receipts">Card receipts as it charges</option>
                    </select></label>
                  <label className="block"><span className="block text-xs mb-1" style={muted}>Shopify shop, for online sales (leave empty if none)</span><input className={inp} style={inpStyle} value={setting.shopDomain} onChange={e => setSetting({ ...setting, shopDomain: e.target.value })} placeholder="your-shop.myshopify.com" /></label>
                  <div className="flex gap-3"><button disabled={busy} className="px-3 py-1 text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Save</button><button type="button" onClick={() => setSetting(null)} className="text-xs" style={muted}>Cancel</button></div>
                </form>
              ) : (
                <button onClick={() => setSetting({ brandId: b.id, customerId: showCustomerId(b.adsCustomerId), supplierId: b.adsSupplierId ? String(b.adsSupplierId) : "", billing: b.adsBilling, shopDomain: b.shopDomain ?? "" })} className="text-xs text-blue-400 hover:text-blue-300">Google Ads settings{b.supplier ? ` · invoices from ${b.supplier}` : ""}</button>
              ))}
            </div>
          );
        })}
      </div>

      <div>
        <h2 className="text-lg font-semibold text-white mb-2">Ads</h2>
        {d.ads.length === 0 ? <p style={muted}>No ads yet. Press + New ad to draft one.</p> : (
          <div className="border overflow-x-auto" style={card}>
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs" style={muted}><th className="py-2 px-3">Ad</th><th className="pr-3">Status</th><th className="pr-3 text-right">Budget / day</th><th className="pr-3 text-right">Max CPC</th><th className="pr-3 text-right">Spent (30 days)</th><th className="pr-3 text-right">Clicks</th><th className="pr-3 text-right">Avg CPC</th><th className="pr-3 text-right">Conversions</th><th className="pr-3 text-right">Sales</th><th className="pr-3"></th></tr></thead>
              <tbody>
                {d.ads.map(a => {
                  const st = AD_STATUSES.find(s => s.key === a.status);
                  const approves = d.brands.find(b => b.id === a.brandId)?.approves;
                  return (
                    <tr key={a.id} className="border-t align-top" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="py-2 px-3 text-white">
                        <div className="font-medium">{a.name}</div>
                        <div className="text-xs" style={muted}>{[a.brand.name, a.campaign?.name, a.headlines[0]].filter(Boolean).join(" · ")}</div>
                      </td>
                      <td className="pr-3 py-2 text-xs">
                        <span style={{ color: st?.color }}>{st?.label ?? a.status}</span>
                        {a.pausedReason && <div style={muted}>{a.pausedReason}</div>}
                        {a.lastError && <div className="text-red-400 max-w-xs">{a.lastError}</div>}
                      </td>
                      <td className="pr-3 py-2 text-right text-white">{gbp(a.dailyBudget)}</td>
                      <td className="pr-3 py-2 text-right text-white">{gbp(a.maxCpc)}</td>
                      <td className="pr-3 py-2 text-right text-white">{gbp(a.last30.cost)}</td>
                      <td className="pr-3 py-2 text-right text-white">{a.last30.clicks.toLocaleString("en-GB")}</td>
                      <td className="pr-3 py-2 text-right" style={a.last30.cpc != null && a.last30.cpc > a.maxCpc ? { color: "#f59e0b" } : { color: "white" }}>{a.last30.cpc == null ? "—" : gbp(a.last30.cpc)}</td>
                      <td className="pr-3 py-2 text-right text-white">{a.last30.conversions ? a.last30.conversions.toLocaleString("en-GB", { maximumFractionDigits: 1 }) : "—"}</td>
                      <td className="pr-3 py-2 text-right text-white">{a.last30.sales ? gbp(a.last30.sales) : "—"}</td>
                      <td className="pr-3 py-2 text-xs whitespace-nowrap space-x-3">
                        {["draft", "failed"].includes(a.status) && <button onClick={() => setForm({ id: a.id, brandId: String(a.brandId), name: a.name, campaignId: a.campaignId ? String(a.campaignId) : "", headlines: a.headlines.join("\n"), descriptions: a.descriptions.join("\n"), finalUrl: a.finalUrl, keywords: a.keywords.join("\n"), matchType: a.matchType, dailyBudget: String(a.dailyBudget), maxCpc: String(a.maxCpc) })} className="text-blue-400 hover:text-blue-300">Edit</button>}
                        {a.status === "draft" && approves && <button disabled={busy} onClick={() => act(a, "approve")} className="text-emerald-400 hover:text-emerald-300 disabled:opacity-50">Approve</button>}
                        {["failed", "approved"].includes(a.status) && approves && <button disabled={busy} onClick={() => act(a, "retry")} className="text-blue-400 hover:text-blue-300 disabled:opacity-50">Try again</button>}
                        {a.status === "live" && approves && <button disabled={busy} onClick={() => act(a, "pause")} className="text-amber-400 hover:text-amber-300 disabled:opacity-50">Pause</button>}
                        {a.status === "paused" && approves && <button disabled={busy} onClick={() => act(a, "resume")} className="text-emerald-400 hover:text-emerald-300 disabled:opacity-50">Restart</button>}
                        {["live", "paused", "approved", "failed"].includes(a.status) && approves && <button disabled={busy} onClick={() => act(a, "end")} className="hover:text-white disabled:opacity-50" style={muted}>End</button>}
                        {["draft", "failed"].includes(a.status) && <button disabled={busy} onClick={() => del(a)} className="hover:text-white disabled:opacity-50" style={muted}>Delete</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
