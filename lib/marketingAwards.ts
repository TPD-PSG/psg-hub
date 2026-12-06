// Marketing stage 3d-3 (6 Dec 2026): award entries and the tender marketing pack against the
// database. The bot's draft uses only Hub facts (chosen case studies, Google review and follower
// figures, facts typed in); reminders go to the brand's approvers (else admins) and whoever added
// the award, 14, 7 and 2 days before the deadline, until it's entered.
import { prisma } from "@/lib/prisma";
import { extractJson } from "@/lib/claude";
import { deliver } from "@/lib/notifyPrefs";
import { brandIdsOf } from "@/lib/marketingEmailCore";
import { caseStudyText } from "@/lib/bidCore";
import { reviewFigures } from "@/lib/marketingGbpCore";
import { ENTRY_SCHEMA, ENTRY_SYSTEM, cleanEntry, deadlineLabel, entryPrompt, packFigures, reminderDue } from "@/lib/marketingAwardsCore";

export const AWARD_SELECT = { id: true, brandId: true, name: true, category: true, organiser: true, url: true, deadline: true, questions: true, facts: true, caseStudyIds: true, entry: true, gaps: true, status: true, approvedAt: true, enteredAt: true, notes: true, createdAt: true, updatedAt: true, brand: { select: { id: true, name: true, color: true } }, approvedBy: { select: { name: true } } } as const;

export const CASE_SELECT = { id: true, title: true, client: true, venue: true, startDate: true, audience: true, sectors: true, whatWeDid: true, results: true, okToName: true, archived: true } as const;

/** Google reviews and the latest follower counts for a brand (or the brand whose accounts it uses). */
export async function brandFigures(brandId: number) {
  const b = await prisma.marketingBrand.findUnique({ where: { id: brandId }, select: { id: true, accountsFromId: true } });
  const on = b?.accountsFromId ?? brandId;
  const reviews = reviewFigures(await prisma.marketingReview.findMany({ where: { brandId: on }, select: { rating: true, status: true } }));
  const followers: { channel: string; followers: number }[] = [];
  for (const channel of ["linkedin", "facebook", "instagram"]) {
    const m = await prisma.marketingMetric.findFirst({ where: { brandId: on, channel, followers: { not: null } }, orderBy: { day: "desc" }, select: { followers: true } });
    if (m?.followers) followers.push({ channel, followers: m.followers });
  }
  return { reviews, followers, lines: packFigures({ reviews, followers }) };
}

/** "Draft with the bot": one Claude call, from the facts above only. */
export async function draftEntry(awardId: number) {
  const a = await prisma.marketingAward.findUnique({ where: { id: awardId }, include: { brand: { select: { name: true, voice: true } } } });
  if (!a) throw new Error("That award has gone");
  const cases = await prisma.caseStudy.findMany({ where: { id: { in: brandIdsOf(a.caseStudyIds) }, archived: false }, select: CASE_SELECT });
  const figures = (await brandFigures(a.brandId)).lines;
  if (!cases.length && !a.facts && !figures.length) throw new Error("Give the bot something to work from: choose case studies or type the facts");
  const x = await extractJson<unknown>({
    model: "claude-sonnet-5-5", system: ENTRY_SYSTEM,
    content: [{ type: "text", text: entryPrompt({ brand: a.brand.name, voice: a.brand.voice, award: a.name, category: a.category, questions: a.questions, caseStudies: cases.map(caseStudyText), figures, facts: a.facts }) }],
    schema: ENTRY_SCHEMA as unknown as Record<string, unknown>, effort: "medium", maxTokens: 8000, feature: "marketing-awards",
  });
  const e = cleanEntry(x);
  if (!e) throw new Error("The bot didn't write an entry: write it yourself");
  return e;
}

/** The daily job: deadline reminders for awards not yet entered. */
export async function runAwardReminders(now = new Date()): Promise<number> {
  const open = await prisma.marketingAward.findMany({ where: { status: { in: ["idea", "drafting", "approved"] }, deadline: { gte: now } }, include: { brand: { select: { name: true } } } });
  let sent = 0;
  for (const a of open) {
    const had = brandIdsOf(a.remindersSent);
    const due = reminderDue(a.deadline, a.status, had, now);
    if (!due) continue;
    // Mark first, so two runs at once don't both remind
    const claimed = await prisma.marketingAward.updateMany({ where: { id: a.id, remindersSent: a.remindersSent }, data: { remindersSent: JSON.stringify([...had, due]) } });
    if (!claimed.count) continue;
    const named = await prisma.marketingBrandApprover.findMany({ where: { brandId: a.brandId }, select: { userId: true } });
    const users = new Set(named.length ? named.map(x => x.userId) : (await prisma.user.findMany({ where: { role: "admin" }, select: { id: true } })).map(u => u.id));
    if (a.createdById) users.add(a.createdById);
    const what = a.status === "approved" ? "It's approved: enter it on the organiser's site, then mark it Entered." : "The entry isn't approved yet.";
    await deliver([...users].map(userId => ({ userId, kind: "marketing_awards" as const, link: "/marketing?tab=pr", title: `${a.name}${a.category ? ` (${a.category})` : ""}: ${deadlineLabel(a.deadline, now).toLowerCase()} to enter for ${a.brand.name}`, body: what }))).catch(e => console.error("[award reminder]", e instanceof Error ? e.message : e));
    sent++;
  }
  return sent;
}
