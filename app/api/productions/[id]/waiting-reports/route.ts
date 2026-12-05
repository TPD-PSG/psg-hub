// Show-report emails that could be for this show or another of the same name, waiting for someone
// to choose (5 Dec 2026). Shown as a banner on the show's Reports tab; Hub Settings lists them too.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { readAttention, waitingFor } from "@/lib/importAttention";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "reports");
  if ("error" in access) return access.error;
  // The other same-named shows: named only if this person can open them too (round 4 audit)
  const items = await Promise.all(waitingFor(await readAttention(prisma), Number(id)).map(async w => ({
    ...w,
    choices: await Promise.all(w.choices.map(async c => c.id === Number(id) || !("error" in await requireProductionAccess(c.id, "reports"))
      ? c : { id: c.id, name: c.name, place: null, hidden: true })),
  })));
  // Only PSG staff can run the import that files it
  return NextResponse.json({ items, canChoose: access.role === "admin" || access.role === "member" });
}
