"use client";

// Crew skill ratings (7 Dec 2026): the one skill list for the whole platform, in groups, like TeamTrack.
// People who can change crew add, rename and move skills between groups, and archive ones no longer
// used (never deleted, so nobody's ratings are lost). Everyone else can look.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useCrewHref } from "@/components/CrewBase";
import SkillOverriders from "./SkillOverriders";

type Group = { id: number; name: string; skills: { id: number; name: string; archived: boolean; teamtrackId: number | null }[] };

const inp = "rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const btn = "text-white px-3 py-2 rounded text-sm disabled:opacity-50";

export default function SkillListView() {
  const h = useCrewHref();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [newGroup, setNewGroup] = useState("");
  const [newSkill, setNewSkill] = useState<Record<number, string>>({});
  const [renaming, setRenaming] = useState<{ kind: "group" | "skill"; id: number; name: string } | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  useEffect(() => {
    fetch("/api/crew/skills?all=1").then(r => r.json()).then(d => { if (d.groups) { setGroups(d.groups); setCanEdit(!!d.canEdit); } }).catch(() => setError("The list didn't load."));
  }, []);

  async function change(body: Record<string, unknown>) {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/crew/skills", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error ?? "That didn't save. Try again."); return false; }
      setGroups(d.groups);
      return true;
    } finally { setBusy(false); }
  }

  if (!groups) return <p style={muted}>{error || "Loading…"}</p>;
  const archivedCount = groups.reduce((n, g) => n + g.skills.filter(s => s.archived).length, 0);

  return (
    <div className="space-y-5 max-w-4xl">
      <Link href={h("/crew")} className="text-sm text-blue-400 hover:text-blue-300">← Crew</Link>
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Skills list</h1>
        <p className="text-sm" style={muted}>One list for the whole Hub. Everyone is rated on these skills (No, Basic, Good, Very Good, Expert) on their profile, crew grade themselves on them when they sign up, and shifts can ask for a skill at a level.</p>
      </div>
      <SkillOverriders />
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {archivedCount > 0 && (
        <label className="flex items-center gap-2 text-sm" style={muted}>
          <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} /> Show {archivedCount} archived
        </label>
      )}

      {groups.map(g => {
        const skills = g.skills.filter(s => showArchived || !s.archived);
        return (
          <section key={g.id} className="rounded-lg border p-4 space-y-3" style={card}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              {renaming?.kind === "group" && renaming.id === g.id ? (
                <form className="flex gap-2 flex-wrap" onSubmit={async e => { e.preventDefault(); if (await change({ action: "renameGroup", id: g.id, name: renaming.name })) setRenaming(null); }}>
                  <input aria-label="Group name" autoFocus className={inp} style={inpStyle} value={renaming.name} maxLength={60} onChange={e => setRenaming({ ...renaming, name: e.target.value })} />
                  <button disabled={busy} className={btn} style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
                  <button type="button" onClick={() => setRenaming(null)} className="text-sm" style={muted}>Cancel</button>
                </form>
              ) : (
                <h2 className="font-semibold text-white">{g.name} <span className="text-xs font-normal" style={muted}>{g.skills.filter(s => !s.archived).length} skills</span></h2>
              )}
              {canEdit && !renaming && (
                <div className="flex gap-3 text-sm">
                  <button onClick={() => setRenaming({ kind: "group", id: g.id, name: g.name })} className="text-blue-400 hover:text-blue-300">Rename</button>
                  {g.skills.length === 0 && <button disabled={busy} onClick={() => change({ action: "removeGroup", id: g.id })} className="text-red-300 hover:text-red-200">Remove</button>}
                </div>
              )}
            </div>
            {skills.length === 0 && <p className="text-sm" style={muted}>No skills in this group yet.</p>}
            <ul className="divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
              {skills.map(s => (
                <li key={s.id} className="py-2 flex items-center justify-between gap-3 flex-wrap" style={{ borderColor: "var(--psg-card-border)" }}>
                  {renaming?.kind === "skill" && renaming.id === s.id ? (
                    <form className="flex gap-2 flex-wrap" onSubmit={async e => { e.preventDefault(); if (await change({ action: "renameSkill", id: s.id, name: renaming.name })) setRenaming(null); }}>
                      <input aria-label="Skill name" autoFocus className={inp} style={inpStyle} value={renaming.name} maxLength={60} onChange={e => setRenaming({ ...renaming, name: e.target.value })} />
                      <button disabled={busy} className={btn} style={{ backgroundColor: "var(--psg-blue)" }}>Save</button>
                      <button type="button" onClick={() => setRenaming(null)} className="text-sm" style={muted}>Cancel</button>
                    </form>
                  ) : (
                    <span className={s.archived ? "line-through" : "text-gray-200"} style={s.archived ? muted : undefined}>
                      {s.name}{s.teamtrackId ? <span className="text-xs ml-2" style={muted}>TeamTrack {s.teamtrackId}</span> : null}
                    </span>
                  )}
                  {canEdit && !renaming && (
                    <div className="flex gap-3 items-center text-sm flex-wrap">
                      {!s.archived && <button onClick={() => setRenaming({ kind: "skill", id: s.id, name: s.name })} className="text-blue-400 hover:text-blue-300">Rename</button>}
                      {!s.archived && groups.length > 1 && (
                        <select aria-label={`Move ${s.name} to another group`} disabled={busy} className={inp + " py-1"} style={inpStyle} value="" onChange={e => e.target.value && change({ action: "moveSkill", id: s.id, groupId: Number(e.target.value) })}>
                          <option value="">Move to…</option>
                          {groups.filter(x => x.id !== g.id).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                      )}
                      <button disabled={busy} onClick={() => change({ action: s.archived ? "restoreSkill" : "archiveSkill", id: s.id })} className={s.archived ? "text-blue-400 hover:text-blue-300" : "text-amber-300 hover:text-amber-200"}>{s.archived ? "Bring back" : "Archive"}</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {canEdit && (
              <form className="flex gap-2 flex-wrap" onSubmit={async e => { e.preventDefault(); if (await change({ action: "addSkill", groupId: g.id, name: newSkill[g.id] ?? "" })) setNewSkill(x => ({ ...x, [g.id]: "" })); }}>
                <input aria-label={`New skill in ${g.name}`} className={inp + " max-w-xs w-full"} style={inpStyle} value={newSkill[g.id] ?? ""} maxLength={60} placeholder="Add a skill" onChange={e => setNewSkill(x => ({ ...x, [g.id]: e.target.value }))} />
                <button disabled={busy || !(newSkill[g.id] ?? "").trim()} className={btn} style={{ backgroundColor: "var(--psg-blue)" }}>Add</button>
              </form>
            )}
          </section>
        );
      })}

      {canEdit && (
        <form className="flex gap-2 flex-wrap" onSubmit={async e => { e.preventDefault(); if (await change({ action: "addGroup", name: newGroup })) setNewGroup(""); }}>
          <input aria-label="New group" className={inp + " max-w-xs w-full"} style={inpStyle} value={newGroup} maxLength={60} placeholder="New group, e.g. Lighting" onChange={e => setNewGroup(e.target.value)} />
          <button disabled={busy || !newGroup.trim()} className={btn} style={{ backgroundColor: "var(--psg-blue)" }}>Add group</button>
        </form>
      )}
    </div>
  );
}
