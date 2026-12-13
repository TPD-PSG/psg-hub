// Finance › Projections stage 6 (13 Dec 2026): shared by the purchase test routes — checking an idea
// (with its Sage code and part) and answering with the test.
import { checkCode, checkPart } from "@/lib/projectionsLines";
import { checkIdea, type Idea } from "@/lib/projectionsIdeas";
import { ideaOf, ideasTest, type LoadedVersion } from "@/lib/projectionsVersion";

export async function checkFullIdea(v: LoadedVersion, b: Record<string, unknown>): Promise<{ idea: Omit<Idea, "id"> } | { error: string }> {
  const c = checkIdea(b, v.weeks);
  if ("error" in c) return c;
  const code = await checkCode("investment", b.nominalCode, v.projection.entityId);
  if ("error" in code) return { error: code.error.replace("this section", "a purchase") };
  const part = await checkPart(v.projection.entityId, b.partEntityId);
  if ("error" in part) return part;
  return { idea: { ...c.data, nominalCode: code.code, partEntityId: part.part ?? v.projection.entityId } };
}

export function testAnswer(v: LoadedVersion, quick: Omit<Idea, "id"> | null = null) {
  const ideas = v.ideas.map(ideaOf);
  const on = new Set(v.ideas.filter(i => i.on && !i.appliedAt).map(i => i.id));
  const t = ideasTest(v, ideas, on, quick ? { ...quick, id: -1 } : null);
  const each = new Map(t.each.map(e => [e.id, e]));
  return {
    dates: t.dates, warnBelow: t.warnBelow, base: t.base, with: t.with, quick: t.quick, anyOn: on.size > 0 || !!quick,
    ideas: v.ideas.map(i => ({ ...ideaOf(i), on: i.on, appliedAt: i.appliedAt?.toISOString() ?? null, effect: each.get(i.id)! })),
  };
}
