// The Friday offers emails in a rentals space (stage 5, 11 Dec 2026). GET: coming and recent emails,
// who can approve, how many it would go to now. POST: a draft for the coming Friday 11:30.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffInRentals } from "@/lib/rentalAccess";
import { approversOf, draftEmail, emailSettings, recipientsNow } from "@/lib/rentalEmail";
import { emailOut } from "@/lib/rentalEmailApi";
import { rentalStaff } from "@/lib/rentalClients";
import { fridaySendAt } from "@/lib/rentalEmailCore";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const rows = await prisma.rentalEmail.findMany({ where: { entityId: s.space.id }, orderBy: { sendAt: "desc" }, take: 12, select: { id: true } });
  const [emails, settings, approvers, recipients, staffIds] = await Promise.all([
    Promise.all(rows.map(r => emailOut(r.id))), emailSettings(s.space.id), approversOf(s.space.id), recipientsNow(s.space.id), rentalStaff(s.space.id),
  ]);
  const people = await prisma.user.findMany({ where: { OR: [{ id: { in: [...staffIds, ...approvers] } }, { role: "admin" }] }, select: { id: true, name: true, email: true, role: true }, orderBy: { name: "asc" } });
  return NextResponse.json({
    emails: emails.filter(Boolean), settings, approvers, canApprove: approvers.includes(s.user.userId),
    recipients: recipients.length, fromClients: recipients.filter(r => r.hired).length,
    people: people.map(p => ({ id: p.id, name: p.name ?? p.email, admin: p.role === "admin" })),
  });
}

export async function POST(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const s = await staffInRentals((await params).slug);
  if ("error" in s) return s.error;
  const sendAt = fridaySendAt();
  const had = await prisma.rentalEmail.findFirst({ where: { entityId: s.space.id, sendAt, status: { not: "cancelled" } }, select: { id: true } });
  const e = had ?? (await draftEmail(s.space.id, s.space.slug, sendAt));
  return NextResponse.json({ email: await emailOut(e.id), existed: !!had }, { status: had ? 200 : 201 });
}
