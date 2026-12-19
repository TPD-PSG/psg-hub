// Events stage 2.5: the PSG Event T&Cs and PSG's own cover, in Events › Set up. GET for the events team (not crew);
// PUT by directors: { body, cancellation } publishes a new version (contracts already made keep theirs), { psgCover }.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { eventsViewer } from "@/lib/events";
import { cleanCancellation, type PsgCover } from "@/lib/eventsCore";
import { canEditTerms, currentTerms, psgCover, savePsgCover } from "@/lib/eventContracts";
import { audit } from "@/lib/audit";

async function reply(r: string | null) {
  const [t, cover, versions] = await Promise.all([currentTerms(), psgCover(), prisma.eventTerms.findMany({ orderBy: { version: "desc" }, take: 20, select: { version: true, publishedAt: true, publishedName: true } })]);
  return { terms: t, psgCover: cover, versions, canEdit: canEditTerms(r) };
}

export async function GET() {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (v.eventsRole === "crew") return NextResponse.json({ error: "The T&Cs are for the events team" }, { status: 403 });
  return NextResponse.json(await reply(v.eventsRole));
}

export async function PUT(req: NextRequest) {
  const v = await eventsViewer();
  if ("error" in v) return v.error;
  if (!canEditTerms(v.eventsRole)) return NextResponse.json({ error: "Only directors change the T&Cs and PSG's cover" }, { status: 403 });
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (b.psgCover !== undefined) {
    const c = (b.psgCover && typeof b.psgCover === "object" ? b.psgCover : {}) as Record<string, unknown>;
    const s = (x: unknown) => (typeof x === "string" ? x.trim().slice(0, 120) : "");
    const cover: PsgCover = { insurer: s(c.insurer), cover: s(c.cover), expires: typeof c.expires === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c.expires) ? c.expires : null };
    await savePsgCover(cover);
    await audit({ area: "productions", action: "events PSG cover changed", targetType: "entity", targetId: null, label: [cover.insurer, cover.cover, cover.expires].filter(Boolean).join(" · ") || "cleared" });
  }
  if (b.body !== undefined || b.cancellation !== undefined) {
    const body = typeof b.body === "string" ? b.body.trim().slice(0, 60000) : "";
    if (body.length < 200) return NextResponse.json({ error: "The T&Cs look too short" }, { status: 400 });
    const c = cleanCancellation(b.cancellation);
    if ("error" in c) return NextResponse.json({ error: c.error }, { status: 400 });
    const last = await prisma.eventTerms.findFirst({ orderBy: { version: "desc" }, select: { version: true } });
    const me = await prisma.user.findUnique({ where: { id: v.userId }, select: { name: true } });
    const version = (last?.version ?? 0) + 1;
    await prisma.eventTerms.create({ data: { version, body, cancellation: JSON.stringify(c.bands), publishedById: v.userId, publishedName: me?.name ?? null } });
    await audit({ area: "productions", action: "events T&Cs published", targetType: "entity", targetId: null, label: `Version ${version}` });
  }
  return NextResponse.json(await reply(v.eventsRole));
}
