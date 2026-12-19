// Events stage 2.7: ✦ Draft with Claude. POST { sectionId, current } drafts that section's text from the proposal and its
// enquiry. It never invents facts ([placeholders] instead) and nothing is saved until a person saves it.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { generateText, ClaudeOutputError } from "@/lib/claude";
import { canEditProposals, DRAFT_SYSTEM, draftPrompt, readSections } from "@/lib/eventProposals";

export async function POST(req: NextRequest, { params }: { params: Promise<{ pid: string }> }) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (!canEditProposals(v.eventsRole)) return NextResponse.json({ error: "Only the events team drafts proposals" }, { status: 403 });
  const p = await prisma.eventProposal.findUnique({ where: { id: Number((await params).pid) || 0 } });
  if (!p) return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  const section = readSections(p.sections).find(x => x.id === b.sectionId);
  if (!section) return NextResponse.json({ error: "Save the section first, then draft it" }, { status: 400 });
  const enquiry = p.enquiryId ? await prisma.eventEnquiry.findUnique({ where: { id: p.enquiryId }, select: { eventType: true, message: true } }) : null;
  try {
    const text = await generateText({
      feature: "event-proposal-draft", model: "claude-opus-5-5", effort: "low", maxTokens: 1500, system: DRAFT_SYSTEM,
      content: [{ type: "text", text: draftPrompt({ title: p.title, clientName: p.clientName, venue: p.venue, eventDate: p.eventDate?.toISOString().slice(0, 10) ?? null, guests: p.guests, section, enquiry, current: typeof b.current === "string" ? b.current : "" }) }],
    });
    return NextResponse.json({ text: text.trim() });
  } catch (err) {
    return NextResponse.json({ error: err instanceof ClaudeOutputError ? err.message : "Couldn't draft it. Try again." }, { status: 502 });
  }
}
