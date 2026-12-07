// Crew app (stage 5d, 7 Dec 2026): the crew chief rates their crew on a job. [id] is the chief's own
// place. GET: the crew to rate with only the ratings this chief gave; POST {pickId, score, note}.
// Anyone who isn't this job's crew chief gets 403. Chiefs never see other people's ratings.
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { chiefRatings, rateFromChief } from "@/lib/crewRatings";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const list = await chiefRatings(u.crew.id, Number((await params).id));
  if (!list) return NextResponse.json({ error: "Only the crew chief can rate the crew on this job" }, { status: 403 });
  return NextResponse.json({ people: list });
}

export async function POST(req: Request, { params }: Ctx) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const id = Number((await params).id);
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const r = await rateFromChief(u.crew, id, Number(b.pickId), b);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ people: await chiefRatings(u.crew.id, id) });
}
