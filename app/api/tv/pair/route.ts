// A TV linking itself (18 Dec 2026): POST gets a short code to show; GET ?device= asks whether someone has
// typed that code in the Hub yet. Public: the code links nothing until someone signed in types it.
import { NextResponse } from "next/server";
import { collect, newPairing } from "@/lib/tvPairing";

export const dynamic = "force-dynamic";

export async function POST() {
  const p = await newPairing();
  return NextResponse.json({ code: p.code, device: p.device, expiresAt: p.expiresAt });
}

export async function GET(req: Request) {
  const device = new URL(req.url).searchParams.get("device") ?? "";
  if (!/^[A-Za-z0-9_-]{32}$/.test(device)) return NextResponse.json({ gone: true });
  return NextResponse.json(await collect(device));
}
