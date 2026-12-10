// Group H&S stage 7 part 2: everything the whole-pack PDF needs. GET ?venue=all (every venue's plan),
// ?venue=own (the production's venue) or ?venue=<tour stop id> (that venue's plan only, for sending).
import { NextResponse } from "next/server";
import { packExport } from "@/lib/hsPackParts";
import { loadPack } from "../../load";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await loadPack((await params).id);
  if (r instanceof NextResponse) return r;
  const v = new URL(req.url).searchParams.get("venue") ?? "all";
  const which = v === "all" ? "all" as const : v === "own" ? null : Number(v) || null;
  return NextResponse.json(await packExport(r.pack.id, r.me.userId, r.me.role, which));
}
