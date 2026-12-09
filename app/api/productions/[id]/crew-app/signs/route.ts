// Phone apps stage 4 (9 Dec 2026): on a show's H&S tab, which documents crew must read and sign in the app,
// and who has signed the current version. PATCH ticks a document on or off.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";
import { pmSignsView } from "@/lib/showCrew";

export const dynamic = "force-dynamic";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await requireProductionAccess(id);
  if ("error" in a) return a.error;
  return NextResponse.json({ docs: await pmSignsView(Number(id)) });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await requireProductionAccess(id);
  if ("error" in a) return a.error;
  if (a.role !== "admin" && a.role !== "member") return NextResponse.json({ error: "Only office staff can change this" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const docId = Number(b.docId);
  const n = Number.isInteger(docId) ? await prisma.hSDocument.updateMany({ where: { id: docId, productionId: Number(id) }, data: { crewSign: !!b.crewSign } }) : { count: 0 };
  if (!n.count) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
