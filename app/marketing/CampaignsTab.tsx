"use client";
// Marketing › Campaigns (stage 2d, 6 Dec 2026): the campaign planner by month. Each campaign is a bar
// across the days it runs, coloured by its first brand. Open one for its goal, channels and posts.
// Posts are linked to a campaign in the post editor; the bot links its drafts when only one fits.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { fmtDayTime } from "@/lib/format";
import { CHANNELS, POST_STATUSES, channelLabel } from "@/lib/marketingCore";
import { barIn, stateOn } from "@/lib/marketingCampaignCore";
import { card, inp, inpStyle, muted } from "./marketingTypes";

type Campaign = { id: number; name: string; goal: string | null; startDate: string; endDate: string; brandIds: number[]; channels: string[]; notes: string | null; createdById: number | null; posts: Record<string, number> };
type Data = { admin: boolean; userId: number; month: string; days: number; campaigns: Campaign[]; brands: { id: number; name: string; color: string | null }[]; channels: string[] };
type Detail = Omit<Campaign, "posts"> & { posts: { id: number; title: string; channel: string | null; status: string; scheduledAt: string | null; postedUrl: string | null; brand: { name: string; color: string | null } | null }[] };
type Form = { id?: number; name: string; goal: string; startDate: string; endDate: string; brandIds: number[]; channels: string[]; notes: string };

const ukToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const shift = (month: string, n: number) => { const [y, m] = month.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const monthName = (month: string) => new Date(`${month}-01T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const send = (url: string, method: string, body?: unknown) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const STATE = { planned: { label: "Planned", color: "#a78bfa" }, running: { label: "Running", color: "#34d399" }, finished: { label: "Finished", color: "#9ca3af" } } as const;

export default function CampaignsTab() {
  const today = ukToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [d, setD] = useState<Data | null>(null);
  const [open, setOpen] = useState<Detail | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/marketing/campaigns?month=${month}`);
    if (r.ok) setD(await r.json());
  }, [month]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server when the month changes
  useEffect(() => { load(); }, [load]);

  async function show(id: number) {
    const r = await fetch(`/api/marketing/campaigns/${id}`);
    if (r.ok) setOpen(await r.json());
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    const r = await send(form.id ? `/api/marketing/campaigns/${form.id}` : "/api/marketing/campaigns", form.id ? "PUT" : "POST", form);
    setBusy(false);
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(x.error ?? "Couldn't save the campaign"); return; }
    setForm(null);
    if (x.startDate && !barIn(x, month)) setMonth(x.startDate.slice(0, 7));
    else await load();
    show(x.id);
  }
  async function del(c: Detail) {
    if (!(await confirmDialog(`Delete the campaign "${c.name}"? Its posts stay, just no longer linked to it.`))) return;
    const r = await send(`/api/marketing/campaigns/${c.id}`, "DELETE");
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't delete it"); return; }
    setOpen(null);
    load();
  }

  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const brandOf = (id: number) => d.brands.find(b => b.id === id);
  const colour = (c: Campaign) => brandOf(c.brandIds[0])?.color ?? "#60a5fa";
  const days = Array.from({ length: d.days }, (_, i) => i + 1);
  const dayStr = (n: number) => `${month}-${String(n).padStart(2, "0")}`;
  const weekend = (n: number) => [0, 6].includes(new Date(`${dayStr(n)}T12:00:00Z`).getUTCDay());
  const cols = `minmax(150px, 200px) repeat(${d.days}, minmax(20px, 1fr))`;
  const total = (c: Campaign) => Object.values(c.posts).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => setMonth(shift(month, -1))} aria-label="Previous month" className="px-2 py-1 border text-white" style={inpStyle}>‹</button>
          <h3 className="text-lg font-bold text-white min-w-40 text-center">{monthName(month)}</h3>
          <button onClick={() => setMonth(shift(month, 1))} aria-label="Next month" className="px-2 py-1 border text-white" style={inpStyle}>›</button>
          {month !== today.slice(0, 7) && <button onClick={() => setMonth(today.slice(0, 7))} className="text-xs text-blue-400 hover:text-blue-300">This month</button>}
        </div>
        <button onClick={() => setForm({ name: "", goal: "", startDate: today > `${month}-01` && today.startsWith(month) ? today : `${month}-01`, endDate: "", brandIds: d.brands[0] ? [d.brands[0].id] : [], channels: [], notes: "" })} className="px-3 py-1.5 text-white font-medium" style={{ backgroundColor: "var(--psg-blue)" }}>+ New campaign</button>
      </div>

      <div className="border overflow-x-auto" style={card}>
        <div className="grid min-w-[760px]" style={{ gridTemplateColumns: cols }}>
          <div className="px-3 py-1.5 text-xs border-b" style={{ ...muted, borderColor: "var(--psg-card-border)" }}>Campaign</div>
          {days.map(n => (
            <div key={n} className="py-1.5 text-center text-[10px] border-b" style={{ borderColor: "var(--psg-card-border)", color: dayStr(n) === today ? "#fff" : "var(--psg-muted)", fontWeight: dayStr(n) === today ? 700 : 400, backgroundColor: weekend(n) ? "rgba(255,255,255,0.03)" : undefined }}>{n}</div>
          ))}
          {d.campaigns.length === 0 && <div className="px-3 py-6 text-xs" style={{ ...muted, gridColumn: `1 / span ${d.days + 1}` }}>No campaigns in {monthName(month)}. Press + New campaign to plan one.</div>}
          {d.campaigns.map(c => {
            const bar = barIn(c, month)!;
            const st = STATE[stateOn(c, today)];
            return (
              <div key={c.id} className="contents">
                <button onClick={() => show(c.id)} className="px-3 py-2 text-left border-b hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)" }}>
                  <div className="text-white truncate" title={c.name}>{c.name}</div>
                  <div className="text-[10px]" style={{ color: st.color }}>{st.label} · {total(c)} post{total(c) === 1 ? "" : "s"}</div>
                </button>
                <div className="relative border-b" style={{ gridColumn: `2 / span ${d.days}`, borderColor: "var(--psg-card-border)" }}>
                  <div className="grid h-full" style={{ gridTemplateColumns: `repeat(${d.days}, minmax(20px, 1fr))` }}>
                    {days.map(n => <div key={n} style={{ backgroundColor: weekend(n) ? "rgba(255,255,255,0.03)" : undefined, borderLeft: dayStr(n) === today ? "1px solid rgba(255,255,255,0.4)" : undefined }} />)}
                  </div>
                  <button onClick={() => show(c.id)} title={`${c.name}: ${shortDay(c.startDate)} to ${shortDay(c.endDate)}`}
                    className="absolute top-2 bottom-2 text-[11px] text-white font-medium px-1.5 truncate text-left"
                    style={{
                      left: `calc(${((bar.from - 1) / d.days) * 100}% + 2px)`, width: `calc(${((bar.to - bar.from + 1) / d.days) * 100}% - 4px)`,
                      backgroundColor: `${colour(c)}cc`, borderRadius: `${bar.before ? 0 : 4}px ${bar.after ? 0 : 4}px ${bar.after ? 0 : 4}px ${bar.before ? 0 : 4}px`,
                    }}>
                    {bar.before ? "‹ " : ""}{c.name}{bar.after ? " ›" : ""}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {open && (
        <div className="border p-5 space-y-3" style={{ ...card, borderTop: `3px solid ${brandOf(open.brandIds[0])?.color ?? "#60a5fa"}` }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs" style={{ color: STATE[stateOn(open, today)].color }}>{STATE[stateOn(open, today)].label} · {shortDay(open.startDate)} to {shortDay(open.endDate)}</div>
              <h3 className="text-lg font-bold text-white">{open.name}</h3>
              {open.goal && <p className="text-white mt-1">{open.goal}</p>}
            </div>
            <div className="flex gap-3 text-xs">
              <button onClick={() => setForm({ id: open.id, name: open.name, goal: open.goal ?? "", startDate: open.startDate, endDate: open.endDate, brandIds: open.brandIds, channels: open.channels, notes: open.notes ?? "" })} className="text-blue-400 hover:text-blue-300">Edit</button>
              {(d.admin || open.createdById === d.userId) && <button onClick={() => del(open)} className="text-red-400 hover:text-red-300">Delete</button>}
              <button onClick={() => setOpen(null)} aria-label="Close" style={muted}>✕</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
            <span><span style={muted}>Brands </span><span className="text-white">{open.brandIds.map(id => brandOf(id)?.name ?? "another company's brand").join(", ")}</span></span>
            <span><span style={muted}>Channels </span><span className="text-white">{open.channels.length ? open.channels.map(channelLabel).join(", ") : "Any"}</span></span>
          </div>
          {open.notes && <p className="text-xs whitespace-pre-wrap" style={muted}>{open.notes}</p>}
          <div>
            <div className="text-xs mb-1.5" style={muted}>Posts ({open.posts.length})</div>
            {open.posts.length === 0 ? <p className="text-xs" style={muted}>None linked yet. Link a post to this campaign in the post editor (Posts tab); the bot links its drafts by itself when this is the only campaign that fits.</p> : (
              <ul className="space-y-1">
                {open.posts.map(p => {
                  const s = POST_STATUSES.find(x => x.key === p.status);
                  return (
                    <li key={p.id} className="flex flex-wrap items-baseline gap-2 text-xs">
                      <span className="px-1.5 rounded-full" style={{ backgroundColor: `${s?.color ?? "#9ca3af"}33`, color: s?.color ?? "#9ca3af" }}>{s?.label ?? p.status}</span>
                      <span className="text-white">{p.title}</span>
                      <span style={muted}>{p.brand?.name}{p.channel ? ` · ${channelLabel(p.channel)}` : ""}{p.scheduledAt ? ` · ${fmtDayTime(p.scheduledAt)}` : ""}</span>
                      {p.postedUrl && <a href={p.postedUrl} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300">View</a>}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {form && (
        <form onSubmit={save} className="border p-5 space-y-3" style={card}>
          <h3 className="text-base font-semibold text-white">{form.id ? "Edit campaign" : "New campaign"}</h3>
          <label className="block"><span className="block text-xs mb-1" style={muted}>Name *</span>
            <input required autoFocus className={inp} style={inpStyle} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Panto season build slots" /></label>
          <label className="block"><span className="block text-xs mb-1" style={muted}>Goal</span>
            <input className={inp} style={inpStyle} value={form.goal} onChange={e => setForm({ ...form, goal: e.target.value })} placeholder="e.g. Fill the TWS build calendar for January" /></label>
          <div className="grid grid-cols-2 gap-3 max-w-md">
            <label className="block"><span className="block text-xs mb-1" style={muted}>Starts *</span>
              <input required type="date" className={inp} style={inpStyle} value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Ends *</span>
              <input required type="date" min={form.startDate || undefined} className={inp} style={inpStyle} value={form.endDate} onChange={e => setForm({ ...form, endDate: e.target.value })} /></label>
          </div>
          <fieldset>
            <legend className="text-xs mb-1" style={muted}>Brands *</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {d.brands.map(b => (
                <label key={b.id} className="flex items-center gap-1.5 text-white"><input type="checkbox" checked={form.brandIds.includes(b.id)} onChange={e => setForm({ ...form, brandIds: e.target.checked ? [...form.brandIds, b.id] : form.brandIds.filter(x => x !== b.id) })} />{b.name}</label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="text-xs mb-1" style={muted}>Channels (none ticked = any)</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {d.channels.map(k => (
                <label key={k} className="flex items-center gap-1.5 text-white"><input type="checkbox" checked={form.channels.includes(k)} onChange={e => setForm({ ...form, channels: e.target.checked ? [...form.channels, k] : form.channels.filter(x => x !== k) })} />{CHANNELS.find(c => c.key === k)?.label ?? k}</label>
              ))}
            </div>
          </fieldset>
          <label className="block"><span className="block text-xs mb-1" style={muted}>Notes</span>
            <textarea rows={3} className={inp} style={inpStyle} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder="Key messages, offers, links, who's involved" /></label>
          <div className="flex gap-3">
            <button disabled={busy} className="px-3 py-1.5 text-white font-medium disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{form.id ? "Save" : "Plan it"}</button>
            <button type="button" onClick={() => setForm(null)} className="text-xs" style={muted}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
