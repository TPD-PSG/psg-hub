import { NextRequest, NextResponse } from "next/server";
import { audit, permissionChanges } from "@/lib/audit";
import { endSessions } from "@/lib/endSessions";
import { resetTwoStep } from "@/lib/twoStep";
import { blanked } from "@/lib/required";
import { hash } from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { kitOut } from "@/lib/assetStarters";
import { kitOutText } from "@/lib/assetStartersCore";

async function requireAdmin() {
  const session = await auth();
  if (!session || (session.user as { role?: string }).role !== "admin") return false;
  return true;
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireAdmin()) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const blank = blanked(body, { name: "The name can't be blank", email: "The email address can't be blank" });
  if (blank) return blank;
  const data: Record<string, unknown> = { name: body.name, email: body.email, role: body.role };
  if (body.password) { data.passwordHash = await hash(body.password, 12); data.sessionsFrom = new Date(); } // their old sign-ins end (13 Dec 2026)
  if (body.permissions !== undefined) data.permissions = JSON.stringify(body.permissions);
  if (body.color !== undefined) data.color = body.color || null;
  // Home company: their company's space (if it has one) becomes their home page and theme
  if (body.homeEntityId !== undefined) {
    const e = body.homeEntityId === "" || body.homeEntityId === null ? null : Number(body.homeEntityId);
    if (e !== null && !(await prisma.entity.count({ where: { id: e } }))) return NextResponse.json({ error: "Unknown company" }, { status: 400 });
    data.homeEntityId = e;
  }
  // Client logins: the client company whose builds they see and sign off
  if (body.clientId !== undefined) {
    const c = body.clientId === "" || body.clientId === null ? null : Number(body.clientId);
    if (c !== null && !(await prisma.client.count({ where: { id: c } }))) return NextResponse.json({ error: "Unknown client company" }, { status: 400 });
    data.clientId = c;
  }
  // Internal cost per day for job costing (admins only, like the rest of this route)
  if (body.costDayRate !== undefined) {
    const r = body.costDayRate === "" || body.costDayRate === null ? null : Number(body.costDayRate);
    if (r !== null && (!Number.isFinite(r) || r < 0)) return NextResponse.json({ error: "Day rate must be an amount" }, { status: 400 });
    data.costDayRate = r;
  }
  const before = await prisma.user.findUnique({ where: { id: Number(id) }, select: { name: true, email: true, role: true, permissions: true, homeEntityId: true, clientId: true, costDayRate: true } });
  const user = await prisma.user.update({
    where: { id: Number(id) },
    data,
    select: { id: true, name: true, email: true, role: true, permissions: true, color: true, costDayRate: true, homeEntityId: true, clientId: true, createdAt: true },
  });
  if (body.password) await endSessions(user.id); // phones too
  // Audit log (14 Dec 2026): what changed, in words
  if (before) {
    const names = new Map((await prisma.entity.findMany({ select: { id: true, name: true } })).map(e => [e.id, e.name]));
    const perms = body.permissions !== undefined ? permissionChanges(before.permissions, user.permissions, i => names.get(i) ?? `company ${i}`) : "";
    const roleBit = before.role !== user.role ? `role ${before.role} → ${user.role}` : "";
    const other = [
      before.name !== user.name && `name ${before.name ?? "blank"} → ${user.name ?? "blank"}`,
      before.email !== user.email && `email ${before.email} → ${user.email}`,
      before.homeEntityId !== user.homeEntityId && `home company ${before.homeEntityId ? names.get(before.homeEntityId) ?? before.homeEntityId : "none"} → ${user.homeEntityId ? names.get(user.homeEntityId) ?? user.homeEntityId : "none"}`,
      before.clientId !== user.clientId && "client company changed",
      before.costDayRate !== user.costDayRate && "day rate changed",
      body.password && "password reset by an admin",
    ].filter(Boolean) as string[];
    const bits = [roleBit, perms, ...other].filter(Boolean);
    const action = body.password ? "password reset" : roleBit || perms ? "permissions changed" : "login changed";
    if (bits.length) await audit({ area: "users", action, targetType: "user", targetId: user.id, label: user.name ?? user.email, detail: bits.join("; ") });
  }
  return NextResponse.json(user);
}

