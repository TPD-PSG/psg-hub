// Group H&S stage 6: one toolbox talk. Whoever gave it, the company's H&S lead or a group lead can mark a
// name signed on paper, add someone, take someone off, or delete the talk.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hsAccess } from "@/lib/hsPolicy";
import { canEdit } from "@/lib/hsRa";
import { hsCompanies, visibleCompanies } from "@/lib/hsOverview";
import { hsLimit, hsStaff } from "../../staff";

type Ctx = { params: Promise<{ id: string }> };

async function load(raw: string) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return { error: me };
  const id = Number(raw);
  const talk = Number.isInteger(id) ? await prisma.hsToolboxTalk.findUnique({ where: { id }, select: { id: true, companyId: true, givenById: true } }) : null;
  const seen = talk && visibleCompanies(await hsCompanies(), await hsLimit(me)).some(c => c.id === talk.companyId);
  if (!talk || !seen) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const access = await hsAccess(me.userId, me.role);
  if (!(access.groupLead || canEdit(access, talk.companyId) || talk.givenById === me.userId)) return { error: NextResponse.json({ error: "Only whoever gave the talk, or an H&S lead, changes it" }, { status: 403 }) };
  return { me, talk };
}

export async function PATCH(req: Request, ctx: Ctx) {
  const x = await load((await ctx.params).id);
  if ("error" in x) return x.error;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  if (typeof b.paper === "number") {
    const a = await prisma.hsToolboxAttendee.findFirst({ where: { id: b.paper, talkId: x.talk.id } });
    if (!a) return NextResponse.json({ error: "Not on this talk" }, { status: 404 });
    if (a.userId) return NextResponse.json({ error: "They sign it themselves in the Hub" }, { status: 409 });
    await prisma.hsToolboxAttendee.update({ where: { id: a.id }, data: a.signedAt ? { signedAt: null, via: null } : { signedAt: new Date(), via: "paper" } });
  } else if (typeof b.remove === "number") {
    await prisma.hsToolboxAttendee.deleteMany({ where: { id: b.remove, talkId: x.talk.id } });
  } else if (typeof b.addName === "string" && b.addName.trim()) {
    await prisma.hsToolboxAttendee.create({ data: { talkId: x.talk.id, name: b.addName.trim().slice(0, 120) } });
  } else return NextResponse.json({ error: "Nothing to change" }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const x = await load((await ctx.params).id);
  if ("error" in x) return x.error;
  await prisma.hsToolboxTalk.delete({ where: { id: x.talk.id } });
  return NextResponse.json({ ok: true });
}
