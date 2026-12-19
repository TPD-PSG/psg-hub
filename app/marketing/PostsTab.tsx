"use client";
// Marketing › Posts (6 Dec 2026, from the old Marketing page): every post by month (calendar, Mon–Sun)
// or as a list. Each post is one brand on one channel. People write drafts here; Approved,
// Scheduled and Posted only come from an approved batch.
import { SOURCE_LABEL } from "@/lib/marketingBotCore";
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { fmtDayTime } from "@/lib/format";
import { POST_CHANNELS, POST_STATUSES, channelLabel, channelShort } from "@/lib/marketingCore";
import { useSession } from "next-auth/react";
import { card, inp, inpStyle, muted, type Asset, type Brand, type Post } from "./marketingTypes";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const BLANK = { title: "", caption: "", brandId: "", channel: "", scheduledAt: "", productionId: "", link: "", tags: "", notes: "", campaignId: "", assetIds: [] as number[] };
const status = (k: string) => POST_STATUSES.find(s => s.key === k) ?? POST_STATUSES[0];
const thisMonth = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`; };
const localInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function PostsTab({ admin, initialView }: { admin: boolean; initialView: "calendar" | "list" }) {
  const { data: session } = useSession();
  const me = Number((session?.user as { id?: string } | undefined)?.id);
  const [view, setView] = useState(initialView);
  const [month, setMonth] = useState(thisMonth);
  const [posts, setPosts] = useState<Post[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [productions, setProductions] = useState<{ id: number; name: string }[]>([]);
  const [fStatus, setFStatus] = useState("all");
  const [fBrand, setFBrand] = useState("all");
  const [selected, setSelected] = useState<Post | null>(null);
  const [form, setForm] = useState<typeof BLANK | null>(null);
  const [editing, setEditing] = useState<Post | null>(null);
  const [saving, setSaving] = useState(false);
  const [cleared, setCleared] = useState<Asset[]>([]);
  const [campaigns, setCampaigns] = useState<{ id: number; name: string; brandIds: number[]; startDate: string; endDate: string }[]>([]);
  // Only cleared pictures can go on a post: the picker offers the brand's cleared ones (and unbranded)
  const pickBrand = form?.brandId ?? "";
  useEffect(() => {
    if (!pickBrand) return;
    let live = true;
    fetch("/api/marketing/assets?rights=cleared").then(r => (r.ok ? r.json() : null)).then(d => { if (live && d?.assets) setCleared(d.assets.filter((a: Asset) => !a.brandId || String(a.brandId) === pickBrand)); }).catch(() => {});
    return () => { live = false; };
  }, [pickBrand]);

  // Campaigns running in the month the post is planned for (stage 2d)
  const formMonth = form ? (form.scheduledAt || new Date().toISOString()).slice(0, 7) : null;
  useEffect(() => {
    if (!formMonth) return;
    let live = true;
    fetch(`/api/marketing/campaigns?month=${formMonth}`).then(r => (r.ok ? r.json() : null)).then(d => { if (live && d?.campaigns) setCampaigns(d.campaigns); }).catch(() => {});
    return () => { live = false; };
  }, [formMonth]);

  const load = useCallback(async () => {
    const q = new URLSearchParams();
    if (view === "calendar") q.set("month", month);
    if (fStatus !== "all") q.set("status", fStatus);
    if (fBrand !== "all") q.set("brandId", fBrand);
    const r = await fetch(`/api/marketing?${q}`);
    if (r.ok) setPosts(await r.json());
  }, [view, month, fStatus, fBrand]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server when the filters change
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    fetch("/api/marketing/brands").then(r => (r.ok ? r.json() : null)).then(x => { if (x?.brands) setBrands(x.brands); }).catch(() => {});
    fetch("/api/productions").then(r => (r.ok ? r.json() : [])).then(x => { if (Array.isArray(x)) setProductions(x); }).catch(() => {});
  }, []);

  const activeBrands = brands.filter(b => b.active);
  function openNew(day?: string) {
    const b = activeBrands.length === 1 ? activeBrands[0] : null;
    setEditing(null);
    setForm({ ...BLANK, brandId: b ? String(b.id) : "", channel: b?.channels[0]?.platform ?? "", scheduledAt: day ? `${day}T09:00` : "" });
  }
  function openEdit(p: Post) {
    setEditing(p); setSelected(null);
    setForm({ title: p.title, caption: p.caption ?? "", brandId: p.brandId ? String(p.brandId) : "", channel: p.channel ?? "", scheduledAt: localInput(p.scheduledAt), productionId: p.productionId ? String(p.productionId) : "", link: p.link ?? "", tags: p.tags ?? "", notes: p.notes ?? "", campaignId: p.campaign ? String(p.campaign.id) : "", assetIds: (p.assets ?? []).map(x => x.asset.id) });
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    const body = { ...form, brandId: Number(form.brandId) || null, scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null, productionId: form.productionId || null, campaignId: form.campaignId || null };
    const r = await fetch(editing ? `/api/marketing/${editing.id}` : "/api/marketing", { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setSaving(false);
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't save the post"); return; }
    setForm(null); setEditing(null); load();
  }
  async function setStatus(p: Post, s: string) {
    const r = await fetch(`/api/marketing/${p.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: s }) });
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't change it"); return; }
    const u = await r.json();
    setPosts(ps => ps.map(x => (x.id === u.id ? u : x))); setSelected(u);
  }
  async function del(p: Post) {
    if (!(await confirmDialog(`Delete the draft "${p.title}"?`))) return;
    const r = await fetch(`/api/marketing/${p.id}`, { method: "DELETE" });
    if (!r.ok) { await alertDialog((await r.json().catch(() => ({}))).error ?? "Couldn't delete it"); return; }
    setSelected(null); load();
  }
  const canDelete = (p: Post) => ["draft", "sent_back", "cancelled"].includes(p.status) && (admin || p.createdByUserId === me);

  // Calendar: Monday-first weeks
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const cells: (number | null)[] = [...Array((first.getDay() + 6) % 7).fill(null), ...Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const onDay = (day: number) => posts.filter(p => { const d = p.scheduledAt ? new Date(p.scheduledAt) : null; return d && d.getFullYear() === y && d.getMonth() + 1 === m && d.getDate() === day; });
  const shift = (n: number) => { const d = new Date(y, m - 1 + n, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); };
  const now = new Date();
  const brandChannels = form ? activeBrands.find(b => String(b.id) === form.brandId)?.channels.map(c => c.platform) ?? [] : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex border" style={{ borderColor: "var(--psg-card-border)" }}>
          {(["calendar", "list"] as const).map(v => (
            <button key={v} onClick={() => setView(v)} className="px-3 py-1.5 text-xs capitalize" style={{ backgroundColor: view === v ? "var(--psg-blue)" : "transparent", color: view === v ? "#fff" : "var(--psg-muted)" }}>{v}</button>
          ))}
        </div>
        <select aria-label="Brand" value={fBrand} onChange={e => setFBrand(e.target.value)} className="text-xs px-2 py-1.5 border text-white" style={inpStyle}>
          <option value="all">All brands</option>
          {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select aria-label="Status" value={fStatus} onChange={e => setFStatus(e.target.value)} className="text-xs px-2 py-1.5 border text-white" style={inpStyle}>
          <option value="all">Every status</option>
          {POST_STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <button onClick={() => openNew()} className="ml-auto text-sm px-4 py-2 font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>+ New post</button>
      </div>

      {view === "calendar" ? (
        <div className="border overflow-x-auto" style={card}>
          <div className="flex items-center justify-between px-4 py-2.5 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
            <button onClick={() => shift(-1)} aria-label="Previous month" className="w-7 h-7 hover:bg-white/10" style={muted}>‹</button>
            <span className="text-sm font-semibold text-white">{first.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span>
            <button onClick={() => shift(1)} aria-label="Next month" className="w-7 h-7 hover:bg-white/10" style={muted}>›</button>
          </div>
          <div className="grid grid-cols-7 min-w-[640px]">
            {DAYS.map(d => <div key={d} className="py-2 text-center text-xs font-semibold uppercase tracking-wider border-b" style={{ ...muted, borderColor: "var(--psg-card-border)" }}>{d}</div>)}
            {cells.map((day, i) => {
              // Today (10 Dec 2026): white ring and the date in a white circle, as on the other calendars
              const isToday = !!day && day === now.getDate() && m === now.getMonth() + 1 && y === now.getFullYear();
              return (
              <div key={i} className="group border-b border-r p-1.5 min-h-[92px]" aria-current={isToday ? "date" : undefined} title={isToday ? "Today" : undefined}
                style={{ borderColor: "var(--psg-card-border)", backgroundColor: day ? "transparent" : "rgba(255,255,255,0.015)", ...(isToday ? { boxShadow: "inset 0 0 0 2px #f8fafc, inset 0 0 14px rgba(248,250,252,0.18)" } : {}) }}>
                {day && (
                  <>
                    <div className="flex items-center justify-between mb-1">
                      <span className={`text-xs w-6 h-6 flex items-center justify-center rounded-full ${isToday ? "font-bold" : ""}`} style={isToday ? { backgroundColor: "#f8fafc", color: "#0a1941" } : { backgroundColor: "transparent", color: "var(--psg-muted)" }}>{day}</span>
                      <button onClick={() => openNew(`${month}-${String(day).padStart(2, "0")}`)} aria-label={`Add a post on ${day}`} className="w-5 h-5 text-xs opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-white/10" style={muted}>+</button>
                    </div>
                    <div className="space-y-0.5">
                      {onDay(day).slice(0, 4).map(p => (
                        <button key={p.id} onClick={() => setSelected(p)} title={p.title} className="w-full text-left text-xs px-1.5 py-0.5 truncate text-white" style={{ backgroundColor: `${status(p.status).color}2e`, borderLeft: `3px solid ${p.brand?.color ?? status(p.status).color}` }}>
                          {channelShort(p.channel)} · {p.title}
                        </button>
                      ))}
                      {onDay(day).length > 4 && <p className="text-xs pl-1" style={muted}>+{onDay(day).length - 4} more</p>}
                    </div>
                  </>
                )}
              </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="border overflow-x-auto" style={card}>
          {posts.length === 0 ? <p className="text-center py-10 text-sm" style={muted}>No posts found.</p> : (
            <table className="w-full text-sm min-w-[640px]">
              <thead>
                <tr className="text-left border-b" style={{ borderColor: "var(--psg-card-border)" }}>
                  {["Post", "Brand", "Channel", "When", "Status"].map(h => <th key={h} className="px-4 py-3 font-medium text-white">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {posts.map(p => (
                  <tr key={p.id} onClick={() => setSelected(p)} className="border-b hover:bg-white/5 cursor-pointer" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="px-4 py-3"><div className="font-medium text-white">{p.title}</div>{p.caption && <div className="text-xs truncate max-w-xs" style={muted}>{p.caption}</div>}</td>
                    <td className="px-4 py-3 text-xs"><span className="inline-block w-2 h-2 mr-1.5" style={{ backgroundColor: p.brand?.color ?? "#9ca3af" }} />{p.brand?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-xs" style={muted}>{channelLabel(p.channel)}</td>
                    <td className="px-4 py-3 text-xs" style={muted}>{p.scheduledAt ? fmtDayTime(p.scheduledAt) : "Not set"}</td>
                    <td className="px-4 py-3"><span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: `${status(p.status).color}33`, color: status(p.status).color }}>{status(p.status).label}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {selected && (
        <div className="fixed inset-y-0 right-0 w-96 max-w-full z-50 flex flex-col border-l shadow-2xl" style={card}>
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white">{selected.title}</h2>
              <p className="text-xs mt-0.5" style={muted}>{selected.brand?.name ?? "No brand"} · {channelLabel(selected.channel)}</p>
            </div>
            <button onClick={() => setSelected(null)} aria-label="Close" className="text-lg hover:text-white" style={muted}>✕</button>
          </div>
          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
            <div>
              <p className="text-xs mb-1" style={muted}>Status</p>
              <span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: `${status(selected.status).color}33`, color: status(selected.status).color }}>{status(selected.status).label}</span>
              {["draft", "sent_back"].includes(selected.status) && <p className="text-xs mt-2" style={muted}>Drafts go out only after they&apos;re approved in a weekly batch.</p>}
              {selected.status === "in_batch" && <p className="text-xs mt-2" style={muted}>In next week&apos;s batch, waiting for the approver. You can still edit it.</p>}
            </div>
            {selected.scheduledAt && <div><p className="text-xs" style={muted}>Planned for</p><p className="text-white">{fmtDayTime(selected.scheduledAt)}</p></div>}
            {selected.caption && <div><p className="text-xs" style={muted}>Copy</p><p className="text-white whitespace-pre-wrap">{selected.caption}</p></div>}
            {!!selected.assets?.length && <div><p className="text-xs" style={muted}>Pictures</p><p className="text-white">{selected.assets.map(x => x.asset.title + (x.asset.needsCredit && x.asset.creditLine ? ` (${x.asset.creditLine})` : "")).join(", ")}</p></div>}
            {selected.campaign && <div><p className="text-xs" style={muted}>Campaign</p><p className="text-white">{selected.campaign.name}</p></div>}
            {selected.production && <div><p className="text-xs" style={muted}>Production</p><p className="text-white">{selected.production.name}</p></div>}
            {selected.link && <div><p className="text-xs" style={muted}>Link</p><a href={selected.link} target="_blank" rel="noopener noreferrer" className="text-blue-400 break-all">{selected.link}</a></div>}
            {selected.tags && <div><p className="text-xs" style={muted}>Tags</p><p className="text-white">{selected.tags}</p></div>}
            {selected.notes && <div><p className="text-xs" style={muted}>Notes</p><p style={muted}>{selected.notes}</p></div>}
            {selected.createdByUser ? <div><p className="text-xs" style={muted}>Made by</p><p className="text-white">{selected.createdByUser.name}</p></div>
              : selected.byBot ? <div><p className="text-xs" style={muted}>Made by</p><p className="text-white">The marketing bot</p></div> : null}
            {selected.sourceLabel && <div><p className="text-xs" style={muted}>About</p><p className="text-white">{SOURCE_LABEL[selected.sourceType ?? ""] ? `${SOURCE_LABEL[selected.sourceType ?? ""]}: ` : ""}{selected.sourceLabel}</p></div>}
            {selected.sentBackNote && <div><p className="text-xs" style={muted}>Sent back with</p><p className="text-white">{selected.sentBackNote}</p></div>}
            {selected.postedUrl && <div><p className="text-xs" style={muted}>Posted</p><a href={selected.postedUrl} target="_blank" rel="noreferrer" className="text-blue-400 hover:text-blue-300 break-all">See it on {channelLabel(selected.channel ?? "")}</a></div>}
            {selected.lastError && <div><p className="text-xs" style={muted}>{selected.status === "failed" ? "Why it failed" : "Why it's waiting"}</p><p className={selected.status === "failed" ? "text-red-400" : "text-amber-400"}>{selected.lastError}</p></div>}
            <PostHistory postId={selected.id} />
          </div>
          <div className="px-5 py-4 border-t flex flex-wrap gap-2" style={{ borderColor: "var(--psg-card-border)" }}>
            {selected.status !== "posted" && <button onClick={() => openEdit(selected)} className="flex-1 py-2 text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Edit</button>}
            {selected.status === "cancelled" && <button onClick={() => setStatus(selected, "draft")} className="px-3 py-2 text-sm border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Back to draft</button>}
            {["draft", "sent_back", "in_batch"].includes(selected.status) && <button onClick={() => setStatus(selected, "cancelled")} className="px-3 py-2 text-sm border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel it</button>}
            {canDelete(selected) && <button onClick={() => del(selected)} className="px-3 py-2 text-sm border text-red-400" style={{ borderColor: "rgba(248,113,113,0.3)" }}>Delete</button>}
          </div>
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: "rgba(0,0,0,0.6)" }}>
          <form onSubmit={save} className="w-full max-w-lg border p-6 space-y-4 max-h-[90vh] overflow-y-auto" style={card}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">{editing ? "Edit post" : "New post"}</h2>
              <button type="button" onClick={() => setForm(null)} aria-label="Close" className="text-lg hover:text-white" style={muted}>✕</button>
            </div>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Title *</span>
              <input required className={inp} style={inpStyle} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Set build signed off at the Lyric" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="block text-xs mb-1" style={muted}>Brand *</span>
                <select required className={inp} style={inpStyle} value={form.brandId} onChange={e => { const b = activeBrands.find(x => String(x.id) === e.target.value); setForm({ ...form, brandId: e.target.value, channel: b?.channels.some(c => c.platform === form.channel) ? form.channel : b?.channels[0]?.platform ?? "" }); }}>
                  <option value="">Pick…</option>
                  {activeBrands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select></label>
              <label className="block"><span className="block text-xs mb-1" style={muted}>Channel *</span>
                <select required className={inp} style={inpStyle} value={form.channel} onChange={e => setForm({ ...form, channel: e.target.value })}>
                  <option value="">Pick…</option>
                  {editing?.channel && !POST_CHANNELS.some(c => c.key === editing.channel) && <option value={editing.channel}>{channelLabel(editing.channel)}</option>}
                  {POST_CHANNELS.map(c => <option key={c.key} value={c.key}>{c.label}{form.brandId && !brandChannels.includes(c.key) ? " (not one of this brand's)" : ""}</option>)}
                </select></label>
            </div>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Copy</span>
              <textarea rows={5} className={inp} style={inpStyle} value={form.caption} onChange={e => setForm({ ...form, caption: e.target.value })} placeholder="The words of the post" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="block text-xs mb-1" style={muted}>Planned for</span>
                <input type="datetime-local" className={inp} style={inpStyle} value={form.scheduledAt} onChange={e => setForm({ ...form, scheduledAt: e.target.value })} /></label>
              <label className="block"><span className="block text-xs mb-1" style={muted}>Production</span>
                <select className={inp} style={inpStyle} value={form.productionId} onChange={e => setForm({ ...form, productionId: e.target.value })}>
                  <option value="">None</option>
                  {productions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select></label>
            </div>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Campaign</span>
              <select className={inp} style={inpStyle} value={form.campaignId} onChange={e => setForm({ ...form, campaignId: e.target.value })}>
                <option value="">None</option>
                {editing?.campaign && !campaigns.some(c => c.id === editing.campaign!.id) && <option value={editing.campaign.id}>{editing.campaign.name}</option>}
                {campaigns.filter(c => !form.brandId || c.brandIds.includes(Number(form.brandId))).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></label>
            <fieldset>
              <legend className="text-xs mb-1.5" style={muted}>Pictures and video — cleared ones only</legend>
              {!form.brandId ? <p className="text-xs" style={muted}>Pick the brand first.</p> : cleared.length === 0 ? <p className="text-xs" style={muted}>No cleared assets for this brand yet (Assets &amp; rights).</p> : (
                <div className="grid grid-cols-4 gap-1.5 max-h-40 overflow-y-auto">
                  {cleared.map(a => {
                    const on = form.assetIds.includes(a.id);
                    return (
                      <button type="button" key={a.id} title={a.title} aria-pressed={on} onClick={() => setForm({ ...form, assetIds: on ? form.assetIds.filter(x => x !== a.id) : [...form.assetIds, a.id] })}
                        className="aspect-square overflow-hidden flex items-center justify-center text-[10px] text-white" style={{ outline: on ? "2px solid #60a5fa" : "1px solid var(--psg-card-border)", backgroundColor: "rgba(37,99,235,0.3)" }}>
                        {a.fileMime.startsWith("image/") && !a.fileMime.includes("hei")
                          // eslint-disable-next-line @next/next/no-img-element -- a stored file served by the Hub
                          ? <img src={`/api/marketing/assets/${a.id}/file`} alt="" loading="lazy" className="w-full h-full object-cover" />
                          : <span className="px-1 truncate">{a.title}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
              {form.assetIds.length > 0 && <p className="text-xs mt-1" style={muted}>{form.assetIds.length} picked</p>}
            </fieldset>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Link</span>
              <input type="url" className={inp} style={inpStyle} value={form.link} onChange={e => setForm({ ...form, link: e.target.value })} placeholder="https://…" /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Tags (comma-separated)</span>
              <input className={inp} style={inpStyle} value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} /></label>
            <label className="block"><span className="block text-xs mb-1" style={muted}>Notes</span>
              <textarea rows={2} className={inp} style={inpStyle} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></label>
            <p className="text-xs" style={muted}>Saved as a draft. It goes out only after it&apos;s approved in a weekly batch.</p>
            <div className="flex gap-2">
              <button type="submit" disabled={saving} className="flex-1 py-2 text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{saving ? "Saving…" : editing ? "Save changes" : "Add draft"}</button>
              <button type="button" onClick={() => setForm(null)} className="px-4 py-2 text-sm border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// One post's record (stage 1e): approvals, changes, and what was posted or failed, newest first
const ACTION: Record<string, string> = { approved: "Approved", sent_back: "Sent back", redrafted: "Redrafted by the bot", rejected: "Rejected", changed: "Changed after approval", cancelled: "Cancelled", posted: "Posted", failed: "Failed" };
function PostHistory({ postId }: { postId: number }) {
  const [rows, setRows] = useState<{ id: number; at: string; action: string; detail: string | null; user: { name: string } | null }[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/marketing/audit?postId=${postId}`).then(r => (r.ok ? r.json() : [])).then(x => { if (live) setRows(Array.isArray(x) ? x : []); }).catch(() => {});
    return () => { live = false; };
  }, [postId]);
  if (!rows?.length) return null;
  return (
    <div>
      <p className="text-xs" style={muted}>History</p>
      <ul className="space-y-1 mt-1">
        {rows.map(r => (
          <li key={r.id} className="text-xs">
            <span className="text-white">{ACTION[r.action] ?? r.action}</span>
            <span style={muted}> · {new Date(r.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{r.user ? ` · ${r.user.name}` : ""}</span>
            {r.detail && <span className="block" style={muted}>{r.detail}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
