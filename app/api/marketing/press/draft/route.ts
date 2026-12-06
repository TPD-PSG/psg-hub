// "Draft with the bot" (stage 3d-2): a release from the facts typed in, in the brand's voice. One
// Claude call; it uses only those facts and never writes quotes. Nothing is saved: the words come
// back into the form to check.
import { NextResponse } from "next/server";
import { marketingUser, seesBrand } from "@/lib/marketing";
import { draftRelease } from "@/lib/marketingPress";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  const m = await marketingUser();
  if ("error" in m) return m.error;
  const b = await req.json().catch(() => ({}));
  const brandId = Number(b.brandId);
  const facts = typeof b.facts === "string" ? b.facts.trim().slice(0, 8000) : "";
  if (!Number.isInteger(brandId) || !(await seesBrand(m, brandId))) return NextResponse.json({ error: "Which brand?" }, { status: 400 });
  if (facts.length < 30) return NextResponse.json({ error: "Give the bot the facts first: who, what, where, when, and any quotes word for word" }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Claude isn't set up on this server: write it yourself" }, { status: 503 });
  try { return NextResponse.json(await draftRelease(brandId, facts)); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 }); }
}
