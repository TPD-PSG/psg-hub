// Pin a production to your Home, or unpin it (14 Dec 2026). PUT { productionId, on }
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireProductionAccess } from "@/lib/access";
import { setStarred } from "@/lib/myShows";

export async function PUT(req: Request) {
  const session = await auth();
  const me = Number((session?.user as { id?: string } | undefined)?.id);
  if (!Number.isInteger(me) || !me) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const id = Number(body.productionId);
  if (!Number.isInteger(id) || id <= 0 || typeof body.on !== "boolean") return NextResponse.json({ error: "Say which production, and pin or unpin" }, { status: 400 });
  // Only productions you can open (unpinning one you've lost access to is always allowed)
  if (body.on) { const a = await requireProductionAccess(String(id)); if ("error" in a) return a.error; }
  const r = await setStarred(me, id, body.on);
  if ("error" in r) return NextResponse.json(r, { status: 400 });
  return NextResponse.json(r);
}
