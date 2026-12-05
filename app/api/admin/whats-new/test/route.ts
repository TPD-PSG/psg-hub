// Admin › What's new: email a week's What's new to yourself, to check it in your own inbox.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { mailConfigured, sendEmail } from "@/lib/mail";
import { emailFor, weekNotes, syncReleaseNotes } from "@/lib/whatsNew";
import { adminOnly } from "@/lib/whatsNewAdmin";
import { allowUse } from "@/lib/rate-limit";
import { nextEmailWeek, mondayOfUk } from "@/lib/whatsNewCore";

export async function POST(req: Request) {
  const a = await adminOnly();
  if ("error" in a) return a.error;
  if (!mailConfigured()) return NextResponse.json({ error: "Email isn't set up on this Hub" }, { status: 409 });
  if (!allowUse(`whats-new-test:${a.userId}`, 5, 3_600_000)) return NextResponse.json({ error: "That's enough test emails for now. Try again in an hour." }, { status: 429 });
  await syncReleaseNotes().catch(() => 0);
  const b = await req.json().catch(() => ({}));
  const week = typeof b.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.week) ? mondayOfUk(`${b.week}T12:00:00Z`) : nextEmailWeek();
  const u = await prisma.user.findUnique({ where: { id: a.userId }, select: { id: true, name: true, email: true, role: true, permissions: true } });
  if (!u?.email) return NextResponse.json({ error: "You have no email address" }, { status: 400 });
  const { rows, reach } = await weekNotes(week);
  const e = await emailFor(u, week, reach, rows);
  if (!e) return NextResponse.json({ error: "There's nothing new that week" }, { status: 409 });
  await sendEmail({ to: u.email, subject: `[Test] ${e.subject}`, html: e.html });
  return NextResponse.json({ ok: true });
}
