// Quote versions on a hire (3 Dec 2026): keep the quote as it stands as the next version, or mark it
// sent to the client (which keeps it as a version too). Nothing changed since the last: that one is used.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad, text } from "@/lib/rentalAccess";
import { saveVersion } from "@/lib/rentalQuoteVersions";
import { VERSION_SELECT } from "@/lib/rentalHires";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const h = await prisma.rentalHire.findUnique({ where: { id: parseInt((await params).id) }, select: { id: true, entityId: true, status: true } });
  if (!h) return notFound();
  const a = await staffForEntity(h.entityId);
  if ("error" in a) return a.error;
  if (h.status !== "quote") return bad("Only a quote has versions: reopen it as a quote to change what it quotes");
  const b = await req.json().catch(() => ({}));
  const v = await saveVersion(h.id, a.user.userId, { sent: b.sent === true, note: text(b.note, 200) });
  if (!v) return bad("Couldn't keep the version; try again", 409);
  return NextResponse.json({ version: v.number, versions: await prisma.rentalQuoteVersion.findMany({ where: { hireId: h.id }, orderBy: { number: "desc" }, select: VERSION_SELECT }) }, { status: 201 });
}
