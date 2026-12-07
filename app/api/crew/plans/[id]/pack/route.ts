// Replacing TeamTrack, stage 2d (7 Dec 2026): a crew booking's info pack. GET the pack's data (the
// page makes the A4 PDF); POST {pickIds, pdf} emails that PDF to booked people with their link, moves
// them to Sheet sent and logs it. The proxy lets only the Crew area send.
import { NextRequest, NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { readPlan } from "@/lib/crewPlanCore";
import { findPlan, peopleView } from "@/lib/crewPicks";
import { packFor, sendPack } from "@/lib/crewInfoPack";

export const dynamic = "force-dynamic";
const MAX_PDF = 6 * 1024 * 1024;

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const p = await findPlan(ctx);
  const pack = p ? await packFor(p.id) : null;
  if (!pack) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(pack);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const p = await findPlan(ctx);
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (p.status === "cancelled") return NextResponse.json({ error: "This booking is cancelled" }, { status: 409 });
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  const ids = Array.isArray(b.pickIds) ? b.pickIds.map(Number).filter(n => Number.isInteger(n)) : [];
  if (!ids.length) return NextResponse.json({ error: "Tick who to send it to" }, { status: 400 });
  const pdf = typeof b.pdf === "string" ? b.pdf.replace(/^data:application\/pdf;[^,]*,/, "") : "";
  const bytes = pdf ? Buffer.from(pdf, "base64") : null;
  if (!bytes || bytes.length < 100 || bytes.length > MAX_PDF || bytes.subarray(0, 5).toString() !== "%PDF-") return NextResponse.json({ error: "The PDF didn't come through: try again" }, { status: 400 });
  const pack = await packFor(p.id);
  if (!pack) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await sendPack(p, ids, bytes.toString("base64"), pack, u.userId || null);
  return NextResponse.json({ ...r, ...(await peopleView(p.id, readPlan(p.content))) });
}
