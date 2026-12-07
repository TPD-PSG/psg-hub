// Crew app (stage 4b part 2, 7 Dec 2026): the self-billing agreement. GET the wording and where theirs
// is; POST {name, agree, vatRegistered, vatNumber} signs it (crew only: freelancers invoice us).
import { NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { myAgreement, sign } from "@/lib/crewSelfBill";
import { readSignature } from "@/lib/crewSelfBillCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  return NextResponse.json({ type: u.crew.workerType, ...(await myAgreement(u.crew.id)) });
}

export async function POST(req: Request) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  if (u.crew.workerType !== "crew") return NextResponse.json({ error: "Freelancers invoice us, so there's nothing to sign" }, { status: 409 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const s = readSignature(b, u.crew.name);
  if ("error" in s) return NextResponse.json({ error: s.error }, { status: 400 });
  const r = await sign(u.crew.id, u.userId, s.data);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 409 });
  return NextResponse.json({ type: u.crew.workerType, ...(await myAgreement(u.crew.id)) }, { status: 201 });
}
