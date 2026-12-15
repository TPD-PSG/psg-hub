// Assets stage 4 (15 Dec 2026): starters and leavers. GET: kit lists per role, new starters with their
// kit (admins and asset keepers only: names come from Recruitment), spare kit and who has kit out.
// PUT { kits }: change the kit lists (any staff). POST { setAside: { applicantId, assetId } } or
// { clear: setAsideId } (admins and keepers).
import { NextRequest, NextResponse } from "next/server";
import { assetViewer } from "@/lib/assetsServer";
import { canSeeStarters, clearSetAside, peopleWithKit, roleKits, saveRoleKits, setAside, spareKit, starters } from "@/lib/assetStarters";
import { StarterInputError } from "@/lib/assetStartersCore";

export const dynamic = "force-dynamic";

async function page(v: Exclude<Awaited<ReturnType<typeof assetViewer>>, { error: unknown }>) {
  const see = await canSeeStarters(v);
  const [kits, list, spare, people] = await Promise.all([roleKits(), see ? starters() : [], see ? spareKit() : [], peopleWithKit()]);
  return { kits, starters: list, spare, people, canSeeStarters: see };
}

export async function GET() {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  return NextResponse.json(await page(v));
}

export async function PUT(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  const b = (await req.json().catch(() => ({}))) as { kits?: unknown };
  if (!Array.isArray(b.kits)) return NextResponse.json({ error: "Send the kit lists" }, { status: 400 });
  await saveRoleKits(b.kits);
  return NextResponse.json(await page(v));
}

export async function POST(req: NextRequest) {
  const v = await assetViewer();
  if ("error" in v) return v.error;
  if (!(await canSeeStarters(v))) return NextResponse.json({ error: "Only admins and the asset keepers set kit aside for starters" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as { setAside?: Record<string, unknown>; clear?: unknown };
  try {
    if (b.setAside && typeof b.setAside === "object") await setAside(b.setAside, v);
    else if (b.clear != null) { if (!(await clearSetAside(Number(b.clear), v))) return NextResponse.json({ error: "Not found" }, { status: 404 }); }
    else return NextResponse.json({ error: "Say what to do" }, { status: 400 });
  } catch (e) {
    if (e instanceof StarterInputError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  return NextResponse.json(await page(v));
}