// Deactivate or reactivate: a deactivated person can't sign in (and is signed out within five
// minutes), but everything they did stays (audit round 2)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if ((session?.user as { role?: string } | undefined)?.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const id = Number((await params).id);
  const body = await req.json().catch(() => ({}));
  // Two-step sign-in reset (13 Dec 2026): a lost phone. They're signed out and set it up again when they next sign in.
  if (body.resetTwoStep === true) {
    if (!(await prisma.user.count({ where: { id } }))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    await resetTwoStep(id);
    await endSessions(id);
    const who = await prisma.user.findUnique({ where: { id }, select: { name: true, email: true } });
    await audit({ area: "users", action: "two-step reset", targetType: "user", targetId: id, label: who?.name ?? who?.email ?? `#${id}` }, session);
    return NextResponse.json({ ok: true });
  }
  if (typeof body.deactivated !== "boolean") return NextResponse.json({ error: "Say whether to deactivate" }, { status: 400 });
  if (body.deactivated && id === Number((session!.user as { id?: string }).id)) return NextResponse.json({ error: "You can't deactivate yourself" }, { status: 400 });
  // Assets stage 4 (15 Dec 2026): a leaver can't be closed off with company kit still out
  if (body.deactivated) { const out = kitOutText(await kitOut(id)); if (out) return NextResponse.json({ error: out, kitOut: true }, { status: 409 }); }
  const u = await prisma.user.update({ where: { id }, data: { deactivatedAt: body.deactivated ? new Date() : null }, select: { id: true, deactivatedAt: true, name: true, email: true } }).catch(() => null);
  if (!u) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await audit({ area: "users", action: body.deactivated ? "deactivated" : "reactivated", targetType: "user", targetId: id, label: u.name ?? u.email }, session);
  return NextResponse.json(u);
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await requireAdmin()) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await params;
  const count = await prisma.user.count();
  if (count <= 1) return NextResponse.json({ error: "Cannot delete the last user" }, { status: 400 });
  // Deleting someone would delete the days they logged (and change past job costs): keep them,
  // and offer to deactivate instead (audit round 2)
  const uid = Number(id);
  const [days, clocks] = await Promise.all([prisma.timeEntry.count({ where: { userId: uid } }), prisma.clockEntry.count({ where: { userId: uid } })]);
  if (days || clocks) {
    return NextResponse.json({ error: `They have ${days || clocks} record${(days || clocks) === 1 ? "" : "s"} of time logged on jobs, which would be lost. Deactivate them instead: they can't sign in, and their history stays.`, canDeactivate: true }, { status: 409 });
  }
  // Round 4 audit: leave, bid hours and meeting polls would go with them too
  const [leave, bidHours, bidTeams, polls] = await Promise.all([
    prisma.leaveRequest.count({ where: { userId: uid } }), prisma.tenderTime.count({ where: { userId: uid } }),
    prisma.tenderMember.count({ where: { userId: uid } }), prisma.meetingPoll.count({ where: { ownerId: uid } }),
  ]);
  const kept = [leave && `${leave} leave request${leave === 1 ? "" : "s"}`, bidHours && "hours logged on bids", bidTeams && "places on bid teams", polls && `${polls} meeting poll${polls === 1 ? "" : "s"}`].filter(Boolean);
  if (kept.length) {
    return NextResponse.json({ error: `They have ${kept.join(", ")}, which would be lost. Deactivate them instead: they can't sign in, and their history stays.`, canDeactivate: true }, { status: 409 });
  }
  const out = kitOutText(await kitOut(uid)); // Assets stage 4: not while they have company kit
  if (out) return NextResponse.json({ error: out, kitOut: true }, { status: 409 });
  const gone = await prisma.user.delete({ where: { id: uid }, select: { name: true, email: true, role: true } });
  await audit({ area: "users", action: "login deleted", targetType: "user", targetId: uid, label: gone.name ?? gone.email, detail: `${gone.email}, ${gone.role}` });
  return NextResponse.json({ ok: true });
}
