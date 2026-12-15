// Assets stage 2 (15 Dec 2026): who keeps each company's register and gets its overdue checks in
// Waiting on you (none named: every admin). Anyone can see; admins change it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assetCompanies, assetViewer } from "@/lib/assetsServer";
import { checkError, keepers, saveKeepers } from "@/lib/assetChecks";

export const dynamic = "force-dynamic";

async function page() {
  const [k, companies, staff] = await Promise.all([
    keepers(), assetCompanies(),
    prisma.user.findMany({ where: { role: { in: ["admin", "member"] }, deactivatedAt: null }, select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
  ]);
  return { keepers: k, companies, staff: staff.map(s => ({ id: s.id, name: s.name || s.email })) };
}

export async function GET() {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  return NextResponse.json({ ...(await page()), canEdit: v.role === "admin" });
}

export async function PUT(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  if (v.role !== "admin") return NextResponse.json({ error: "Only an admin can change the keepers" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { keepers?: unknown };
  try { await saveKeepers(b.keepers); return NextResponse.json({ ...(await page()), canEdit: true }); }
  catch (e) { return checkError(e); }
}
