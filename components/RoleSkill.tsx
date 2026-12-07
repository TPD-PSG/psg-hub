"use client";

// Skill ratings part B (7 Dec 2026): on a crew booking, the skill a role needs and the lowest level
// (Basic … Expert). Only people rated that or above can be picked; a named person can book someone
// below it with a reason. Leaving it as "Any" keeps the role open to everyone, as before.
import { useEffect, useState } from "react";
import { LEVELS } from "@/lib/skillsCore";

type Groups = { id: number; name: string; skills: { id: number; name: string }[] }[];
let cache: Promise<Groups> | null = null;
const loadSkills = () => (cache ??= fetch("/api/crew/skills").then(r => r.json()).then(d => (Array.isArray(d.groups) ? d.groups : [])).catch(() => { cache = null; return []; }));

export function useSkillList() {
  const [groups, setGroups] = useState<Groups>([]);
  useEffect(() => { let on = true; loadSkills().then(g => on && setGroups(g)); return () => { on = false; }; }, []);
  return groups;
}

type RoleBits = { skillId?: number | null; minLevel?: number };

/** The two selects, for the role's side panel. */
export function RoleSkillFields({ role, edit, onChange, inputClass, inputStyle }: {
  role: RoleBits & { role: string }; edit: boolean; onChange: (bits: RoleBits) => void; inputClass: string; inputStyle: React.CSSProperties;
}) {
  const groups = useSkillList();
  const known = groups.some(g => g.skills.some(s => s.id === role.skillId));
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <label className="block text-xs" style={{ color: "var(--psg-muted)" }}>Skill needed for {role.role || "this role"}
        <select value={role.skillId ?? 0} disabled={!edit} className={inputClass} style={inputStyle}
          onChange={e => { const id = Number(e.target.value); onChange(id ? { skillId: id, minLevel: role.minLevel ?? 1 } : { skillId: null, minLevel: undefined }); }}>
          <option value={0}>Any: no skill needed</option>
          {role.skillId && !known && <option value={role.skillId}>(a skill no longer on the list)</option>}
          {groups.map(g => <optgroup key={g.id} label={g.name}>{g.skills.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
        </select>
      </label>
      {!!role.skillId && (
        <label className="block text-xs" style={{ color: "var(--psg-muted)" }}>At least
          <select value={role.minLevel ?? 1} disabled={!edit} className={inputClass} style={inputStyle} onChange={e => onChange({ skillId: role.skillId, minLevel: Number(e.target.value) })}>
            {LEVELS.slice(1).map((l, i) => <option key={l} value={i + 1}>{l} or above</option>)}
          </select>
        </label>
      )}
    </div>
  );
}

/** A small line under the role name: "Needs Lighting Crew, Good+". */
export function RoleSkillBadge({ role }: { role: RoleBits }) {
  const groups = useSkillList();
  if (!role.skillId) return null;
  const name = groups.flatMap(g => g.skills).find(s => s.id === role.skillId)?.name;
  if (!name) return null;
  return <div className="text-[11px] mt-0.5 text-amber-300">Needs {name}, {LEVELS[role.minLevel ?? 1]}+</div>;
}
