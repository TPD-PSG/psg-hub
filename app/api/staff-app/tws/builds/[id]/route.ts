// TWS Hub app (phone apps stage 8): one build, its 11 stages, staffing and who's in. Staff move stages
// with the Hub's own /api/jobs/[id]/stages.
import { NextResponse } from "next/server";
import { twsViewer, buildView } from "@/lib/twsApp";

export const dynamic = "force-dynamic";
const none = () => NextResponse.json({ error: "Your login has no TWS workshop" }, { status: 403 });

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const v = await twsViewer(new URL(req.url).searchParams.get("space"));
  if (!v) return none();
  const b = await buildView(v, Number((await params).id));
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ space: { slug: v.space.slug }, ...b });
}
