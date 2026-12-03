// The signed-in person's hidden "Needs you" items on Home. PUT { key, version } hides one (it comes
// back if it changes); PUT { key, delete: true } deletes it (stays off even if it changes, 3 Dec 2026);
// PUT { key, version: null } shows it again; DELETE shows every hidden one again (?deleted=1: the deleted ones too).
// Hiding never approves, completes or changes the thing itself.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { setHiddenNeeds, NEED_KEY, NEEDS_DELETED } from "@/lib/newLook";

async function me() {
  const session = await auth();
  return Number((session?.user as { id?: string } | undefined)?.id) || null;
}

export async function PUT(req: Request) {
  const id = await me();
  if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (typeof b.key !== "string" || !NEED_KEY.test(b.key)) return NextResponse.json({ error: "Which item?" }, { status: 400 });
  if (b.delete === true) { await setHiddenNeeds(id, { [b.key]: NEEDS_DELETED }); return NextResponse.json({ ok: true }); }
  if (b.version !== null && (b.version === NEEDS_DELETED || typeof b.version !== "string" || !b.version || b.version.length > 60)) return NextResponse.json({ error: "Which version of it?" }, { status: 400 });
  await setHiddenNeeds(id, { [b.key]: b.version });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const id = await me();
  if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await setHiddenNeeds(id, null, undefined, new URL(req.url).searchParams.get("deleted") === "1");
  return NextResponse.json({ ok: true });
}
