import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { safeJson } from "@/lib/parse";
import { currentTerms } from "@/lib/terms";
import { CREW_PERMS } from "@/lib/permissions";

export const dynamic = "force-dynamic";

// GET — validate token, return name/email
export async function GET(_req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await prisma.userInvite.findUnique({ where: { token } });

  if (!invite) return NextResponse.json({ error: "Invalid invitation link" }, { status: 404 });
  if (invite.usedAt) return NextResponse.json({ error: "This invitation has already been used" }, { status: 410 });
  if (invite.expiresAt < new Date()) return NextResponse.json({ error: "This invitation has expired" }, { status: 410 });

  // The terms and conditions they agree to when they sign up, if there are any
  const t = await currentTerms();
  return NextResponse.json({ name: invite.name, email: invite.email, role: invite.role, terms: t ? { version: t.version, title: t.title } : null });
}

// POST — accept invite, create user account
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await prisma.userInvite.findUnique({ where: { token } });

  if (!invite) return NextResponse.json({ error: "Invalid invitation link" }, { status: 404 });
  if (invite.usedAt) return NextResponse.json({ error: "This invitation has already been used" }, { status: 410 });
  if (invite.expiresAt < new Date()) return NextResponse.json({ error: "This invitation has expired" }, { status: 410 });

  const { password, acceptTerms, termsVersion } = await req.json().catch(() => ({}));
  if (!password || password.length < 10) {
    return NextResponse.json({ error: "Password must be at least 10 characters" }, { status: 400 });
  }
  // Signing up means agreeing to the current terms and conditions
  const terms = await currentTerms();
  if (terms) {
    if (acceptTerms !== true) return NextResponse.json({ error: "Tick to agree to the terms and conditions" }, { status: 400 });
    if (Number(termsVersion) !== terms.version) return NextResponse.json({ error: "The terms and conditions have just changed. Reload the page to read the new version." }, { status: 409 });
  }

  // Check email not already taken (edge case)
  const existing = await prisma.user.findUnique({ where: { email: invite.email } });
  if (existing) return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });

  const passwordHash = await bcrypt.hash(password, 12);

  // Productions that still exist, without duplicates
  const wanted = [...new Set(safeJson<unknown[]>(invite.productionIds, []).map(Number).filter(Number.isInteger))];
  const productions = wanted.length
    ? await prisma.production.findMany({ where: { id: { in: wanted } }, select: { id: true } })
    : [];

  // Create the account, mark the invite used and add team places together, so a failure can't leave half an account
  await prisma.$transaction(async tx => {
    const user = await tx.user.create({
      data: {
        name: invite.name,
        email: invite.email,
        role: invite.role,
        passwordHash,
        // A crew app login never gets Hub modules, whatever the invite says (stage 3a)
        permissions: invite.role === "crew" ? CREW_PERMS : invite.permissions ?? null,
        // Their company and (for client logins) client company, if still there
        homeEntityId: invite.homeEntityId && (await tx.entity.count({ where: { id: invite.homeEntityId } })) ? invite.homeEntityId : null,
        clientId: invite.clientId && (await tx.client.count({ where: { id: invite.clientId } })) ? invite.clientId : null,
      },
    });
    await tx.userInvite.update({ where: { token }, data: { usedAt: new Date() } });
    // Crew app login: link it to their crew directory record (if nobody else has it)
    if (invite.role === "crew" && invite.crewId) await tx.crew.updateMany({ where: { id: invite.crewId, userId: null }, data: { userId: user.id } });
    if (terms) await tx.termsAcceptance.create({ data: { userId: user.id, version: terms.version, via: "signup" } });
    for (const p of productions) {
      await tx.productionTeam.upsert({
        where: { productionId_userId: { productionId: p.id, userId: user.id } },
        create: { productionId: p.id, userId: user.id },
        update: {},
      });
    }
  });

  return NextResponse.json({ ok: true });
}
