// Replacing TeamTrack, stage 6 (7 Dec 2026): bringing TeamTrack people into the crew directory. A dry
// run first: who's new, who's already here (matched on TeamTrack ID, then email, then exact name) and
// anything to check. Importing adds the new people and, for people already here, fills in only what's
// empty (email, phone, TeamTrack ID) and adds their TeamTrack history to their notes. Nothing is
// overwritten, and a second import of the same file changes nothing.
import { prisma } from "@/lib/prisma";
import type { SkillCol, TeamtrackRow } from "@/lib/teamtrackImportCore";

type Existing = { id: number; name: string; email: string | null; phone: string | null; teamtrackId: number | null; notes: string | null; workerType: string; skillNotes: string | null };
export type PlanRow = TeamtrackRow & { action: "new" | "update" | "same"; matchedId: number | null; matchedOn: "teamtrack" | "email" | "name" | null; changes: string[] };

// Skills (7 Dec 2026): each skill column is matched to the Hub's list by TeamTrack skill number, then by
// name (one skill of that name with no number yet). Anything else is added to a "From TeamTrack" group
// for sorting later; a name TeamTrack uses twice gets its number added so the two can be told apart.
export const IMPORT_GROUP = "From TeamTrack";
export type SkillPlan = SkillCol & { skillId: number | null; addAs: string | null };

export async function planSkills(cols: SkillCol[]): Promise<SkillPlan[]> {
  const hub = await prisma.skill.findMany({ select: { id: true, name: true, teamtrackId: true } });
  const low2 = (x: string) => x.trim().toLowerCase();
  const used = new Set<number>();
  return cols.map(c => {
    let m = c.teamtrackId != null ? hub.find(k => k.teamtrackId === c.teamtrackId) : undefined;
    if (!m) {
      const byName = hub.filter(k => low2(k.name) === low2(c.name) && k.teamtrackId == null && !used.has(k.id));
      if (byName.length === 1 && cols.filter(x => low2(x.name) === low2(c.name)).length === 1) m = byName[0];
    }
    if (m) { used.add(m.id); return { ...c, skillId: m.id, addAs: null }; }
    const twice = cols.filter(x => low2(x.name) === low2(c.name)).length > 1 || hub.some(k => low2(k.name) === low2(c.name));
    return { ...c, skillId: null, addAs: twice && c.teamtrackId != null ? `${c.name} (TeamTrack ${c.teamtrackId})` : c.name };
  });
}

const low = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export async function planImport(rows: TeamtrackRow[], skills: SkillPlan[] = []): Promise<PlanRow[]> {
  const all: Existing[] = await prisma.crew.findMany({ select: { id: true, name: true, email: true, phone: true, teamtrackId: true, notes: true, workerType: true, skillNotes: true } });
  const hubLevels = new Map<string, number>((await prisma.crewSkillLevel.findMany({ select: { crewId: true, skillId: true, level: true } })).map(l => [`${l.crewId}:${l.skillId}`, l.level]));
  const byCol = new Map(skills.map(k => [k.col, k]));
  const taken = new Set<number>();
  return rows.map(r => {
    let m: Existing | undefined, on: PlanRow["matchedOn"] = null;
    if ((m = all.find(c => c.teamtrackId === r.teamtrackId))) on = "teamtrack";
    else if (r.email && (m = all.find(c => c.email?.toLowerCase() === r.email && !c.teamtrackId))) on = "email";
    else {
      const byName = all.filter(c => low(c.name) === low(r.name) && !c.teamtrackId);
      if (byName.length === 1) { m = byName[0]; on = "name"; }
      else if (byName.length > 1) r = { ...r, problems: [...r.problems, `${byName.length} people called ${r.name} are already here: brought in as new; merge by hand if it's one of them`] };
    }
    if (m && taken.has(m.id)) { r = { ...r, problems: [...r.problems, `Matches the same person as another row: brought in as new`] }; m = undefined; on = null; }
    if (!m) return { ...r, action: "new" as const, matchedId: null, matchedOn: null, changes: [] };
    taken.add(m.id);
    const changes: string[] = [];
    if (!m.teamtrackId) changes.push("TeamTrack ID");
    if (!m.email && r.email) {
      // Left off if someone else here already has it (applyImport does the same)
      if (all.some(c => c.id !== m!.id && c.email?.toLowerCase() === r.email)) r = { ...r, problems: [...r.problems, `Their TeamTrack email (${r.email}) is already on someone else here: left off`] };
      else changes.push("email");
    }
    if (!m.phone && r.phone) changes.push("phone");
    if (!(m.notes ?? "").includes(`From TeamTrack (ID ${r.teamtrackId}`)) changes.push("TeamTrack history note");
    // Ratings fill gaps only: one the Hub already has is kept
    let fill = 0, differ = 0;
    for (const [col, lv] of Object.entries(r.ratings)) {
      const k = byCol.get(Number(col));
      if (!k) continue;
      const hubLv = k.skillId ? hubLevels.get(`${m.id}:${k.skillId}`) ?? 0 : 0;
      if (!hubLv) fill++; else if (hubLv !== lv) differ++;
    }
    if (fill) changes.push(`${fill} skill rating${fill === 1 ? "" : "s"}`);
    if (r.skillNotes && !m.skillNotes) changes.push("skill notes");
    const problems = [...r.problems];
    if (differ) problems.push(`${differ} skill rating${differ === 1 ? " differs" : "s differ"} from the Hub's (the Hub's kept)`);
    if (m.email && r.email && m.email.toLowerCase() !== r.email) problems.push(`Email differs: the Hub has ${m.email}, TeamTrack has ${r.email} (the Hub's kept)`);
    if (m.workerType !== r.workerType) problems.push(`The Hub has them as ${m.workerType}, TeamTrack's group says ${r.workerType} (the Hub's kept)`);
    return { ...r, problems, action: changes.length ? "update" as const : "same" as const, matchedId: m.id, matchedOn: on, changes };
  });
}

