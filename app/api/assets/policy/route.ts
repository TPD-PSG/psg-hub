// Assets stage 3 (15 Dec 2026): the IT and equipment use policy. Any staff can read it; an admin
// publishes a change as a new version (POST { text }).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assetViewer } from "@/lib/assetsServer";
import { currentPolicy, publishPolicy } from "@/lib/assetIssues";
import { issueError } from "@/lib/assetIssueRoute";

export const dynamic = "force-dynamic";

async function page(admin: boolean) {
  const now = await currentPolicy();
  const versions = await prisma.assetPolicy.findMany({ select: { id: true, version: true, publishedAt: true, publishedByName: true, _count: { select: { issues: true } } }, orderBy: { version: "desc" } });
  return { policy: now, versions, canEdit: admin };
}

export async function GET() {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  return NextResponse.json(await page(v.role === "admin"));
}

export async function POST(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  if (v.role !== "admin") return NextResponse.json({ error: "Only an admin can change the use policy" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { text?: unknown };
  try { await publishPolicy(b.text, v); } catch (e) { return issueError(e); }
  return NextResponse.json(await page(true), { status: 201 });
}
