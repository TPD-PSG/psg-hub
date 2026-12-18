"use client";

// Admin › TV screens (14 Dec 2026): set up a wall screen, pick its pages and hours, copy its secret link
// to open on the TV, and switch the link off or swap it for a new one.
import LinkTv from "@/components/LinkTv";
import { useCallback, useEffect, useState } from "react";
import { isOffice, PLACES, TV_PAGES, SEASONAL } from "@/lib/tvScreenCore";

const card = "rounded-xl border p-4";
const cardStyle = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "text-sm rounded border px-2 py-1.5 bg-transparent text-white";
const inpStyle = { borderColor: "rgba(255,255,255,0.2)" };
const btn = "text-sm px-3 py-1.5 rounded border";
const btnStyle = { borderColor: "rgba(255,255,255,0.25)", color: "#fff" };

type Screen = {
  id: number; name: string; place: string; placeLabel: string; entityId: number | null; token: string; active: boolean;
  pages: string[]; secondsPerPage: number; dayStart: string; dayEnd: string; showMoney: boolean; managerIds: number[]; seasonal: string;
  lastSeenAt: string | null;
};
type Company = { id: number; name: string; shortName: string | null; color: string | null };
type Person = { id: number; name: string };
type Draft = Omit<Screen, "id" | "placeLabel" | "token" | "active" | "lastSeenAt">;

