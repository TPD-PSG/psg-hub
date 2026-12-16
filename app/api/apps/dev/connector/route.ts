// Apps development stage 12 (16 Dec 2026): who is connected through the Claude connector, and disconnecting.
// Your own with the Apps tick; admins see and can disconnect everyone's.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { connections, disconnect } from "@/lib/devMcp";

export const dynamic = "force-dynamic";

export async function GET() {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  return NextResponse.json({ connections: await connections({ id: who.id, isAdmin: who.role === "admin" }) }, { headers: { "cache-control": "no-store" } });
}

export async function DELETE(req: Request) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const raw = new URL(req.url).searchParams.get("id");
  const id = raw === "mine" ? "mine" : Number(raw);
  if (id !== "mine" && (!Number.isInteger(id) || id <= 0)) return NextResponse.json({ error: "Which connection?" }, { status: 400 });
  const n = await disconnect(id, { id: who.id, isAdmin: who.role === "admin" });
  return n || id === "mine" ? NextResponse.json({ ok: true, disconnected: n }) : NextResponse.json({ error: "No such connection" }, { status: 404 });
}
