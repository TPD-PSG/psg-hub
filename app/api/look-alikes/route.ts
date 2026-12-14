// Duplicate check (14 Dec 2026): GET ?kind=venues|suppliers|contacts lists look-alike pairs (PSG staff);
// POST { kind, aId, bId } says the two are different, so the pair stops showing.
import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/quoteData";
import { LOOK_ALIKE_KINDS, type LookAlikeKind } from "@/lib/lookAlikeCore";
import { lookAlikePairs, markNotSame } from "@/lib/lookAlikes";

export const dynamic = "force-dynamic";
const kindOf = (v: unknown): LookAlikeKind | null => (LOOK_ALIKE_KINDS as readonly string[]).includes(String(v)) ? (v as LookAlikeKind) : null;

export async function GET(req: Request) {
  const s = await requireStaff();
  if ("error" in s) return s.error;
  const kind = kindOf(new URL(req.url).searchParams.get("kind"));
  if (!kind) return NextResponse.json({ error: "Pick venues, suppliers or contacts" }, { status: 400 });
  return NextResponse.json({ pairs: await lookAlikePairs(kind) });
}

export async function POST(req: Request) {
  const s = await requireStaff();
  if ("error" in s) return s.error;
  const body = await req.json().catch(() => ({}));
  const kind = kindOf(body.kind), x = Number(body.aId), y = Number(body.bId);
  if (!kind || !Number.isInteger(x) || !Number.isInteger(y) || x === y || x === 0 || y === 0) return NextResponse.json({ error: "Pick two different records" }, { status: 400 });
  await markNotSame(kind, x, y);
  return NextResponse.json({ ok: true });
}
