// Events stage 2.7: one proposal. GET for the events team (not crew); PUT { title, clientName, venue, eventDate, guests,
// sections } while it's a draft; DELETE a draft: events lead, PMs and directors.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { cleanSections } from "@/lib/eventProposalCore";
import { canEditProposals, proposalJson } from "@/lib/eventProposals";

async function load(pid: string) {
  const v = await eventsViewer();
  if ("error" in v) return v;
  if (v.eventsRole === "crew") return { error: NextResponse.json({ error: "Proposals are for the events team" }, { status: 403 }) };
  const p = await prisma.eventProposal.findUnique({ where: { id: Number(pid) || 0 }, select: { id: true, status: true } });
  if (!p) return { error: NextResponse.json({ error: "Proposal not found" }, { status: 404 }) };
  return { v, p };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ pid: string }> }) {
  const got = await load((await params).pid);
  if ("error" in got) return got.error;
  return NextResponse.json({ ...(await proposalJson(got.p.id)), canEdit: canEditProposals(got.v.eventsRole) });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ pid: string }> }) {
  const got = await load((await params).pid);
  if ("error" in got) return got.error;
  if (!canEditProposals(got.v.eventsRole)) return NextResponse.json({ error: "Only the events team changes proposals" }, { status: 403 });
  if (got.p.status !== "draft") return NextResponse.json({ error: "It's been sent: make a new version to change it" }, { status: 409 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  const s = (x: unknown, n: number) => (typeof x === "string" ? x.trim().slice(0, n) : "");
  if (b.title !== undefined) { if (!s(b.title, 160)) return NextResponse.json({ error: "Give it a title" }, { status: 400 }); data.title = s(b.title, 160); }
  if (b.clientName !== undefined) { if (!s(b.clientName, 160)) return NextResponse.json({ error: "Who's it for?" }, { status: 400 }); data.clientName = s(b.clientName, 160); }
  if (b.venue !== undefined) data.venue = s(b.venue, 160) || null;
  if (b.eventDate !== undefined) {
    if (b.eventDate !== null && b.eventDate !== "" && !(typeof b.eventDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.eventDate) && !Number.isNaN(Date.parse(b.eventDate)))) return NextResponse.json({ error: "The date needs to be a real date" }, { status: 400 });
    data.eventDate = b.eventDate ? new Date(`${b.eventDate}T12:00:00Z`) : null;
  }
  if (b.guests !== undefined) { const g = b.guests === "" || b.guests === null ? null : Math.round(Number(b.guests)); if (g != null && !(g > 0 && g < 1e6)) return NextResponse.json({ error: "Guests needs to be a number" }, { status: 400 }); data.guests = g; }
  if (b.depositPercent !== undefined) { const d = Math.round(Number(b.depositPercent)); if (!(d >= 0 && d <= 100)) return NextResponse.json({ error: "The first payment is a % from 0 to 100" }, { status: 400 }); data.depositPercent = d; }
  if (b.sections !== undefined) {
    const c = cleanSections(b.sections);
    if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
    data.sections = JSON.stringify(c.sections);
  }
  await prisma.eventProposal.update({ where: { id: got.p.id }, data });
  return NextResponse.json({ ...(await proposalJson(got.p.id)), canEdit: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ pid: string }> }) {
  const got = await load((await params).pid);
  if ("error" in got) return got.error;
  if (!canEditProposals(got.v.eventsRole)) return NextResponse.json({ error: "Only the events team changes proposals" }, { status: 403 });
  if (got.p.status !== "draft") return NextResponse.json({ error: "A sent proposal stays on record" }, { status: 409 });
  await prisma.eventProposal.delete({ where: { id: got.p.id } });
  return NextResponse.json({ ok: true });
}
