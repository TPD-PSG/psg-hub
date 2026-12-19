// Marketing › Email › PSG Apps newsletter (mailing list stage 6, 19 Dec 2026). GET: the monthly issues, newest first,
// whether this person approves them, and whether the apps address is set. POST { month? }: draft an issue now (last
// month's by default) from the apps' release notes and roadmaps, as the 1st-of-the-month job does.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ukMonth } from "@/lib/marketing";
import { appsApprovers, appsSender, APPS_SENDER_ENV, appsUser, issueView, makeDraft } from "@/lib/appsNewsletter";
import { monthLabel, previousMonth } from "@/lib/appsNewsletterCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const m = await appsUser();
  if ("error" in m) return m.error;
  const issues = await prisma.marketingAppsIssue.findMany({ orderBy: { month: "desc" }, take: 24 });
  const views = [];
  for (const n of issues) views.push(await issueView(n));
  return NextResponse.json({ issues: views, approves: (await appsApprovers()).includes(m.userId), senderSet: !!appsSender(), senderEnv: APPS_SENDER_ENV, lastMonth: previousMonth(ukMonth()) });
}

export async function POST(req: Request) {
  const m = await appsUser();
  if ("error" in m) return m.error;
  const b = await req.json().catch(() => ({}));
  const month = typeof b.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.month) ? b.month : previousMonth(ukMonth());
  if (month > ukMonth()) return NextResponse.json({ error: "That month hasn't started yet" }, { status: 400 });
  const had = await prisma.marketingAppsIssue.findUnique({ where: { month }, select: { id: true } });
  if (had) return NextResponse.json({ error: `There's already a ${monthLabel(month)} issue` }, { status: 409 });
  const n = await makeDraft(month);
  if (!n) return NextResponse.json({ error: `No app has release notes in ${monthLabel(month)} or cards in Now or Next on its roadmap` }, { status: 409 });
  return NextResponse.json(await issueView(n), { status: 201 });
}
