// The crew member's private link (no login): see the job and say whether they're free.
// Shows their pay, never what the client is charged.
import { NextResponse } from "next/server";
import { offerForCrew } from "@/lib/crewOfferPublic";
import { loadOffer as load, answerOffer } from "@/lib/crewOfferAnswer";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const o = await load((await params).token);
  if (!o) return NextResponse.json({ error: "This link isn't right, or the offer has been withdrawn" }, { status: 404 });
  return NextResponse.json(offerForCrew(o));
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const o = await load((await params).token);
  if (!o) return NextResponse.json({ error: "This link isn't right, or the offer has been withdrawn" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  if (b.answer !== "available" && b.answer !== "unavailable") {
    const view = offerForCrew(o);
    return view.canAnswer ? NextResponse.json({ error: "Say yes or no" }, { status: 400 }) : NextResponse.json({ error: view.message }, { status: 409 });
  }
  const reply = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 500) : null;
  const refused = await answerOffer(o, b.answer, reply);
  if (refused) return NextResponse.json({ error: refused }, { status: 409 });
  return NextResponse.json(offerForCrew((await load(o.token))!));
}
