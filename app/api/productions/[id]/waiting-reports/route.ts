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
  const items = waitingFor(await readAttention(prisma), Number(id));
  // Only PSG staff can run the import that files it
  return NextResponse.json({ items, canChoose: access.role === "admin" || access.role === "member" });
}
