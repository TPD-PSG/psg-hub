"use client";

// Admin › Audit log (14 Dec 2026, roadmap quick win): who changed logins, permissions, approval limits,
// companies, budgets and productions, and everyone's sign-ins (with wrong tries).
import { useCallback, useEffect, useState } from "react";

const card = "rounded-xl border p-4";
const cardStyle = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const inp = "text-sm rounded border px-2 py-1.5 bg-transparent text-white";
const inpStyle = { borderColor: "rgba(255,255,255,0.2)" };

type Entry = { id: number; at: string; byName: string; area: string; action: string; label: string; detail: string | null; productionId: number | null };
type SignIn = { id: number; at: string; who: string; kind: string; ok: boolean; why: string | null; ip: string | null; device: string | null };

const AREAS: [string, string][] = [["", "All areas"], ["users", "Logins and permissions"], ["limits", "Approval limits"], ["companies", "Companies"], ["budget", "Budgets"], ["productions", "Productions"], ["privacy", "Personal data (GDPR)"], ["assets", "Assets"]];
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default function AuditView() {
  const [view, setView] = useState<"changes" | "sign-ins">("changes");
  const [area, setArea] = useState("");
  const [person, setPerson] = useState("");
  const [q, setQ] = useState("");
  const [failed, setFailed] = useState(false);
  const [rows, setRows] = useState<(Entry | SignIn)[]>([]);
  const [people, setPeople] = useState<{ id: number; name: string }[]>([]);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (before?: number) => {
    setLoading(true); setError("");
    const p = new URLSearchParams({ view });
    if (view === "changes" && area) p.set("area", area);
    if (person) p.set("person", person);
    if (view === "changes" && q.trim()) p.set("q", q.trim());
    if (view === "sign-ins" && failed) p.set("failed", "1");
    if (before) p.set("before", String(before));
    const r = await fetch(`/api/admin/audit?${p}`).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setLoading(false);
    if (!r?.ok || !j) return setError(j?.error ?? "The audit log didn't load. Try again.");
    setRows(old => (before ? [...old, ...j.rows] : j.rows));
    setMore(!!j.more);
    if (j.people) setPeople(j.people);
  }, [view, area, person, q, failed]);

  useEffect(() => { const t = setTimeout(() => load(), q ? 300 : 0); return () => clearTimeout(t); }, [load, q]);

  const tab = (v: typeof view, label: string) => (
    <button type="button" onClick={() => { setRows([]); setView(v); }} className="text-sm px-3 py-1.5 rounded border"
      style={{ borderColor: view === v ? "var(--psg-accent, #4f7cff)" : "rgba(255,255,255,0.2)", color: view === v ? "#fff" : "var(--psg-muted)", backgroundColor: view === v ? "rgba(79,124,255,0.15)" : "transparent" }}>{label}</button>
  );

  return (
    <div className="w-full ">
      <h1 className="text-xl font-semibold text-white mb-1">Audit log</h1>
      <p className="text-sm mb-4" style={muted}>Who changed logins and permissions, approval limits, companies, budget lines and productions, and every sign-in. Kept from 14 December 2026; sign-ins are kept 90 days.</p>

      <div className="flex flex-wrap gap-2 mb-3">{tab("changes", "Changes")}{tab("sign-ins", "Sign-ins")}</div>

      <div className="flex flex-wrap gap-2 mb-4 items-center">
        {view === "changes" && (
          <select aria-label="Area" className={inp} style={inpStyle} value={area} onChange={e => setArea(e.target.value)}>
            {AREAS.map(([v, l]) => <option key={v} value={v} style={{ color: "#000" }}>{l}</option>)}
          </select>
        )}
        <select aria-label="Person" className={inp} style={inpStyle} value={person} onChange={e => setPerson(e.target.value)}>
          <option value="" style={{ color: "#000" }}>{view === "changes" ? "Anyone" : "Everyone"}</option>
          {people.map(p => <option key={p.id} value={p.id} style={{ color: "#000" }}>{p.name}</option>)}
        </select>
        {view === "changes" && <input aria-label="Search" className={inp} style={{ ...inpStyle, minWidth: 0 }} placeholder="Search: a name, a show, 'deleted'…" value={q} onChange={e => setQ(e.target.value)} />}
        {view === "sign-ins" && (
          <label className="text-sm flex items-center gap-1.5 text-white"><input type="checkbox" checked={failed} onChange={e => setFailed(e.target.checked)} /> Wrong tries only</label>
        )}
      </div>

      {error && <p role="alert" className="text-sm text-red-400 mb-3">{error}</p>}
      <div className={card} style={cardStyle}>
        {!loading && rows.length === 0 && <p className="text-sm" style={muted}>Nothing here yet.</p>}
        <ul className="divide-y text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
          {view === "changes" ? (rows as Entry[]).map(e => (
            <li key={e.id} className="py-2.5" style={{ borderColor: "var(--psg-card-border)" }}>
              <div className="flex flex-wrap justify-between gap-x-3">
                <span className="text-white"><strong>{e.byName}</strong> {e.action}: {e.productionId && e.action !== "production deleted" ? <a className="underline" href={`/productions/${e.productionId}`}>{e.label}</a> : e.label}</span>
                <span style={muted}>{when(e.at)}</span>
              </div>
              {e.detail && <p className="mt-0.5" style={{ ...muted, overflowWrap: "anywhere" }}>{e.detail}</p>}
            </li>
          )) : (rows as SignIn[]).map(s => (
            <li key={s.id} className="py-2 flex flex-wrap justify-between gap-x-3" style={{ borderColor: "var(--psg-card-border)" }}>
              <span className="text-white">
                <strong>{s.who}</strong> {s.ok ? "signed in" : <span style={{ color: "#f87171" }}>not signed in ({s.why ?? "wrong details"})</span>}
                <span style={muted}> · {s.kind === "app" ? "phone app" : "website"}{s.device ? ` · ${s.device}` : ""}{s.ip ? ` · ${s.ip}` : ""}</span>
              </span>
              <span style={muted}>{when(s.at)}</span>
            </li>
          ))}
        </ul>
        {loading && <p className="text-sm mt-2" style={muted}>Loading…</p>}
        {more && !loading && <button type="button" className="text-sm underline mt-3" style={muted} onClick={() => load(rows[rows.length - 1]?.id)}>Show older</button>}
      </div>
    </div>
  );
}
