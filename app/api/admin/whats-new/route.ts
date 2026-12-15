// Admin › What's new: every release note (newest first), and POST to add one by hand.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncReleaseNotes } from "@/lib/whatsNew";
import { adminOnly, adminNote, noteFields } from "@/lib/whatsNewAdmin";
import { nextEmailWeek } from "@/lib/whatsNewCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await adminOnly();
  if ("error" in a) return a.error;
  await syncReleaseNotes().catch(() => 0);
  const rows = await prisma.releaseNote.findMany({ orderBy: { shippedAt: "desc" }, take: 2000 }); // every note (500 left the oldest off, 15 Dec 2026)
  return NextResponse.json({ notes: rows.map(adminNote), nextWeek: nextEmailWeek() });
}

export async function POST(req: Request) {
  const a = await adminOnly();
  if ("error" in a) return a.error;
  const f = noteFields(await req.json().catch(() => ({})));
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const n = await prisma.releaseNote.create({ data: f.data as Parameters<typeof prisma.releaseNote.create>[0]["data"] });
  return NextResponse.json({ note: adminNote(n) }, { status: 201 });
}
