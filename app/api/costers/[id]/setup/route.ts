// Save this coster's layout as the standard setup new costers start from (4 Dec 2026): its
// departments and account codes, positions and rates, notes and day labels. Not people, dates or
// days worked. Admins, or staff ticked "Can edit production settings". From 5 Dec 2026 its day labels
// and notes only go in when asked ({ withDays: true }); otherwise the standard keeps its own.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { costerFor, loadSetup, parseContent, saveSetup } from "@/lib/staffingCosterServer";
import { templateFrom } from "@/lib/staffingCoster";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await costerFor((await params).id);
  if ("error" in r) return r.error;
  if (!r.user.canSetup) return NextResponse.json({ error: "Only admins, or staff who can edit production settings, can change the standard setup" }, { status: 403 });
  const setup = templateFrom(parseContent(r.coster.content));
  if (!setup.departments.length) return NextResponse.json({ error: "Add at least one department first" }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  const withDays = !!(body && typeof body === "object" && (body as { withDays?: unknown }).withDays === true);
  if (!withDays) {
    const now = (await loadSetup()).setup;
    setup.days = now.days;
    setup.notes = now.notes;
  }
  const [me, prod] = await Promise.all([
    prisma.user.findUnique({ where: { id: r.user.userId }, select: { name: true } }),
    prisma.production.findUnique({ where: { id: r.coster.productionId }, select: { name: true } }),
  ]);
  await saveSetup(setup, me?.name ?? null, `${r.coster.name}${prod ? ` (${prod.name})` : ""}`);
  return NextResponse.json({ saved: true, departments: setup.departments.length, positions: setup.departments.reduce((a, d) => a + d.rows.length, 0), days: setup.days.length, withDays });
}
