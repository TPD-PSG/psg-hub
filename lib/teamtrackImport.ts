// Replacing TeamTrack, stage 6 (7 Dec 2026): bringing TeamTrack people into the crew directory. A dry
// run first: who's new, who's already here (matched on TeamTrack ID, then email, then exact name) and
// anything to check. Importing adds the new people and, for people already here, fills in only what's
// empty (email, phone, TeamTrack ID) and adds their TeamTrack history to their notes. Nothing is
// overwritten, and a second import of the same file changes nothing.
import { prisma } from "@/lib/prisma";
import type { TeamtrackRow } from "@/lib/teamtrackImportCore";

type Existing = { id: number; name: string; email: string | null; phone: string | null; teamtrackId: number | null; notes: string | null; workerType: string };
export type PlanRow = TeamtrackRow & { action: "new" | "update" | "same"; matchedId: number | null; matchedOn: "teamtrack" | "email" | "name" | null; changes: string[] };

const low = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export async function planImport(rows: TeamtrackRow[]): Promise<PlanRow[]> {
  const all: Existing[] = await prisma.crew.findMany({ select: { id: true, name: true, email: true, phone: true, teamtrackId: true, notes: true, workerType: true } });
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
    const problems = [...r.problems];
    if (m.email && r.email && m.email.toLowerCase() !== r.email) problems.push(`Email differs: the Hub has ${m.email}, TeamTrack has ${r.email} (the Hub's kept)`);
    if (m.workerType !== r.workerType) problems.push(`The Hub has them as ${m.workerType}, TeamTrack's group says ${r.workerType} (the Hub's kept)`);
    return { ...r, problems, action: changes.length ? "update" as const : "same" as const, matchedId: m.id, matchedOn: on, changes };
  });
}

export function summary(plan: PlanRow[], skipped: { line: number; why: string }[]) {
  return {
    rows: plan.length + skipped.length, new: plan.filter(p => p.action === "new").length, update: plan.filter(p => p.action === "update").length,
    same: plan.filter(p => p.action === "same").length, skipped: skipped.length, toCheck: plan.filter(p => p.problems.length).length,
    crew: plan.filter(p => p.action === "new" && p.workerType === "crew").length, freelancers: plan.filter(p => p.action === "new" && p.workerType === "freelancer").length,
  };
}

/** Do it. Returns how many were added and updated. */
export async function applyImport(plan: PlanRow[]) {
  let added = 0, updated = 0;
  for (const p of plan) {
    if (p.action === "new") {
      // An email someone else in the directory already uses (outside a match) stays off, so logins can't cross
      const clash = p.email ? await prisma.crew.count({ where: { email: p.email } }) : 0;
      await prisma.crew.create({
        data: {
          name: p.name, email: clash ? null : p.email, phone: p.phone, discipline: p.discipline, workerType: p.workerType, isFreelance: p.workerType === "freelancer", worksFor: "psg",
          skills: JSON.stringify(p.skills), teamtrackId: p.teamtrackId, notes: p.note + (clash ? ` Their TeamTrack email (${p.email}) is already on someone else here.` : ""),
        },
      });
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
      updated++;
    }
  }
  return { added, updated };
}
