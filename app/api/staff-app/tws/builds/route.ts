// TWS Hub app (phone apps stage 8): the workshop's builds, live, quotes and delivered. No money.
import { NextResponse } from "next/server";
import { twsViewer, buildsList } from "@/lib/twsApp";

export const dynamic = "force-dynamic";
const none = () => NextResponse.json({ error: "Your login has no TWS workshop" }, { status: 403 });

export async function GET(req: Request) {
  const v = await twsViewer(new URL(req.url).searchParams.get("space"));
  if (!v) return none();
  return NextResponse.json({ space: { slug: v.space.slug, name: v.space.shortName ?? v.space.name }, ...(await buildsList(v)) });
}
