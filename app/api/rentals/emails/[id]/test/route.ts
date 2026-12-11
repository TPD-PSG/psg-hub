// Send the Friday email as a test (stage 5) to { to } or the person pressing it. Marked [Test]; nothing counted.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { sendTest } from "@/lib/rentalEmail";
import { mailConfigured } from "@/lib/mail";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseInt((await params).id);
  const e = Number.isInteger(id) ? await prisma.rentalEmail.findUnique({ where: { id }, select: { id: true, entityId: true } }) : null;
  if (!e) return notFound();
  const a = await staffForEntity(e.entityId);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const me = await prisma.user.findUnique({ where: { id: a.user.userId }, select: { email: true } });
  const to = (typeof b.to === "string" && b.to.trim() ? b.to.trim() : me?.email ?? "").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return bad("Give an email address for the test");
  if (!mailConfigured()) return bad("Email isn't set up on this server, so a test can't be sent from here", 503);
  try { await sendTest(e.id, to); } catch (err) { return bad(`The test didn't send: ${err instanceof Error ? err.message : err}`, 502); }
  return NextResponse.json({ sentTo: to });
}