const BLANK: Draft = { name: "", place: "office", entityId: null, pages: ["welcome"], secondsPerPage: 20, dayStart: "07:00", dayEnd: "19:00", showMoney: false, managerIds: [], seasonal: "limited" };
const ago = (iso: string | null) => {
  if (!iso) return "Not opened yet";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60e3);
  if (m < 10) return "On now";
  if (m < 60) return `Last seen ${m} minutes ago`;
  return `Last seen ${new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
};

export default function TvScreensAdmin() {
  const [screens, setScreens] = useState<Screen[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(BLANK);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/tv-screens").catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setLoading(false);
    if (!r?.ok || !j) return setError(j?.error ?? "TV screens didn't load. Try again.");
    setScreens(j.screens); setCompanies(j.companies); setPeople(j.people);
  }, []);
  useEffect(() => { const t = setTimeout(load, 0); return () => clearTimeout(t); }, [load]);

  const link = (s: Screen) => `${location.origin}/tv/${s.token}`;
  const start = (s?: Screen) => {
    setError("");
    if (!s) { setDraft(BLANK); setEditing("new"); return; }
    setDraft({ name: s.name, place: s.place, entityId: s.entityId, pages: s.pages, secondsPerPage: s.secondsPerPage, dayStart: s.dayStart, dayEnd: s.dayEnd, showMoney: s.showMoney, managerIds: s.managerIds, seasonal: s.seasonal });
    setEditing(s.id);
  };

  async function send(url: string, method: string, body?: unknown) {
    setSaving(true); setError("");
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setSaving(false);
    if (!r?.ok) { setError(j?.error ?? "That didn't save. Try again."); return false; }
    await load();
    return true;
  }

  async function save() {
    const ok = editing === "new" ? await send("/api/admin/tv-screens", "POST", draft) : await send(`/api/admin/tv-screens/${editing}`, "PATCH", draft);
    if (ok) setEditing(null);
  }

  async function newLink(s: Screen) {
    if (!confirm(`Give "${s.name}" a new link? The TV showing the old link stops straight away, and you'll need to open the new link on it.`)) return;
    await send(`/api/admin/tv-screens/${s.id}`, "PATCH", { newLink: true });
  }
  async function remove(s: Screen) {
    if (!confirm(`Delete "${s.name}"? Its link stops working. This can't be undone.`)) return;
    await send(`/api/admin/tv-screens/${s.id}`, "DELETE");
  }
  async function copy(s: Screen) {
    await navigator.clipboard?.writeText(link(s)).catch(() => null);
    setCopied(s.id); setTimeout(() => setCopied(null), 2000);
  }

  const togglePage = (k: string) => setDraft(d => ({ ...d, pages: d.pages.includes(k) ? d.pages.filter(p => p !== k) : [...d.pages, k] }));
  const movePage = (k: string, by: number) => setDraft(d => {
    const i = d.pages.indexOf(k), j = i + by;
    if (i < 0 || j < 0 || j >= d.pages.length) return d;
    const p = [...d.pages]; [p[i], p[j]] = [p[j], p[i]];
    return { ...d, pages: p };
  });
  const toggleManager = (id: number) => setDraft(d => ({ ...d, managerIds: d.managerIds.includes(id) ? d.managerIds.filter(x => x !== id) : [...d.managerIds, id] }));

  const form = (
    <div className={card} style={cardStyle}>
      <h2 className="text-base font-semibold text-white mb-3">{editing === "new" ? "Set up a screen" : "Change screen"}</h2>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm flex flex-col gap-1"><span style={muted}>Name</span>
          <input className={inp} style={inpStyle} value={draft.name} maxLength={80} placeholder="e.g. Workshop floor" onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
        <label className="text-sm flex flex-col gap-1"><span style={muted}>Where it is</span>
          <select className={inp} style={inpStyle} value={draft.place} onChange={e => setDraft({ ...draft, place: e.target.value, showMoney: isOffice(e.target.value) ? draft.showMoney : false })}>
            {PLACES.map(p => <option key={p.key} value={p.key} style={{ color: "#000" }}>{p.label}</option>)}
          </select></label>
        <label className="text-sm flex flex-col gap-1"><span style={muted}>Look (colours and logo)</span>
          <select className={inp} style={inpStyle} value={draft.entityId ?? ""} onChange={e => setDraft({ ...draft, entityId: e.target.value ? Number(e.target.value) : null })}>
            <option value="" style={{ color: "#000" }}>PSG (navy)</option>
            {companies.map(c => <option key={c.id} value={c.id} style={{ color: "#000" }}>{c.shortName || c.name}</option>)}
          </select></label>
        <label className="text-sm flex flex-col gap-1"><span style={muted}>Seconds on each page</span>
          <input type="number" min={5} max={600} className={inp} style={inpStyle} value={draft.secondsPerPage} onChange={e => setDraft({ ...draft, secondsPerPage: Number(e.target.value) })} /></label>
        <div className="text-sm flex flex-col gap-1 md:col-span-2"><span style={muted}>Day hours (outside these it dims to a clock)</span>
          <div className="flex items-center gap-2">
            <input type="time" className={inp} style={inpStyle} value={draft.dayStart} onChange={e => setDraft({ ...draft, dayStart: e.target.value })} />
            <span style={muted}>to</span>
            <input type="time" className={inp} style={inpStyle} value={draft.dayEnd} onChange={e => setDraft({ ...draft, dayEnd: e.target.value })} />
          </div></div>
        <label className="text-sm flex flex-col gap-1 md:col-span-2"><span style={muted}>Seasonal effects (like the Christmas snow)</span>
          <select className={inp} style={inpStyle} value={draft.seasonal} onChange={e => setDraft({ ...draft, seasonal: e.target.value })}>
            {SEASONAL.map(o => <option key={o.key} value={o.key} style={{ color: "#000" }}>{o.label}</option>)}
          </select></label>
      </div>

      <div className="mt-4">
        <div className="text-sm mb-1" style={muted}>Pages, in the order they show</div>
        <div className="flex flex-col gap-1.5">
          {[...draft.pages.map(k => TV_PAGES.find(p => p.key === k)!).filter(Boolean), ...TV_PAGES.filter(p => !draft.pages.includes(p.key))].map(p => {
            const on = draft.pages.includes(p.key);
            const office = "officeOnly" in p && p.officeOnly;
            const blocked = office && !isOffice(draft.place);
            return (
              <div key={p.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={on} disabled={blocked} onChange={() => togglePage(p.key)} id={`tv-page-${p.key}`} />
                <label htmlFor={`tv-page-${p.key}`} className="text-white">{p.label}</label>
                <span style={muted}>· {p.note}{!p.ready && " (coming soon)"}{blocked && " (PSG offices only)"}</span>
                {on && <span className="ml-auto flex gap-1">
                  <button type="button" className="px-2 rounded border" style={btnStyle} onClick={() => movePage(p.key, -1)} aria-label={`Move ${p.label} up`}>↑</button>
                  <button type="button" className="px-2 rounded border" style={btnStyle} onClick={() => movePage(p.key, 1)} aria-label={`Move ${p.label} down`}>↓</button>
                </span>}
              </div>
            );
          })}
        </div>
        <p className="text-xs mt-2" style={muted}>Pages marked coming soon can be ticked now; they&apos;ll show on the screen once they&apos;re built.</p>
      </div>

      {isOffice(draft.place) && (
        <label className="mt-4 flex items-start gap-2 text-sm">
          <input type="checkbox" checked={draft.showMoney} onChange={e => setDraft({ ...draft, showMoney: e.target.checked })} className="mt-0.5" />
          <span className="text-white">Allow money on this screen<span className="block" style={muted}>Budgets and invoices. Only PSG London and PSG Stoke office screens can show money; visitors may see it.</span></span>
        </label>
      )}

      <div className="mt-4">
        <div className="text-sm mb-1" style={muted}>People who look after this screen (as well as admins)</div>
        <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
          {people.map(p => {
            const on = draft.managerIds.includes(p.id);
            return <button key={p.id} type="button" onClick={() => toggleManager(p.id)} className="text-xs px-2 py-1 rounded-full border"
              style={{ borderColor: on ? "var(--psg-accent, #4f7cff)" : "rgba(255,255,255,0.2)", backgroundColor: on ? "rgba(79,124,255,0.2)" : "transparent", color: on ? "#fff" : "var(--psg-muted)" }}>{p.name}</button>;
          })}
        </div>
        <p className="text-xs mt-1" style={muted}>They can put up announcements and change the pages in My TV screens.</p>
      </div>

      <div className="flex gap-2 mt-4">
        <button type="button" disabled={saving} onClick={save} className={btn} style={{ ...btnStyle, backgroundColor: "var(--psg-accent, #4f7cff)", borderColor: "transparent" }}>{saving ? "Saving…" : editing === "new" ? "Set up screen" : "Save"}</button>
        <button type="button" onClick={() => { setEditing(null); setError(""); }} className={btn} style={btnStyle}>Cancel</button>
      </div>
    </div>
  );

  return (
    <div className="w-full ">
      <h1 className="text-xl font-semibold text-white mb-1">TV screens</h1>
      <p className="text-sm mb-4" style={muted}>Wall screens at PSG London, PSG Stoke, The Workshop Stoke, the yard and Unit 2. Set one up, then open its link in the TV&apos;s web browser and leave it there. The link is the screen&apos;s key, so don&apos;t share it; give the screen a new link if it gets out.</p>

      {error && <p className="text-sm mb-3" style={{ color: "#f28b82" }}>{error}</p>}
      {editing === null && <div className="flex gap-2 mb-4">
        <button type="button" onClick={() => start()} className={btn} style={btnStyle}>+ Set up a screen</button>
        <a href="/tv-screens" className={btn} style={btnStyle}>Announcements: My TV screens</a>
      </div>}
      {editing === "new" && <div className="mb-4">{form}</div>}

      {loading ? <p className="text-sm" style={muted}>Loading…</p> : screens.length === 0 && editing === null ? (
        <p className="text-sm" style={muted}>No screens yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {screens.map(s => editing === s.id ? <div key={s.id}>{form}</div> : (
            <div key={s.id} className={card} style={{ ...cardStyle, opacity: s.active ? 1 : 0.6 }}>
              <div className="flex flex-wrap items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-white font-semibold">{s.name} <span className="font-normal text-sm" style={muted}>· {s.placeLabel}{!s.active && " · switched off"}</span></div>
                  <div className="text-sm mt-0.5" style={muted}>
                    {s.pages.map(k => TV_PAGES.find(p => p.key === k)?.label).filter(Boolean).join(", ")} · {s.secondsPerPage}s a page · {s.dayStart}–{s.dayEnd}{s.seasonal === "off" ? " · no seasonal effects" : s.seasonal === "always" ? " · seasonal effects all the time" : ""}{s.showMoney && " · money allowed"}
                  </div>
                  <div className="text-xs mt-1" style={muted}>{ago(s.lastSeenAt)}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {s.active && <LinkTv screenId={s.id} screenName={s.name} />}
                  {s.active && <button type="button" onClick={() => copy(s)} className={btn} style={btnStyle}>{copied === s.id ? "Copied" : "Copy link"}</button>}
                  {s.active && <a href={`/tv/${s.token}`} target="_blank" rel="noreferrer" className={btn} style={btnStyle}>Open</a>}
                  <button type="button" onClick={() => start(s)} className={btn} style={btnStyle}>Change</button>
                  <button type="button" onClick={() => newLink(s)} className={btn} style={btnStyle}>New link</button>
                  <button type="button" onClick={() => send(`/api/admin/tv-screens/${s.id}`, "PATCH", { active: !s.active })} className={btn} style={btnStyle}>{s.active ? "Switch off" : "Switch on"}</button>
                  <button type="button" onClick={() => remove(s)} className={btn} style={{ ...btnStyle, color: "#f28b82" }}>Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