export function summary(plan: PlanRow[], skipped: { line: number; why: string }[], skills: SkillPlan[] = []) {
  return {
    skills: skills.length, skillsToAdd: skills.filter(k => !k.skillId).length, ratings: plan.reduce((n, p) => n + Object.keys(p.ratings).length, 0),
    rows: plan.length + skipped.length, new: plan.filter(p => p.action === "new").length, update: plan.filter(p => p.action === "update").length,
    same: plan.filter(p => p.action === "same").length, skipped: skipped.length, toCheck: plan.filter(p => p.problems.length).length,
    crew: plan.filter(p => p.action === "new" && p.workerType === "crew").length, freelancers: plan.filter(p => p.action === "new" && p.workerType === "freelancer").length,
  };
}

/** Adds the skills the Hub hasn't got (to the "From TeamTrack" group) and links the matched ones. */
async function applySkills(skills: SkillPlan[]): Promise<Map<number, number>> {
  const byCol = new Map<number, number>();
  let groupId: number | null = null;
  for (const k of skills) {
    if (k.skillId) {
      if (k.teamtrackId != null) await prisma.skill.updateMany({ where: { id: k.skillId, teamtrackId: null }, data: { teamtrackId: k.teamtrackId } });
      byCol.set(k.col, k.skillId);
      continue;
    }
    if (groupId === null) {
      const g = await prisma.skillGroup.findUnique({ where: { name: IMPORT_GROUP } })
        ?? await prisma.skillGroup.create({ data: { name: IMPORT_GROUP, position: ((await prisma.skillGroup.aggregate({ _max: { position: true } }))._max.position ?? 0) + 1 } });
      groupId = g.id;
    }
    const name = k.addAs ?? k.name;
    const made = await prisma.skill.findFirst({ where: { groupId, name } })
      ?? await prisma.skill.create({ data: { groupId, name, teamtrackId: k.teamtrackId, position: k.col } });
    byCol.set(k.col, made.id);
  }
  return byCol;
}

/** Their ratings (gaps only) and skill notes (if they have none), logged as from the import. */
async function applyRatings(crewId: number, p: PlanRow, byCol: Map<number, number>, byId: number | null) {
  const have = new Set((await prisma.crewSkillLevel.findMany({ where: { crewId }, select: { skillId: true } })).map(l => l.skillId));
  const add = Object.entries(p.ratings).map(([col, level]) => ({ skillId: byCol.get(Number(col)), level })).filter((x): x is { skillId: number; level: number } => !!x.skillId && !have.has(x.skillId));
  if (add.length) {
    await prisma.crewSkillLevel.createMany({ data: add.map(a => ({ crewId, skillId: a.skillId, level: a.level, updatedById: byId })) });
    await prisma.crewSkillLog.create({ data: { crewId, byId, detail: `${add.length} rating${add.length === 1 ? "" : "s"} from the TeamTrack import` } });
  }
  if (p.skillNotes) {
    const c = await prisma.crew.findUnique({ where: { id: crewId }, select: { skillNotes: true } });
    if (c && !c.skillNotes) {
      await prisma.crew.update({ where: { id: crewId }, data: { skillNotes: p.skillNotes } });
      await prisma.crewSkillLog.create({ data: { crewId, byId, detail: "Skill notes from the TeamTrack import" } });
    }
  }
}

/** Do it. Returns how many were added and updated. */
export async function applyImport(plan: PlanRow[], skills: SkillPlan[] = [], byId: number | null = null) {
  let added = 0, updated = 0;
  const byCol = await applySkills(skills);
  for (const p of plan) {
    if (p.action === "new") {
      // An email someone else in the directory already uses (outside a match) stays off, so logins can't cross
      const clash = p.email ? await prisma.crew.count({ where: { email: p.email } }) : 0;
      const made = await prisma.crew.create({
        data: {
          name: p.name, email: clash ? null : p.email, phone: p.phone, discipline: p.discipline, workerType: p.workerType, isFreelance: p.workerType === "freelancer", worksFor: "psg",
          skills: JSON.stringify(p.skills), teamtrackId: p.teamtrackId, notes: p.note + (clash ? ` Their TeamTrack email (${p.email}) is already on someone else here.` : ""),
        },
      });
      await applyRatings(made.id, p, byCol, byId);
      added++;
    } else if (p.action === "update" && p.matchedId) {
      const c = await prisma.crew.findUnique({ where: { id: p.matchedId }, select: { email: true, phone: true, teamtrackId: true, notes: true } });
      if (!c) continue;
      const emailFree = p.email && !c.email ? !(await prisma.crew.count({ where: { email: p.email, id: { not: p.matchedId } } })) : false;
      await prisma.crew.update({
        where: { id: p.matchedId },
        data: {
          ...(c.teamtrackId ? {} : { teamtrackId: p.teamtrackId }),
          ...(emailFree ? { email: p.email } : {}),
          ...(!c.phone && p.phone ? { phone: p.phone } : {}),
          ...((c.notes ?? "").includes(`From TeamTrack (ID ${p.teamtrackId}`) ? {} : { notes: [c.notes?.trim(), p.note].filter(Boolean).join("\n\n") }),
        },
      });
      await applyRatings(p.matchedId, p, byCol, byId);
      updated++;
    }
  }
  return { added, updated };
}
