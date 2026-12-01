// A signed-in designer's builds: every build they're a designer contact on (by their email).
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { designerJobsFor } from "@/lib/sampleServer";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = (await auth())?.user as { email?: string } | undefined;
  if (!u) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ builds: await designerJobsFor(u.email) });
}
