// Group H&S stage 2: issue the draft. An admin signs it as director; it replaces the version in force,
// takes a copy of the organisation table and site arrangements, and everyone is asked to sign it.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";
import { livePolicyTables } from "@/lib/hsPolicy";
import { missingToIssue, reviewDate, type PolicySnapshot } from "@/lib/hsPolicyCore";
import { hsStaff } from "../../../../staff";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await hsStaff();
  if (me instanceof NextResponse) return me;
  if (me.role !== "admin") return NextResponse.json({ error: "Only an admin (a director) issues the policy" }, { status: 403 });
  const v = await prisma.hsPolicyVersion.findUnique({ where: { id: Number((await params).id) || 0 } });
  if (!v) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (v.status !== "draft") return NextResponse.json({ error: "That version has already been issued" }, { status: 409 });
  const missing = missingToIssue(v);
  if (missing.length) return NextResponse.json({ error: `Write ${missing.join(" and ").toLowerCase()} before issuing` }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  const signature = typeof b.signature === "string" && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(b.signature) && b.signature.length < 400_000 ? b.signature : null;
  if (!signature) return NextResponse.json({ error: "Sign it first" }, { status: 400 });
  const signedRole = typeof b.signedRole === "string" && b.signedRole.trim() ? b.signedRole.trim().slice(0, 120) : "Director";
  const now = new Date();
  const due = b.reviewDue ? new Date(b.reviewDue) : reviewDate(now);
  if (Number.isNaN(due.getTime()) || due <= now) return NextResponse.json({ error: "The review date must be in the future" }, { status: 400 });
  const user = await prisma.user.findUnique({ where: { id: me.userId }, select: { name: true } });
  const t = await livePolicyTables();
  const snapshot: PolicySnapshot = { roles: t.roles, sites: t.sites, arrangements: t.arrangements.map(a => ({ label: a.label, values: a.values })) };
  await prisma.$transaction([
    prisma.hsPolicyVersion.updateMany({ where: { status: "issued" }, data: { status: "superseded" } }),
    prisma.hsPolicyVersion.update({ where: { id: v.id }, data: { status: "issued", issuedAt: now, reviewDue: due, signedById: me.userId, signedName: user?.name ?? me.name, signedRole, signature, snapshot: JSON.stringify(snapshot) } }),
    // The person issuing it has read it
    prisma.hsPolicyRead.create({ data: { versionId: v.id, userId: me.userId, name: user?.name ?? me.name } }),
  ]);
  // Every staff login is asked to read and sign the new version
  const staff = await prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null, id: { not: me.userId } }, select: { id: true } });
  await notify(staff.map(s => s.id), { kind: "hs_policy_issued", title: `Health and Safety Policy version ${v.number}: please read and sign`, body: null, link: "/health-safety/policy" }).catch(() => null);
  return NextResponse.json({ ok: true });
}
