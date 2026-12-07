"use client";

// Crew skill ratings (7 Dec 2026, like TeamTrack): a grid of every skill, grouped, rated No / Basic /
// Good / Very Good / Expert. Their own grades from sign-up show as a ring until a crew admin accepts
// them. Only people who can change crew change anything; each change is logged below.
import { useEffect, useState } from "react";
import { fmtDate } from "@/lib/format";

type Grid = {
  levels: string[];
  groups: { id: number; name: string; count: { rated: number; of: number }; skills: { id: number; name: string; archived: boolean; level: number; self: number | null }[] }[];
  notes: string | null; selfWaiting: number; log: { at: string; by: string | null; detail: string }[]; canEdit: boolean;
};

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };

export default function CrewSkills({ crewId }: { crewId: number }) {
  const [g, setG] = useState<Grid | null>(null);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showLog, setShowLog] = useState(false);

  useEffect(() => {
    fetch(`/api/crew/${crewId}/skill-levels`).then(r => r.json()).then((d: Grid) => {
      if (!d.groups) return;
      setG(d); setNotes(d.notes ?? "");
      setOpen(Object.fromEntries(d.groups.map((x, i) => [x.id, i === 0 || x.count.rated > 0])));
    }).catch(() => setError("The skills didn't load."));
  }, [crewId]);

  async function put(body: unknown) {
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/crew/${crewId}/skill-levels`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setError(d.error ?? "That didn't save. Try again.");
      else { setG(d); setNotes(d.notes ?? ""); }
    } finally { setBusy(false); }
  }

  if (!g) return <section className="rounded-lg border p-4" style={card}><h2 className="font-semibold text-white">Skill ratings</h2><p className="text-sm mt-2" style={muted}>{error || "Loading…"}</p></section>;
  const edit = g.canEdit;

  return (
    <section className="rounded-lg border p-4 space-y-3" style={card}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="font-semibold text-white">Skill ratings</h2>
        {edit && g.selfWaiting > 0 && (
          <button disabled={busy} onClick={() => put({ accept: true })} className="text-sm px-3 py-1.5 rounded border border-blue-500/50 text-blue-300 hover:bg-blue-900/30 disabled:opacity-50">
            Accept all {g.selfWaiting} of their own grades
          </button>
        )}
      </div>
      <p className="text-xs" style={muted}>
        Shifts that need a skill can only be booked by people rated at that level or above.
        {g.groups.some(x => x.skills.some(s => s.self !== null)) && <> A ring <span aria-hidden className="inline-block w-3 h-3 rounded-full border-2 border-amber-400 align-middle" /> shows their own grade from signing up.</>}
      </p>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}

      <div className="overflow-x-auto rounded border" style={{ borderColor: "var(--psg-card-border)" }}>
        <table className="w-full text-sm min-w-[520px]">
          <thead>
            <tr className="text-left" style={{ backgroundColor: "rgba(34,197,94,0.15)" }}>
              <th className="px-3 py-2 text-white font-semibold">Skill</th>
              {g.levels.map(l => <th key={l} className="px-2 py-2 text-center text-white font-semibold whitespace-nowrap">{l}</th>)}
            </tr>
          </thead>
          {g.groups.map(grp => (
            <tbody key={grp.id}>
              <tr className="border-t cursor-pointer" style={{ borderColor: "var(--psg-card-border)" }} onClick={() => setOpen(o => ({ ...o, [grp.id]: !o[grp.id] }))}>
                <th colSpan={g.levels.length + 1} className="px-3 py-2 text-left">
                  <button type="button" aria-expanded={!!open[grp.id]} className="flex items-center justify-between w-full gap-3 text-white font-semibold">
                    <span>{grp.name}</span>
                    <span className="flex items-center gap-2">
                      <span className={`text-xs px-2 py-0.5 rounded ${grp.count.rated ? "bg-green-700/60 text-green-100" : "bg-white/10 text-gray-300"}`}>{grp.count.rated} / {grp.count.of}</span>
                      <span aria-hidden style={muted}>{open[grp.id] ? "▴" : "▾"}</span>
                    </span>
                  </button>
                </th>
              </tr>
              {open[grp.id] && grp.skills.map(s => (
                <tr key={s.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="px-3 py-2 text-gray-200">
                    {s.name}{s.archived && <span className="text-xs ml-1" style={muted}>(archived)</span>}
                    {edit && s.self !== null && s.self !== s.level && (
                      <button disabled={busy} onClick={() => put({ accept: s.id })} className="block text-xs text-amber-300 hover:text-amber-200 disabled:opacity-50">Accept their grade: {g.levels[s.self]}</button>
                    )}
                  </td>
                  {g.levels.map((l, n) => {
                    const on = s.level === n, self = s.self === n && !on;
                    return (
                      <td key={l} className="px-2 py-2 text-center">
                        <label className="inline-flex items-center justify-center w-8 h-8 cursor-pointer">
                          <input type="radio" name={`skill-${s.id}`} className="sr-only peer" checked={on} disabled={!edit || busy}
                            onChange={() => put({ skillId: s.id, level: n })} aria-label={`${s.name}: ${l}`} />
                          <span className={`w-5 h-5 rounded-full border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 ${on ? (n === 0 ? "bg-gray-400 border-gray-400" : "bg-green-500 border-green-500") : self ? "border-amber-400" : "border-gray-500"}`} />
                        </label>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-medium text-white" htmlFor={`skill-notes-${crewId}`}>Notes for skills</label>
        <textarea id={`skill-notes-${crewId}`} rows={3} maxLength={2000} readOnly={!edit} value={notes} onChange={e => setNotes(e.target.value)}
          className="w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }}
          placeholder={edit ? "e.g. Good on Avo desks, not ETC; happy at heights" : "No notes"} />
        {edit && notes !== (g.notes ?? "") && (
          <button disabled={busy} onClick={() => put({ notes })} className="text-white px-3 py-1.5 rounded text-sm disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>Save notes</button>
        )}
      </div>

      {g.log.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowLog(x => !x)} className="text-xs text-blue-400 hover:text-blue-300">{showLog ? "Hide" : "Show"} changes ({g.log.length})</button>
          {showLog && (
            <ul className="mt-2 space-y-1 text-xs" style={muted}>
              {g.log.map((l, i) => <li key={i}>{fmtDate(l.at.slice(0, 10))} · {l.by ?? "Someone"}: {l.detail}</li>)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
