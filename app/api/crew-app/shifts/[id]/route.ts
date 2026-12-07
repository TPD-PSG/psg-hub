// Crew app (stage 3b, 7 Dec 2026): one of the signed-in crew login's own shifts, for the job page.
// Crew logins only; someone else's shift is "not found". No rates, costs or other people's phones.
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { jobView, loadMyPick } from "@/lib/crewAppJob";
import { standardBriefing } from "@/lib/crewPay";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const id = Number((await params).id);
  const k = Number.isInteger(id) && id > 0 ? await loadMyPick(id, u.crew.id) : null;
  if (!k || k.status === "quote") return NextResponse.json({ error: "That shift isn't on your list" }, { status: 404 });
  return NextResponse.json(jobView(k, undefined, await standardBriefing()));
}
