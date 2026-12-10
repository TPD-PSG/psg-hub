// Group H&S stage 7 part 2: one show H&S pack for someone on its read list (crew in the crew app, staff
// from My H&S). GET: who signed it off and whether I've signed; ?export=1 everything the pack's PDF needs.
// POST: "I've read it", once a director has countersigned it. Anyone not on the list gets Not found.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { myReaderRow, packExport, readerView } from "@/lib/hsPackParts";

export const dynamic = "force-dynamic";

async function who() {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  return u?.id ? { userId: Number(u.id), role: u.role ?? "member" } : null;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await who();
  if (!me) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const packId = Number((await params).id) || 0;
  const view = await readerView(packId, me.userId);
  if (!view || !view.pack.counterAt) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (new URL(req.url).searchParams.get("export") === "1") return NextResponse.json(await packExport(packId, me.userId, me.role, "all"));
  return NextResponse.json(view);
}

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await who();
  if (!me) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const packId = Number((await params).id) || 0;
  const pack = await prisma.hsShowPack.findUnique({ where: { id: packId }, select: { counterAt: true } });
  const row = pack ? await myReaderRow(packId, me.userId) : null;
  if (!pack || !row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!pack.counterAt) return NextResponse.json({ error: "It isn't ready to sign yet" }, { status: 409 });
  if (row.signedAt) return NextResponse.json({ error: "You've already signed it" }, { status: 409 });
  await prisma.hsPackReader.update({ where: { id: row.id }, data: { signedAt: new Date(), via: "hub" } });
  return NextResponse.json({ ok: true });
}
