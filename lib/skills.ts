// Crew skill ratings (7 Dec 2026, like TeamTrack): the one skill list, a person's grid and every change
// to it. Only people who can change crew (the Crew area) change ratings or the list; each rating change
// is logged with who and from/to. Self-grades from sign-up are shown beside the rating until accepted.
import { prisma } from "@/lib/prisma";
import { LEVELS, levelName, readGrades, isLevel, cleanName, groupCount, skillGapLine, type Level } from "@/lib/skillsCore";

export type SkillList = { id: number; name: string; skills: { id: number; name: string; archived: boolean; teamtrackId: number | null }[] }[];

/** The whole list in order. Archived skills are left out unless asked for. */
export async function skillList(withArchived = false): Promise<SkillList> {
  const groups = await prisma.skillGroup.findMany({
    orderBy: [{ position: "asc" }, { id: "asc" }],
    include: { skills: { where: withArchived ? {} : { archived: false }, orderBy: [{ position: "asc" }, { id: "asc" }], select: { id: true, name: true, archived: true, teamtrackId: true } } },
  });
  return groups.map(g => ({ id: g.id, name: g.name, skills: g.skills }));
}

export async function activeSkillIds() {
  return new Set((await prisma.skill.findMany({ where: { archived: false }, select: { id: true } })).map(s => s.id));
}

/** A person's grid: every group and skill with their level and self-grade, plus notes and the change log. */
export async function skillGrid(crewId: number) {
  const [list, c, log] = await Promise.all([
    skillList(true),
    prisma.crew.findUnique({ where: { id: crewId }, select: { skillNotes: true, selfGrades: true, skillLevels: { select: { skillId: true, level: true } } } }),
    prisma.crewSkillLog.findMany({ where: { crewId }, orderBy: { at: "desc" }, take: 20, include: { by: { select: { name: true } } } }),
  ]);
  if (!c) return null;
  const levels: Record<number, number> = Object.fromEntries(c.skillLevels.map(l => [l.skillId, l.level]));
  const self = readGrades(c.selfGrades);
  const groups = list
    .map(g => ({
      id: g.id, name: g.name,
      // archived skills only where the person still has a rating on them
      skills: g.skills.filter(s => !s.archived || (levels[s.id] ?? 0) > 0).map(s => ({ id: s.id, name: s.name, archived: s.archived, level: levels[s.id] ?? 0, self: self[s.id] ?? null })),
    }))
    .filter(g => g.skills.length);
  return {
    levels: LEVELS,
    groups: groups.map(g => ({ ...g, count: groupCount(g.skills.map(s => s.id), levels) })),
    notes: c.skillNotes,
    selfWaiting: Object.entries(self).filter(([id, lv]) => (levels[Number(id)] ?? 0) !== lv).length,
    log: log.map(l => ({ at: l.at.toISOString(), by: l.by?.name ?? null, detail: l.detail })),
  };
}

/** Set one rating. Returns an error, or what changed (null when it was already that). */
export async function setLevel(crewId: number, skillId: number, level: unknown, byId: number, why?: string): Promise<{ error: string } | { changed: string | null }> {
  if (!isLevel(level)) return { error: "Pick No, Basic, Good, Very Good or Expert" };
  const skill = await prisma.skill.findUnique({ where: { id: skillId }, select: { name: true } });
  if (!skill) return { error: "That skill isn't on the list" };
  const was = (await prisma.crewSkillLevel.findUnique({ where: { crewId_skillId: { crewId, skillId } }, select: { level: true } }))?.level ?? 0;
  if (was === level) return { changed: null };
  if (level === 0) await prisma.crewSkillLevel.deleteMany({ where: { crewId, skillId } });
  else await prisma.crewSkillLevel.upsert({ where: { crewId_skillId: { crewId, skillId } }, create: { crewId, skillId, level, updatedById: byId }, update: { level, updatedById: byId } });
  const detail = `${skill.name}: ${levelName(was)} → ${levelName(level)}${why ? ` (${why})` : ""}`;
  await prisma.crewSkillLog.create({ data: { crewId, byId, detail } });
  return { changed: detail };
}

export async function setSkillNotes(crewId: number, notes: unknown, byId: number) {
  const text = typeof notes === "string" ? notes.trim().slice(0, 2000) : "";
  const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { skillNotes: true } });
  if (!c || (c.skillNotes ?? "") === text) return;
  await prisma.crew.update({ where: { id: crewId }, data: { skillNotes: text || null } });
  await prisma.crewSkillLog.create({ data: { crewId, byId, detail: "Skill notes changed" } });
}

/** Accept their self-grades: one skill, or all of them. They become the rating (logged). */
export async function acceptSelfGrades(crewId: number, byId: number, skillId?: number) {
  const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { selfGrades: true } });
  if (!c) return 0;
  const self = readGrades(c.selfGrades, await activeSkillIds());
  let n = 0;
  for (const [id, lv] of Object.entries(self)) {
    if (skillId && Number(id) !== skillId) continue;
    const r = await setLevel(crewId, Number(id), lv, byId, "their own grade, accepted");
    if ("changed" in r && r.changed) n++;
  }
  return n;
}

