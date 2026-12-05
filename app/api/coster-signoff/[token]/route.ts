// The producer's private link to a staffing coster (no login needed). GET shows what was sent
// (positions, days, rates, totals and notes; never internal crew details). POST { decision:
// "approve" | "changes", name, note? } signs it off or asks for changes. The link works while it's
// waiting for them.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseContent, decide } from "@/lib/staffingCosterServer";
import { costerTotals } from "@/lib/staffingCoster";
import { allowUse } from "@/lib/rate-limit";

async function load(token: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  return prisma.staffingCoster.findUnique({ where: { token }, include: { production: { select: { name: true, productionManager: true, logoUrl: true } } } });
}

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const c = await load((await params).token);
  if (!c || c.status !== "sent" || c.route !== "client") return NextResponse.json({ error: "This link has been replaced or is no longer needed. Ask PSG for an up-to-date one." }, { status: 404 });
  const content = parseContent(c.sentContent ?? c.content);
  // Only what's on the costing: positions, people's names, rates and days (not crew contact details)
  const crewIds = [...new Set(content.rows.map(r => r.crewId).filter((x): x is number => !!x))];
  const crew = crewIds.length ? await prisma.crew.findMany({ where: { id: { in: crewIds } }, select: { id: true, name: true } }) : [];
  const names = new Map(crew.map(x => [x.id, x.name]));
  const rows = content.rows.map(r => ({ id: r.id, deptId: r.deptId, position: r.position, name: r.crewId ? names.get(r.crewId) ?? null : r.name, rate: r.rate, days: r.days }));
  return NextResponse.json({
    name: c.name, production: c.production, sentAt: c.sentAt, sentToName: c.sentToName,
    content: { ...content, rows: rows.map(r => ({ ...r, crewId: null })) }, totals: costerTotals(content),
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const ip = req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "unknown";
  if (!allowUse(`coster-signoff:${ip}`, 20, 10 * 60 * 1000)) return NextResponse.json({ error: "Too many tries from this device. Try again shortly." }, { status: 429 });
  const c = await load((await params).token);
  if (!c || c.status !== "sent" || c.route !== "client") return NextResponse.json({ error: "This link has been replaced or is no longer needed" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  if (b.decision !== "approve" && b.decision !== "changes") return NextResponse.json({ error: "Sign it off or ask for changes" }, { status: 400 });
  const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 80) : null;
  if (!name) return NextResponse.json({ error: "Type your name" }, { status: 400 });
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 1000) : null;
  if (b.decision === "changes" && !note) return NextResponse.json({ error: "Say what needs changing" }, { status: 400 });
  if (!(await decide(c, b.decision, name, note))) return NextResponse.json({ error: "It's already been answered" }, { status: 409 });
  return NextResponse.json({ ok: true, decision: b.decision });
}
