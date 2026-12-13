// Merge one client into another (13 Dec 2026), admins only. POST { keepId, dropId, preview: true } says what
// would move and what would be filled in; without preview it does it (the dropped client is deleted).
import { NextResponse } from "next/server";
import { clientStaff } from "@/lib/clientAccess";
import { mergeClients, mergePreview } from "@/lib/clientMerge";

export async function POST(req: Request) {
  const a = await clientStaff();
  if ("error" in a) return a.error;
  if (a.role !== "admin") return NextResponse.json({ error: "Only admins can merge clients" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const keepId = Number(body.keepId), dropId = Number(body.dropId);
  if (!Number.isInteger(keepId) || !Number.isInteger(dropId) || keepId <= 0 || dropId <= 0) return NextResponse.json({ error: "Pick two clients" }, { status: 400 });
  const r = body.preview === true ? await mergePreview(keepId, dropId) : await mergeClients(keepId, dropId, a.userId);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.error === "Not found" ? 404 : 400 });
  if (body.preview === true && "keep" in r) return NextResponse.json({ keep: { id: r.keep.id, name: r.keep.name }, drop: { id: r.drop.id, name: r.drop.name }, moves: r.moves, filled: r.filled, clashes: r.clashes });
  return NextResponse.json(r);
}
