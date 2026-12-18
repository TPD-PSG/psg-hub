// Link a TV to this screen by the code it shows (18 Dec 2026): admins, or the people named on the screen
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { screenPerson } from "@/lib/tvScreen";
import { tidyCode, validCode } from "@/lib/tvPairing";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const p = await screenPerson();
  if ("error" in p) return p.error;
  const id = Number((await params).id);
  const s = Number.isInteger(id) && id > 0 ? await prisma.tvScreen.findUnique({ where: { id } }) : null;
  if (!s || !s.active || !p.mayRun(s)) return NextResponse.json({ error: "That screen isn't one you look after" }, { status: 404 });
  const code = tidyCode((await req.json().catch(() => ({}))).code);
  if (!validCode(code)) return NextResponse.json({ error: "Type the 6 letters and numbers shown on the TV" }, { status: 400 });
  const pair = await prisma.tvPairing.findUnique({ where: { code } });
  if (!pair || pair.expiresAt < new Date()) return NextResponse.json({ error: "That code isn't on any TV right now. Check it, or reload the page on the TV for a new one." }, { status: 404 });
  if (pair.screenId && pair.screenId !== s.id) return NextResponse.json({ error: "That TV has just been linked to another screen" }, { status: 409 });
  await prisma.tvPairing.update({ where: { id: pair.id }, data: { screenId: s.id } });
  return NextResponse.json({ linked: true });
}
