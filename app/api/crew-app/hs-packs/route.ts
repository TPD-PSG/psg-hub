// Group H&S stage 7 part 2: the show H&S packs the signed-in person is asked to read and sign (crew in the
// crew app; staff see the same list in My H&S). Any signed-in login: it only lists their own.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { myPacksToRead } from "@/lib/hsPackParts";

export const dynamic = "force-dynamic";

export async function GET() {
  const id = Number((await auth())?.user?.id);
  if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ packs: await myPacksToRead(id) });
}
