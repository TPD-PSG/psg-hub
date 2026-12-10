// Group H&S stage 6 (10 Dec 2026): toolbox talks with attendance. Any staff member can record a talk they
// gave (for a company they can see); the people there with a login are asked to sign on their phone.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { readTalk, toolboxPage } from "@/lib/hsIncidents";
import { hsCompanies, visibleCompanies } from "@/lib/hsOverview";
import { notify } from "@/lib/clientPortal";
import { hsLimit, hsStaff } from "../staff";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  return NextResponse.json(await toolboxPage(me.userId, me.role, await hsLimit(me)));
}

export async function POST(req: Request) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const companies = visibleCompanies(await hsCompanies(), await hsLimit(me));
  const company = companies.find(c => c.id === Number(b.companyId));
  if (!company) return NextResponse.json({ error: "Pick the company" }, { status: 400 });
  const v = readTalk(b);
  if ("error" in v) return NextResponse.json(v, { status: 400 });
  const raId = Number(b.raId) || null;
  if (raId && !(await prisma.hsRiskAssessment.findFirst({ where: { id: raId, status: { not: "archived" } } }))) return NextResponse.json({ error: "Pick a risk assessment from the register" }, { status: 400 });
  const ids = [...new Set((Array.isArray(b.userIds) ? b.userIds : []).map(Number).filter(Number.isInteger))];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids }, role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true, email: true } }) : [];
  if (users.length !== ids.length) return NextResponse.json({ error: "Pick staff from the list" }, { status: 400 });
  const names = [...new Set((Array.isArray(b.names) ? b.names : []).filter((n): n is string => typeof n === "string").map(n => n.trim().slice(0, 120)).filter(Boolean))];
  if (!users.length && !names.length) return NextResponse.json({ error: "Who was there?" }, { status: 400 });
  const talk = await prisma.hsToolboxTalk.create({
    data: {
      companyId: company.id, ...v, raId, givenById: me.userId, givenByName: me.name || "Someone",
      attendees: { create: [
        ...users.map(u => ({ userId: u.id, name: u.name || u.email, ...(u.id === me.userId ? { signedAt: new Date(), via: "hub" } : {}) })),
        ...names.map(name => ({ name })),
      ] },
    },
  });
  const ask = users.map(u => u.id).filter(id => id !== me.userId);
  if (ask.length) await notify(ask, { kind: "hs_toolbox", title: `Sign the toolbox talk: ${v.topic}`, body: `Given by ${me.name || "a colleague"}. Sign to say you were there.`, link: "/health-safety/me" }).catch(() => null);
  return NextResponse.json({ id: talk.id }, { status: 201 });
}