/** Changing the list: add a group or skill, rename, move a skill to another group, archive or bring back. */
export async function changeList(b: Record<string, unknown>): Promise<{ error: string } | { ok: true }> {
  const name = cleanName(b.name);
  const id = Number(b.id);
  switch (b.action) {
    case "addGroup": {
      if (!name) return { error: "Name the group" };
      if (await prisma.skillGroup.findUnique({ where: { name } })) return { error: `There's already a group called ${name}` };
      const last = await prisma.skillGroup.aggregate({ _max: { position: true } });
      await prisma.skillGroup.create({ data: { name, position: (last._max.position ?? 0) + 1 } });
      return { ok: true };
    }
    case "addSkill": {
      const groupId = Number(b.groupId);
      if (!name) return { error: "Name the skill" };
      if (!(await prisma.skillGroup.findUnique({ where: { id: groupId } }))) return { error: "Pick a group" };
      if (await prisma.skill.findFirst({ where: { groupId, name } })) return { error: `${name} is already in that group` };
      const last = await prisma.skill.aggregate({ where: { groupId }, _max: { position: true } });
      await prisma.skill.create({ data: { groupId, name, position: (last._max.position ?? 0) + 1 } });
      return { ok: true };
    }
    case "renameGroup": {
      if (!name) return { error: "Name the group" };
      const clash = await prisma.skillGroup.findUnique({ where: { name } });
      if (clash && clash.id !== id) return { error: `There's already a group called ${name}` };
      const r = await prisma.skillGroup.updateMany({ where: { id }, data: { name } });
      return r.count ? { ok: true } : { error: "That group isn't on the list" };
    }
    case "renameSkill":
    case "moveSkill":
    case "archiveSkill":
    case "restoreSkill": {
      const s = await prisma.skill.findUnique({ where: { id } });
      if (!s) return { error: "That skill isn't on the list" };
      const groupId = b.action === "moveSkill" ? Number(b.groupId) : s.groupId;
      const newName = b.action === "renameSkill" ? name : s.name;
      if (!newName) return { error: "Name the skill" };
      if (b.action === "moveSkill" && !(await prisma.skillGroup.findUnique({ where: { id: groupId } }))) return { error: "Pick a group" };
      const clash = await prisma.skill.findFirst({ where: { groupId, name: newName, id: { not: id } } });
      if (clash) return { error: `${newName} is already in that group` };
      const last = b.action === "moveSkill" && groupId !== s.groupId ? (await prisma.skill.aggregate({ where: { groupId }, _max: { position: true } }))._max.position ?? 0 : null;
      await prisma.skill.update({
        where: { id },
        data: { groupId, name: newName, ...(last !== null ? { position: last + 1 } : {}), ...(b.action === "archiveSkill" ? { archived: true } : b.action === "restoreSkill" ? { archived: false } : {}) },
      });
      return { ok: true };
    }
    case "removeGroup": {
      // Only an empty group: skills are archived, never deleted, so ratings aren't lost
      const g = await prisma.skillGroup.findUnique({ where: { id }, include: { _count: { select: { skills: true } } } });
      if (!g) return { error: "That group isn't on the list" };
      if (g._count.skills) return { error: "Move or archive its skills first" };
      await prisma.skillGroup.delete({ where: { id } });
      return { ok: true };
    }
  }
  return { error: "Unknown change" };
}

/** Everyone's ratings, for the directory filter: { crewId: { skillId: level } }. */
export async function allLevels() {
  const rows = await prisma.crewSkillLevel.findMany({ select: { crewId: true, skillId: true, level: true } });
  const out: Record<number, Record<number, Level>> = {};
  for (const r of rows) (out[r.crewId] ??= {})[r.skillId] = r.level as Level;
  return out;
}

// ── Part B: shifts that need a skill ─────────────────────────────────────
// The people an admin names who can book someone below a shift's level (with a reason, logged)
export const OVERRIDERS_KEY = "crewSkillOverriders";

export async function skillOverriders(): Promise<number[]> {
  const s = await prisma.setting.findUnique({ where: { key: OVERRIDERS_KEY } });
  try {
    const v = JSON.parse(s?.value ?? "[]");
    return Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
}
export async function saveSkillOverriders(ids: number[]) {
  const value = JSON.stringify([...new Set(ids)].sort((a, b) => a - b));
  await prisma.setting.upsert({ where: { key: OVERRIDERS_KEY }, update: { value }, create: { key: OVERRIDERS_KEY, value } });
}
export const mayOverride = async (userId: number) => !!userId && (await skillOverriders()).includes(userId);

/** The skills the roles on a plan need, by id: name and whether it's still on the list. */
export async function skillNames(ids: number[]) {
  const rows = ids.length ? await prisma.skill.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, name: true } }) : [];
  return new Map(rows.map(r => [r.id, r.name]));
}

/** Whether a crew member is rated high enough for a role: null when the role needs no skill (or they're fine). */
export async function belowLevel(crewId: number, role: { skillId?: number | null; minLevel?: number }) {
  if (!role.skillId) return null;
  const min = role.minLevel ?? 1;
  const [skill, row] = await Promise.all([
    prisma.skill.findUnique({ where: { id: role.skillId }, select: { name: true } }),
    prisma.crewSkillLevel.findUnique({ where: { crewId_skillId: { crewId, skillId: role.skillId } }, select: { level: true } }),
  ]);
  if (!skill) return null; // the skill's gone from the list: nothing to check against
  const level = row?.level ?? 0;
  return level >= min ? null : { skill: skill.name, level, min, line: skillGapLine(skill.name, level, min) };
}
