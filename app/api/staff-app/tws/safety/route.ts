// TWS Hub app (phone apps stage 8): my machine inductions and the pre-use checks I can do. Staff also get
// the machines, to set a check up.
import { NextResponse } from "next/server";
import { twsViewer, safetyView, machinesForSetup } from "@/lib/twsApp";

export const dynamic = "force-dynamic";
const none = () => NextResponse.json({ error: "Your login has no TWS workshop" }, { status: 403 });

export async function GET(req: Request) {
  const v = await twsViewer(new URL(req.url).searchParams.get("space"));
  if (!v) return none();
  return NextResponse.json({ space: { slug: v.space.slug }, ...(await safetyView(v)), setup: await machinesForSetup(v) });
}
