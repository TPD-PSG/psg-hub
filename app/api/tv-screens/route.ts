// My TV screens (stage 4, 14 Dec 2026): the screens this person looks after (admins: every screen).
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { adminScreen, screenPerson } from "@/lib/tvScreen";

export const dynamic = "force-dynamic";

export async function GET() {
  const p = await screenPerson();
  if ("error" in p) return p.error;
  const all = await prisma.tvScreen.findMany({ where: { active: true }, orderBy: [{ place: "asc" }, { name: "asc" }] });
  // The secret link stays in Admin: people who only look after a screen don't need it
  const mine = all.filter(p.mayRun).map(s => ({ ...adminScreen(s), token: p.admin ? s.token : null }));
  return NextResponse.json({ screens: mine, admin: p.admin });
}
