// Rentals website (stage 1, 11 Dec 2026): the photo of a ticked kit item. Public, like the feed.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fileHeaders } from "@/lib/fileHeaders";
import { loadFile } from "@/lib/storage";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const p = await prisma.rentalProduct.findUnique({ where: { webSlug: (await params).slug }, select: { onWebsite: true, archived: true, photoName: true, photoMime: true, photoKey: true, photoData: true } });
  const buf = p && p.onWebsite && !p.archived ? await loadFile(p.photoKey, p.photoData) : null;
  if (!buf) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(buf, { headers: fileHeaders(p!.photoMime, p!.photoName ?? "photo", { "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*" }) });
}
